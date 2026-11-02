import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from '../../../../lib/validation';
import { admin } from '../../../../lib/supabase';
import { body, failure, HttpError, json, publicContext, readWorkspace, ticketSecret } from '../../../../lib/server';
import { verifyTicket } from '../../../../lib/access';
import { rateLimit } from '../../../../lib/rate-limit';
import { pushConfigured, subscriptionSchema, statusEvent } from '../../../../lib/push';
import { drainJobs } from '../../../../lib/delivery';
import { PAIR_LIFETIME, PAIR_PREFIX, pairingToken } from '../../../../lib/alert-pairing';
import { ticketPath } from '../../../../lib/guest-tickets';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const cookieName = { browser: 'ranna-alert-browser', app: 'ranna-alert-app' };
const secret = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update('ranna-alert-pair-v1\0' + value).digest('hex');
const credential = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const language = z.enum(['ar', 'en']);
const schema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('offer'), access: z.string().min(1).max(1024) }),
  z.strictObject({ action: z.literal('connect'), clipboard: z.string().max(100) }),
  z.strictObject({ action: z.literal('register'), subscription: subscriptionSchema.nullable(), language }),
  z.strictObject({ action: z.enum(['enroll', 'enable', 'mute']), side: z.enum(['browser', 'app']), access: z.string().min(1).max(1024), language }),
  z.strictObject({ action: z.enum(['status', 'disconnect']), side: z.enum(['browser', 'app']) }),
]);
function safeTicket(token: string | undefined) {
  const claims = token && verifyTicket(token, ticketSecret());
  return claims ? ticketPath({ kind: claims.kind, id: claims.id, access: token! }) : undefined;
}
export async function POST(request: Request) {
  let workspaceId: string | undefined;
  try {
    const input = schema.parse(await body(request));
    if (!pushConfigured(process.env)) throw new HttpError(503, 'Background alerts unavailable. Keep your ticket open.');
    await rateLimit(request, 'alert-pair-global', 'all', 1200);
    const jar = await cookies();
    const side = 'side' in input ? input.side : input.action === 'offer' ? 'browser' : 'app';
    let raw = jar.get(cookieName[side])?.value;
    if (!credential.safeParse(raw).success) raw = undefined;
    const args: Record<string, unknown> = { operation: input.action };
    let issueCookie = false;
    if (input.action === 'offer') {
      if (!raw) { raw = secret(); issueCookie = true; }
    }
    if (input.action === 'connect') {
      // Never reuse an app identity accidentally copied from Safari during installation.
      raw = secret(); issueCookie = true;
      const token = pairingToken(input.clipboard);
      if (!token) throw new HttpError(400, 'Copy a Ranna connection code from your ticket first. انسخ كود التوصيل من تذكرتك الأول.');
      args.offer_key = hash(token);
      await rateLimit(request, 'alert-pair-connect', 'all', 60);
    } else if (!raw) return json({ paired: false, enabled: false });
    args[side === 'browser' ? 'browser_key' : 'app_key'] = hash(raw!);
    await rateLimit(request, 'alert-pair-device', hash(raw!), 60);
    let ticket: Awaited<ReturnType<typeof publicContext>> | undefined;
    if ('access' in input) {
      const url = new URL(request.url); url.searchParams.set('access', input.access);
      ticket = await publicContext(new Request(url, { method: 'POST', headers: request.headers }));
      workspaceId = ticket.claims.workspace;
      const { workspace } = await readWorkspace(workspaceId);
      const entry = (ticket.claims.kind === 'ticket' ? workspace.tickets : workspace.guests).find(e => e.id === ticket!.claims.id);
      if (!entry || !['preparing', 'ready', 'waiting', 'called', 'in_service'].includes(entry.status)) throw new HttpError(404, 'This ticket is no longer active.');
      Object.assign(args, { access_token: ticket.token, wid: workspaceId, k: ticket.claims.kind, tid: ticket.claims.id, ticket_exp: ticket.claims.exp });
    }
    let clipboard: string | undefined;
    if (input.action === 'offer') {
      await rateLimit(request, 'alert-pair-offer-global', 'all', 60);
      await rateLimit(request, 'alert-pair-offer', hash(raw!), 6, 600);
      const token = secret(); args.offer_key = hash(token); clipboard = PAIR_PREFIX + token;
    }
    if (input.action === 'register') Object.assign(args, { sub: input.subscription, lang: input.language });
    if ('language' in input) args.lang = input.language;
    const { data, error } = await admin().rpc('ranna_alert_pair', args);
    if (error) throw error;
    if (data?.invalid) throw new HttpError(410, 'Connection code expired or already used. Copy a new one from your ticket. كود التوصيل انتهى أو اتستخدم. انسخ كود جديد من التذكرة.');
    if (issueCookie) jar.set(cookieName[side], raw!, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/alerts', maxAge: PAIR_LIFETIME });
    if (input.action === 'disconnect') jar.set(cookieName[side], '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/alerts', maxAge: 0 });
    if (data?.fresh && ticket) {
      const { workspace } = await readWorkspace(ticket.claims.workspace);
      const event = statusEvent(workspace, ticket.claims.kind, ticket.claims.id);
      if (event) {
        const { error } = await admin().from('ranna_push_jobs').upsert({ workspace_id: ticket.claims.workspace, kind: ticket.claims.kind, target_id: ticket.claims.id, ready_at: event.readyAt, completed_at: null, next_attempt_at: new Date().toISOString(), attempts: 0 }, { onConflict: 'workspace_id,kind,target_id,ready_at' });
        if (error) throw error;
        await drainJobs(ticket.claims.workspace);
      }
    }
    // No endpoint, keys, cookie credentials, hashes, or another browser's visits leave this API.
    return json({ paired: Boolean(data?.paired), revoked: side === "app" && Boolean(raw) && !data?.paired, enabled: Boolean(data?.enabled), muted: Boolean(data?.muted), full: Boolean(data?.full), clipboard, ticketUrl: side === 'app' ? safeTicket(data?.token) : undefined });
  } catch (error) { return failure(error, { workspaceId, route: '/api/alerts/pair' }); }
}
