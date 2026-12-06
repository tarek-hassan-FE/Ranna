import { z } from "./validation.ts";
import type { Workspace, Member } from "./model.ts";
import { sectionOf, stationsOn } from "./stations.ts";

export const digits = (value: string) => value.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) - (c <= "٩" ? 1632 : 1776)));
export function normalizePhone(value: string) {
  let phone = digits(value).replace(/[\s().-]/g, "");
  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  if (/^01[0125]\d{8}$/.test(phone)) phone = "+20" + phone.slice(1);
  if (/^201[0125]\d{8}$/.test(phone)) phone = "+" + phone;
  return phone;
}
/** A dialable tel: link, or undefined for a missing, masked or malformed number. */
export function telHref(phone?: string | null) {
  const number = normalizePhone(phone ?? "");
  return /^\+?\d{7,15}$/.test(number) ? "tel:" + number : undefined;
}
export const phoneSchema = z.string().trim().max(40).transform(normalizePhone).refine(v =>
  v.startsWith("+20") ? /^\+201[0125]\d{8}$/.test(v) : /^\+[1-9]\d{7,14}$/.test(v),
  "Enter an 11-digit Egyptian mobile (010, 011, 012 or 015), or an international number with +country code.");
// Business contact numbers may be landlines, so they are looser than a guest mobile.
export const businessPhoneSchema = z.string().trim().max(40).transform(normalizePhone).refine(v => /^\+?\d{7,15}$/.test(v), "Enter a business phone number with area or country code.");
// An empty value clears the optional public contact field.
export const optionalBusinessPhone = z.union([z.literal(""), businessPhoneSchema]);
const httpsLink = z.string().trim().max(500).refine(v => { if (!v) return true; try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; } }, "Use a valid HTTPS link.");
export const mapUrlSchema = httpsLink;
export const vehicleFields = {
  phone: phoneSchema.optional(),
  carModel: z.string().trim().max(60).default(""),
  plate: z.string().trim().max(24).transform(digits).default(""),
};
export const joinSchema = z.strictObject({ name: z.string().trim().max(50), phone: phoneSchema, carModel: z.string().trim().max(60), plate: z.string().trim().max(24).transform(digits) }).refine(v => Boolean(v.carModel || v.plate), {message:"Enter a car model or license plate.",path:["carModel"]});
// Reception may register a car without the guest's mobile (no lookup, loyalty or SMS-style follow-up then).
export const noPhoneVisitSchema = z.strictObject({ name: z.string().trim().max(50), carModel: z.string().trim().max(60), plate: z.string().trim().max(24).transform(digits) }).refine(v => Boolean(v.carModel || v.plate), {message:"Enter the plate or the car model."});
export const waitPolicySchema = z.strictObject({ graceMinutes: z.number().int().min(1).max(60), mode: z.enum(["manual", "auto"]) });
export type WaitPolicy = z.infer<typeof waitPolicySchema>;
export const keyHandoverRequired = "Hand over your keys before joining. سلّم المفتاح للفريق قبل التسجيل.";
export const waitingDefaults = { graceMinutes:5, mode:"manual" } as const;
export const programSchema = z.strictObject({
  target: z.number().int().min(1).max(30),
  milestones: z.array(z.strictObject({ visit: z.number().int().min(1).max(30), note: z.string().trim().min(1).max(160) })).max(30),
  startAt: z.number().int().nonnegative().nullable(), endAt: z.number().int().nonnegative().nullable(),
  validityDays: z.number().int().min(1).max(730).nullable(),
}).refine(p => !p.startAt || !p.endAt || p.endAt > p.startAt, "Program end must follow its start.").refine(p => p.milestones.every(m => m.visit <= p.target) && new Set(p.milestones.map(m => m.visit)).size === p.milestones.length, "Use one note per visit within the program target.");
export type Program = z.infer<typeof programSchema> & { version: number };
// Up to six scheduled offers. The global promotions switch is owned by the
// promotions feature toggle; each offer only carries its own dates and copy.
export const promotionSchema = z.strictObject({
  id: z.string().trim().regex(/^[A-Za-z0-9-]{1,64}$/).optional(),
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(300),
  url: httpsLink,
  startAt: z.number().int().nonnegative().nullable(),
  endAt: z.number().int().nonnegative().nullable(),
}).refine(p => !p.startAt || !p.endAt || p.endAt > p.startAt, "Offer end must follow its start.");
export const promotionsSchema = z.array(promotionSchema).max(6);
export type Promotion = { id: string; title: string; description: string; url: string; startAt: number | null; endAt: number | null };
export type LegacyPromotion = Omit<Promotion, "id"> & { id?: string; enabled?: boolean };
// memberId optionally links a staff login (ranna_members.id); archived workers keep their name for history.
export type Employee = { id: string; name: string; availability: "available" | "break" | "off_duty"; order: number; shiftIds?: string[]; memberId?: string; archivedAt?: number; pinHash?: string; hasPin?: boolean };
export type Shift = {id:string;name:string;start:string;end:string;archivedAt?:number};
export const isVehicleBusiness = (s: Workspace) => s.business.type === "car_wash" || s.business.type === "car_detailing";
export const activeGuest = (status: string) => ["waiting", "called", "in_service", "ready"].includes(status);
export const guestPosition = (g: { number: number; queueOrder?: number }) => g.queueOrder ?? g.number;
export function employeeAssignment(s: Workspace, employeeId: string) {
  const ticket = s.tickets.find(t => t.employeeId === employeeId && t.status === "preparing");
  if (ticket) return { kind: "ticket" as const, id: ticket.id, number: ticket.number };
  const guest = s.guests.find(g => g.employeeId === employeeId && ["waiting","called","in_service"].includes(g.status));
  return guest ? { kind: "guest" as const, id: guest.id, number: guest.number } : undefined;
}
// A worker with no shifts ticked is a floater who works every shift.
export const employeeOnShift = (s:Workspace,e:Employee) => !e.archivedAt && (!s.business.rotation?.shiftId || !e.shiftIds?.length || e.shiftIds.includes(s.business.rotation.shiftId));
export const activeEmployees = (s:Workspace) => (s.employees ?? []).filter(e => !e.archivedAt);
export const activeShifts = (s:Workspace) => (s.shifts ?? []).filter(x => !x.archivedAt);
export function employeeBusy(s:Workspace,employeeId:string,exceptId?:string) {
  return s.tickets.some(t=>t.employeeId===employeeId && t.status==="preparing" && t.id!==exceptId && t.guestId!==exceptId)
    || s.guests.some(g=>g.employeeId===employeeId && ["waiting","called","in_service"].includes(g.status) && g.id!==exceptId && g.ticketId!==exceptId);
}
// Free for a new or resumed order: present, available, on the active shift and not holding another order.
export function employeeUsable(s:Workspace,employeeId:string|undefined,exceptId?:string) {
  const e=s.employees?.find(e=>e.id===employeeId);
  return Boolean(e && e.availability==="available" && employeeOnShift(s,e) && !employeeBusy(s,e.id,exceptId));
}
export const employeeQueue = (s: Workspace) => activeEmployees(s).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
// Next worker by rotation order who can take a new car right now.
export const suggestedEmployee = (s: Workspace, exceptId?: string) => employeeQueue(s).find(e => employeeUsable(s, e.id, exceptId));
export function currentProgram(s: Workspace): Program {
  return s.business.program ?? { version: 0, target: s.business.target, milestones: [], startAt: null, endAt: null, validityDays: null };
}
export const programOpen = (p: Program, now: number) => (p.startAt === null || now >= p.startAt) && (p.endAt === null || now < p.endAt);
export const cardExpired = (m: Member, now: number) => (m.expiresAt !== undefined && now >= m.expiresAt) || (m.program?.endAt != null && now >= m.program.endAt);
export function currentPromotions(s: Workspace): Promotion[] {
  const saved = s.business.promotions ?? (s.business.promotion ? [s.business.promotion] : []);
  return saved.map((p, i) => ({ title: p.title, description: p.description, url: p.url, startAt: p.startAt, endAt: p.endAt, id: p.id || `offer-${i + 1}` }));
}
export const promotionsEnabled = (s: Workspace) => s.business.promotionsEnabled ?? s.business.promotion?.enabled ?? false;
export function activePromotions(s: Workspace, now = Date.now()) {
  return promotionsEnabled(s) ? currentPromotions(s).filter(p => (!p.startAt || now >= p.startAt) && (!p.endAt || now < p.endAt)) : [];
}
export function dueQueue(s: Workspace, now = Date.now()) { return s.guests.some(g => g.status === "called" && g.skipMode === "auto" && g.deadlineAt !== undefined && g.deadlineAt <= now); }

// Called visits keep their reservation ahead of the editable waiting queue.
export function serviceQueue(s: Workspace) {
  return s.guests.filter(g => ["waiting", "called"].includes(g.status)).sort((a,b) =>
    Number(b.status === "called") - Number(a.status === "called") || guestPosition(a)-guestPosition(b) || a.id.localeCompare(b.id));
}
export function canStartVisit(s: Workspace, id: string) {
  const g=s.guests.find(g=>g.id===id);
  if(!g || !["waiting","called"].includes(g.status))return false;
  // With stations each section keeps its own line and no worker is reserved per car.
  // Without stations reception decides which car starts next, so queue order does not block.
  if(stationsOn(s) && g.status==="waiting" && serviceQueue(s).filter(x=>sectionOf(s,x)===sectionOf(s,g))[0]?.id!==id)return false;
  if(g.keysHandedOver===false)return false;
  if(stationsOn(s)||s.business.assignmentEnabled===false||!activeEmployees(s).length)return true;
  // Assignment happens at start: a usable reservation, or any free worker on shift.
  return employeeUsable(s,g.employeeId,id) || Boolean(suggestedEmployee(s,id));
}
export function queueInfo(s: Workspace, id: string) {
  const queue=serviceQueue(s), index=queue.findIndex(g=>g.id===id);
  const eligible=activeEmployees(s).filter(e=>employeeOnShift(s,e)&&e.availability==="available");
  const free=eligible.some(e=>!employeeBusy(s,e.id,id));
  const reason = index>0 ? "queue" : s.business.assignmentEnabled===false || !activeEmployees(s).length || free ? "confirmation" : eligible.length ? "busy" : "unavailable";
  return {position:index<0?0:index+1,ahead:Math.max(0,index),reason} as {position:number;ahead:number;reason:"queue"|"confirmation"|"busy"|"unavailable"};
}
