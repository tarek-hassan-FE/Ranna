import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Command, Workspace } from "./model.ts";

export type Role = "owner" | "cashier" | "counter" | "display";
export function canCommand(role: Role, command: Command) {
  if (command.action === "demo.reset") return false;
  if (command.action === "alert.acknowledge") return false;
  if (role === "owner") return true;
  if (role === "cashier") return command.action === "ticket.create" || command.action === "guest.create";
  if (role === "counter") return command.action === "ticket.status" || command.action === "guest.status";
  return false;
}
export function emptyWorkspace(): Workspace {
  return { business: { name: "Your business", nameAr: "نشاطك", branch: "Egypt", pickup: "Collect at the pickup counter · الاستلام من الكاونتر", configured: false, waitlist: false, loyalty: false, target: 8 }, tickets: [], guests: [], members: [], activities: [], nextTicket: 1, nextGuest: 1, requests: [] };
}
const claimsSchema = z.object({ workspace: z.string().uuid(), id: z.string().uuid(), kind: z.enum(["ticket", "guest"]), exp: z.number().int() });
export type Claims = z.infer<typeof claimsSchema>;
export function canCustomerCommand(claims: Claims, command: Command) {
  return (command.action === "alert.acknowledge" && command.kind === claims.kind && command.id === claims.id)
    || (command.action === "guest.status" && claims.kind === "guest" && command.id === claims.id && command.status === "cancelled");
}
export function signTicket(claims: Claims, secret: string) {
  if (secret.length < 32) throw new Error("Ticket secret must have at least 32 characters.");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return payload + "." + createHmac("sha256", secret).update(payload).digest("base64url");
}
export function verifyTicket(token: string, secret: string, now = Date.now()): Claims | null {
  try {
    if (secret.length < 32 || token.length > 1024) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const expected = createHmac("sha256", secret).update(parts[0]).digest();
    const actual = Buffer.from(parts[1], "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const claims = claimsSchema.parse(JSON.parse(Buffer.from(parts[0], "base64url").toString()));
    return claims.exp > now ? claims : null;
  } catch { return null; }
}
export function customerWorkspace(s: Workspace, claims: Claims): Workspace & { ahead: number } {
  const ticket = claims.kind === "ticket" ? s.tickets.find(t => t.id === claims.id) : undefined;
  const guest = claims.kind === "guest" ? s.guests.find(g => g.id === claims.id) : undefined;
  if (!ticket && !guest) throw new Error("Ticket not found.");
  return {
    ...emptyWorkspace(), business: { ...s.business, loyalty: false },
    tickets: ticket ? [{ id: ticket.id, number: ticket.number, status: ticket.status, createdAt: ticket.createdAt, readyAt: ticket.readyAt, acknowledgedAt: ticket.acknowledgedAt, collectedAt: ticket.collectedAt, name: "", note: "", reference: "" }] : [],
    guests: guest ? [{ id: guest.id, number: guest.number, size: guest.size, name: "", status: guest.status, createdAt: guest.createdAt, calledAt: guest.calledAt, acknowledgedAt: guest.acknowledgedAt }] : [],
    ahead: guest ? s.guests.filter(g => g.status === "waiting" && g.number < guest.number).length : 0,
  };
}
export function staffWorkspace(s: Workspace, role: Role): Workspace {
  if (role === "owner") return s;
  if (role === "display") return { ...emptyWorkspace(), business: s.business, tickets: s.tickets.filter(t => ["preparing", "ready"].includes(t.status)).map(t => ({ id: t.id, number: t.number, status: t.status, createdAt: t.createdAt, name: "", reference: "", note: "" })) };
  return { ...s, requests: [], activities: [], members: role === "cashier" ? s.members : [] };
}
