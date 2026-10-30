import { buildPushPayload } from "@block65/webcrypto-web-push";
import { z } from "./validation.ts";
import { code, waitCode, type Workspace } from "./model.ts";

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
  if (guest?.status === "called" && guest.skipMode === "auto" && guest.deadlineAt !== undefined && guest.deadlineAt <= Date.now()) return null;
  const entry = ticket || guest;
  const readyAt = ticket?.readyAt ?? (guest?.status === "ready" ? guest.readyAt : guest?.calledAt);
  if (!entry || !["ready", "called"].includes(entry.status) || entry.acknowledgedAt || !readyAt) return null;
  return { kind, id, readyAt, number: ticket ? code(ticket.number) : waitCode(guest!.number) };
}

export async function deliverPush(env: PushEnv, rawSubscription: unknown, data: Record<string, string | number>) {
  if (!pushConfigured(env)) throw new Error("Push configuration is incomplete.");
  const subscription = subscriptionSchema.parse(rawSubscription);
  const payload = await buildPushPayload({ data, options: { ttl: 300, urgency: "high" } }, subscription,
    { subject: env.VAPID_SUBJECT!, publicKey: env.VAPID_PUBLIC_KEY!, privateKey: env.VAPID_PRIVATE_KEY! });
  return fetch(subscription.endpoint, { ...payload, redirect: "error", signal: AbortSignal.timeout(8000) });
}
