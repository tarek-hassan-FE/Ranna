import { z } from "zod";

export type TicketStatus = "preparing" | "ready" | "collected" | "cancelled";
export type Ticket = { id: string; number: number; reference: string; name: string; note: string; status: TicketStatus; createdAt: number; readyAt?: number; acknowledgedAt?: number; collectedAt?: number; memberId?: string };
export type Guest = { id: string; number: number; name: string; size: number; status: "waiting" | "called" | "seated" | "no_show" | "cancelled"; createdAt: number; calledAt?: number; acknowledgedAt?: number };
export type Member = { id: string; name: string; stamps: number; redeemed: number };
export type Activity = { id: string; text: string; textAr: string; time: number };
export type Workspace = { business: { name: string; nameAr: string; branch: string; pickup: string; waitlist: boolean; loyalty: boolean; target: number; configured: boolean }; tickets: Ticket[]; guests: Guest[]; members: Member[]; activities: Activity[]; nextTicket: number; nextGuest: number; requests: string[] };

export const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("alert.acknowledge"), kind: z.enum(["ticket", "guest"]), id: z.string(), readyAt: z.number().int().positive() }),
  z.object({ action: z.literal("ticket.create"), reference: z.string().trim().max(40).default(""), name: z.string().trim().max(50).default(""), note: z.string().trim().max(160).default(""), memberId: z.string().max(100).optional() }),
  z.object({ action: z.literal("ticket.status"), id: z.string(), status: z.enum(["preparing", "ready", "collected", "cancelled"]) }),
  z.object({ action: z.literal("guest.create"), name: z.string().trim().min(1).max(50), size: z.number().int().min(1).max(20) }),
  z.object({ action: z.literal("guest.status"), id: z.string(), status: z.enum(["waiting", "called", "seated", "no_show", "cancelled"]) }),
  z.object({ action: z.literal("member.create"), name: z.string().trim().min(1).max(50) }),
  z.object({ action: z.literal("member.redeem"), id: z.string() }),
  z.object({ action: z.literal("business.update"), name: z.string().trim().min(1).max(60), nameAr: z.string().trim().max(60), branch: z.string().trim().min(1).max(70), pickup: z.string().trim().min(1).max(100), waitlist: z.boolean(), loyalty: z.boolean(), target: z.number().int().min(3).max(20) }),
  z.object({ action: z.literal("module.toggle"), module: z.enum(["waitlist", "loyalty"]), enabled: z.boolean() }),
  z.object({ action: z.literal("demo.reset") }),
]);
export type Command = z.input<typeof commandSchema>;
export const code = (number: number) => `A-${String(number).padStart(3, "0")}`;
export const waitCode = (number: number) => `W-${String(number).padStart(2, "0")}`;

export function seed(now = Date.now()): Workspace {
  return {
    business: { name: "Sunday Coffee", nameAr: "صنداي كوفي", branch: "Maadi, Cairo", pickup: "Collect at the pickup counter", waitlist: true, loyalty: false, target: 8, configured: false },
    nextTicket: 105, nextGuest: 15, requests: [],
    tickets: [
      { id: "sample-101", number: 101, reference: "#1081", name: "Omar", note: "2 flat whites · oat milk", status: "collected", createdAt: now - 26 * 60000, readyAt: now - 18 * 60000, collectedAt: now - 16 * 60000 },
      { id: "sample-102", number: 102, reference: "#1082", name: "Salma", note: "Iced latte + croissant", status: "ready", createdAt: now - 12 * 60000, readyAt: now - 2 * 60000 },
      { id: "sample-103", number: 103, reference: "#1083", name: "Youssef", note: "Cappuccino · takeaway", status: "preparing", createdAt: now - 7 * 60000 },
      { id: "sample-104", number: 104, reference: "#1084", name: "Nour", note: "Matcha latte + banana bread", status: "preparing", createdAt: now - 3 * 60000 },
    ],
    guests: [
      { id: "guest-11", number: 11, name: "Mariam", size: 2, status: "called", createdAt: now - 22 * 60000, calledAt: now - 2 * 60000 },
      { id: "guest-12", number: 12, name: "Ahmed", size: 4, status: "waiting", createdAt: now - 15 * 60000 },
      { id: "guest-13", number: 13, name: "Farida", size: 2, status: "waiting", createdAt: now - 8 * 60000 },
      { id: "guest-14", number: 14, name: "Kareem", size: 3, status: "waiting", createdAt: now - 4 * 60000 },
    ],
    members: [{ id: "member-1", name: "Salma", stamps: 6, redeemed: 0 }, { id: "member-2", name: "Omar", stamps: 8, redeemed: 1 }, { id: "member-3", name: "Nour", stamps: 3, redeemed: 0 }],
    activities: [{ id: "seed-ready", text: "A-102 is ready for pickup", textAr: "الطلب A-102 جاهز للاستلام", time: now - 2 * 60000 }, { id: "seed-new", text: "A-104 joined the queue", textAr: "تمت إضافة الطلب A-104", time: now - 3 * 60000 }, { id: "seed-collected", text: "A-101 was collected", textAr: "تم استلام الطلب A-101", time: now - 16 * 60000 }],
  };
}

export function applyCommand(input: Workspace, raw: Command, requestId: string, now = Date.now()): Workspace {
  const cmd = commandSchema.parse(raw);
  if (input.requests.includes(requestId)) return input;
  let s = structuredClone(input);
  const record = (text: string, textAr: string) => { s.activities.unshift({ id: crypto.randomUUID(), text, textAr, time: now }); s.activities = s.activities.slice(0, 30); };
  if (cmd.action === "alert.acknowledge") {
    const entry = cmd.kind === "ticket" ? s.tickets.find(t => t.id === cmd.id) : s.guests.find(g => g.id === cmd.id);
    const readyAt = entry && ("readyAt" in entry ? entry.readyAt : (entry as Guest).calledAt);
    if (!entry || !["ready", "called"].includes(entry.status) || readyAt !== cmd.readyAt) throw new Error("This alert has changed. Refresh your ticket and try again.");
    if (!entry.acknowledgedAt) {
      entry.acknowledgedAt = now;
      const number = cmd.kind === "ticket" ? code(entry.number) : waitCode(entry.number);
      record(`${number}: customer noted the alert`, `${number}: العميل شاف التنبيه`);
    }
  }
  if (cmd.action === "ticket.create") {
    if (s.tickets.filter(t => t.status === "preparing" || t.status === "ready").length >= 100) throw new Error("Finish some active tickets first. The active ticket limit is 100.");
    if (cmd.reference && s.tickets.some(t => t.reference === cmd.reference && ["preparing", "ready"].includes(t.status))) throw new Error("That receipt reference already has an active ticket.");
    if (cmd.memberId && (!s.business.loyalty || !s.members.some(m => m.id === cmd.memberId))) throw new Error("Choose an available loyalty card.");
    const ticket: Ticket = { id: crypto.randomUUID(), number: s.nextTicket++, reference: cmd.reference, name: cmd.name, note: cmd.note, status: "preparing", createdAt: now, memberId: cmd.memberId };
    s.tickets.push(ticket);
    record(`${code(ticket.number)} joined the queue`, `تمت إضافة الطلب ${code(ticket.number)}`);
  }
  if (cmd.action === "ticket.status") {
    const ticket = s.tickets.find(t => t.id === cmd.id);
    if (!ticket) throw new Error("Ticket not found.");
    const allowed: Record<TicketStatus, TicketStatus[]> = { preparing: ["ready", "cancelled"], ready: ["preparing", "collected", "cancelled"], collected: [], cancelled: [] };
    if (!allowed[ticket.status].includes(cmd.status)) throw new Error("This ticket has already changed. Refresh and try again.");
    ticket.status = cmd.status;
    if (cmd.status === "ready") { ticket.readyAt = now; ticket.acknowledgedAt = undefined; }
    if (cmd.status === "preparing") { ticket.readyAt = undefined; ticket.acknowledgedAt = undefined; }
    if (cmd.status === "collected") {
      ticket.collectedAt = now;
      const member = s.members.find(m => m.id === ticket.memberId);
      if (member && s.business.loyalty) member.stamps += 1;
    }
    const labels = { preparing: ["returned to preparing", "رجع للتحضير"], ready: ["is ready for pickup", "جاهز للاستلام"], collected: ["was collected", "تم استلامه"], cancelled: ["was cancelled", "تم إلغاؤه"] };
    record(`${code(ticket.number)} ${labels[cmd.status][0]}`, `${code(ticket.number)} ${labels[cmd.status][1]}`);
  }
  if (cmd.action === "guest.create") {
    if (!s.business.waitlist) throw new Error("The waiting list is disabled.");
    if (s.guests.filter(g => ["waiting", "called"].includes(g.status)).length >= 100) throw new Error("The waiting list is full.");
    s.guests.push({ id: crypto.randomUUID(), number: s.nextGuest++, name: cmd.name, size: cmd.size, status: "waiting", createdAt: now });
    record(`${cmd.name} joined the waiting list`, `انضم ${cmd.name} لقائمة الانتظار`);
  }
  if (cmd.action === "guest.status") {
    const guest = s.guests.find(g => g.id === cmd.id);
    if (!guest) throw new Error("Guest not found.");
    const allowed: Record<Guest["status"], Guest["status"][]> = { waiting: ["called", "cancelled"], called: ["seated", "no_show", "waiting", "cancelled"], seated: [], no_show: ["waiting"], cancelled: [] };
    if (!allowed[guest.status].includes(cmd.status)) throw new Error("This entry has already changed. Refresh and try again.");
    guest.status = cmd.status;
    if (cmd.status === "called") { guest.calledAt = now; guest.acknowledgedAt = undefined; }
    if (cmd.status === "waiting") { guest.calledAt = undefined; guest.acknowledgedAt = undefined; }
    record(`${guest.name}: ${cmd.status.replaceAll("_", " ")}`, `${guest.name}: ${{ waiting: "في الانتظار", called: "الدور جاهز", seated: "تم الدخول", no_show: "لم يحضر", cancelled: "تم الإلغاء" }[cmd.status]}`);
  }
  if (cmd.action === "member.create") {
    if (!s.business.loyalty) throw new Error("Enable loyalty first.");
    if (s.members.length >= 100) throw new Error("The loyalty card limit is 100.");
    s.members.push({ id: crypto.randomUUID(), name: cmd.name, stamps: 0, redeemed: 0 });
    record(`A loyalty card was created for ${cmd.name}`, `تم إنشاء كارت ولاء لـ ${cmd.name}`);
  }
  if (cmd.action === "member.redeem") {
    if (!s.business.loyalty) throw new Error("Enable loyalty first.");
    const m = s.members.find(m => m.id === cmd.id);
    if (!m || m.stamps < s.business.target) throw new Error("This card does not have enough stamps.");
    m.stamps -= s.business.target; m.redeemed += 1;
    record(`${m.name} redeemed a reward`, `استبدل ${m.name} المكافأة`);
  }
  if (cmd.action === "business.update") {
    const { action, ...business } = cmd;
    s.business = { ...business, configured: true };
    record("Business settings updated", "تم تحديث إعدادات النشاط");
  }
  if (cmd.action === "module.toggle") s.business[cmd.module] = cmd.enabled;
  if (cmd.action === "demo.reset") s = seed(now);
  s.requests = [...s.requests, requestId].slice(-100);
  const finished = s.tickets.filter(t => ["collected", "cancelled"].includes(t.status)).slice(-200);
  s.tickets = [...finished, ...s.tickets.filter(t => ["preparing", "ready"].includes(t.status))].sort((a,b) => a.number - b.number);
  s.guests = [...s.guests.filter(g => !["waiting", "called"].includes(g.status)).slice(-100), ...s.guests.filter(g => ["waiting", "called"].includes(g.status))].sort((a,b) => a.number - b.number);
  return s;
}
