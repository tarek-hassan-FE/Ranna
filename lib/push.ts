import { buildPushPayload } from "@block65/webcrypto-web-push";
import { z } from "./validation.ts";
import { code, waitCode, type Workspace } from "./model.ts";
import { serviceQueue } from "./vehicle.ts";

export type AlertKind = "ticket" | "guest";
type PushEnv = { [key: string]: string | undefined; VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };
export function pushConfigured(env: PushEnv) { return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT); }

// Subscriptions are provided by browsers, but the server must not fetch arbitrary URLs.
export function safePushEndpoint(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname;
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash && (
      host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com" ||
      host.endsWith(".push.services.mozilla.com") || host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com")
    );
  } catch { return false; }
}
export const subscriptionSchema = z.strictObject({
  endpoint: z.string().max(2048).refine(safePushEndpoint),
  expirationTime: z.number().nullable().optional().default(null),
  keys: z.strictObject({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }),
});
export function readyEvent(workspace: Workspace, kind: AlertKind, id: string) {
  const ticket = kind === "ticket" ? workspace.tickets.find(t => t.id === id) : undefined;
  const guest = kind === "guest" ? workspace.guests.find(g => g.id === id) : undefined;
  if(guest?.status==="called"&&guest.keysHandedOver===true)return null;
  if (guest?.status === "called" && guest.skipMode === "auto" && guest.deadlineAt !== undefined && guest.deadlineAt <= Date.now()) return null;
  const entry = ticket || guest;
  const readyAt = ticket?.readyAt ?? (guest?.status === "ready" ? guest.readyAt : guest?.calledAt);
  if (!entry || !["ready", "called"].includes(entry.status) || entry.acknowledgedAt || !readyAt) return null;
  return { kind, id, readyAt, number: ticket ? code(ticket.number) : waitCode(guest!.number) };
}

export type StatusEventType = "ready" | "called" | "started" | "next" | "missed" | "cancelled" | "no_show";
export type StatusEvent = { kind: AlertKind; id: string; readyAt: number; number: string; type: StatusEventType };
/** The guest-facing update an entry is currently in, keyed by the time it happened (the outbox key). */
export function statusEvent(workspace: Workspace, kind: AlertKind, id: string): StatusEvent | null {
  const ready = readyEvent(workspace, kind, id);
  const guest = kind === "guest" ? workspace.guests.find(g => g.id === id) : undefined;
  if (ready) return { ...ready, type: guest?.status === "called" ? "called" : "ready" };
  if (!guest) return null;
  const number = waitCode(guest.number);
  if (guest.status === "in_service") {
    const started = guest.ticketId && workspace.tickets.find(t => t.id === guest.ticketId)?.createdAt;
    return started ? { kind, id, readyAt: started, number, type: "started" } : null;
  }
  // A guest who is alone in line is also "next" right after a miss; the miss is the news.
  const missed = guest.status === "waiting" && guest.missedAt ? { kind, id, readyAt: guest.missedAt, number, type: "missed" as const } : null;
  if (missed && guest.missedAt! >= (guest.nextAt ?? 0)) return missed;
  if (guest.status === "waiting" && guest.nextAt && serviceQueue(workspace).find(g => g.status === "waiting")?.id === id) return { kind, id, readyAt: guest.nextAt, number, type: "next" };
  return missed;
}
export type ClosedEntry = { kind: AlertKind; id: string; number: number; type: "cancelled" | "no_show" };
/** Updates guests should hear about after a command; marks who just moved to the front of the line. */
export function statusChanges(previous: Workspace, next: Workspace, actor: string, now = Date.now()) {
  // A guest who moves to the front gets one "you're next"; someone who joins at the front does not.
  const firstBefore = serviceQueue(previous).find(g => g.status === "waiting")?.id;
  const first = serviceQueue(next).find(g => g.status === "waiting");
  if (first && first.id !== firstBefore && previous.guests.some(g => g.id === first.id)) first.nextAt = now;
  const events: StatusEvent[] = [], closed: ClosedEntry[] = [];
  for (const kind of ["ticket", "guest"] as const) for (const entry of kind === "ticket" ? next.tickets : next.guests) {
    const event = statusEvent(next, kind, entry.id), before = statusEvent(previous, kind, entry.id);
    if (event && (event.type !== before?.type || event.readyAt !== before.readyAt)) events.push(event);
    const was = (kind === "ticket" ? previous.tickets : previous.guests).find(e => e.id === entry.id)?.status;
    // Guests who leave the list themselves already know.
    if ((entry.status === "cancelled" || entry.status === "no_show") && was && !["cancelled", "no_show"].includes(was) && actor !== `ticket:${entry.id}`) closed.push({ kind, id: entry.id, number: entry.number, type: entry.status });
  }
  return { events, closed };
}
const messages: Record<StatusEventType, { en: [string, string]; ar: [string, string] }> = {
  ready: { en: ["Ready", "Open your ticket and tap “Noted, on my way”"], ar: ["جاهز", "افتح التذكرة واضغط «تمام، جاي»"] },
  called: { en: ["It’s your turn", "Head to reception now, then tap “Noted, on my way”"], ar: ["جه دورك", "اتوجّه للاستقبال دلوقتي واضغط «تمام، جاي»"] },
  started: { en: ["Service started", "We’re on it. We’ll let you know when it’s ready."], ar: ["بدأنا الخدمة", "شغالين عليها، وهنبلغك أول ما تجهز."] },
  next: { en: ["You’re next", "Please stay close. We’ll call you shortly."], ar: ["إنت اللي عليك الدور", "خليك قريب، هننادي عليك كمان شوية."] },
  missed: { en: ["You missed your turn", "You’re now at the end of the line. Open your ticket to follow it."], ar: ["فاتك الدور", "رجّعناك لآخر الدور. افتح تذكرتك وتابعه."] },
  cancelled: { en: ["Visit cancelled", "If you didn’t expect this, please check with reception."], ar: ["الزيارة اتلغت", "لو ده مش متوقع، راجع الاستقبال."] },
  no_show: { en: ["Turn skipped", "Your arrival time ran out. Please check with reception."], ar: ["الدور اتخطّى", "مهلة وصولك خلصت. راجع الاستقبال."] },
};
export function pushMessage(type: StatusEventType, number: string, language: string) {
  const [title, body] = messages[type][language === "ar" ? "ar" : "en"];
  return { title: `${number} — ${title}`, body, urgent: type === "ready" || type === "called" ? 1 : 0 };
}

export async function deliverPush(env: PushEnv, rawSubscription: unknown, data: Record<string, string | number>) {
  if (!pushConfigured(env)) throw new Error("Push configuration is incomplete.");
  const subscription = subscriptionSchema.parse(rawSubscription);
  const payload = await buildPushPayload({ data, options: { ttl: 300, urgency: "high" } }, subscription,
    { subject: env.VAPID_SUBJECT!, publicKey: env.VAPID_PUBLIC_KEY!, privateKey: env.VAPID_PRIVATE_KEY! });
  return fetch(subscription.endpoint, { ...payload, redirect: "error", signal: AbortSignal.timeout(8000) });
}
