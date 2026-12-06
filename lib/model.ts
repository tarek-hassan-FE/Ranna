import { acceptPolicy, policyAcceptance, type PlacePolicy, type PolicyVisit } from "./place-policy.ts";
import { serviceCatalogSchema, serviceCategoriesSchema, hiddenServicesSchema, publicCatalog, serviceRequestSchema, selectServices, type ServiceCatalog, type ServiceSelection } from "./service-packages.ts";
import { z } from "./validation.ts";
import { businessTypeSchema, genericPickupInstruction, vehiclePickupInstruction, type BusinessType } from "./business.ts";
import { serviceQueue, canStartVisit, joinSchema, vehicleFields, waitPolicySchema, waitingDefaults, keyHandoverRequired, programSchema, promotionsSchema, optionalBusinessPhone, mapUrlSchema, currentPromotions, promotionsEnabled, isVehicleBusiness, activeGuest, guestPosition, employeeAssignment, employeeBusy, employeeOnShift, employeeUsable, currentProgram, programOpen, cardExpired, type WaitPolicy, type Program, type Promotion, type LegacyPromotion, type Employee, type Shift, activeEmployees, activeShifts, suggestedEmployee, employeeQueue } from "./vehicle.ts";
import { paymentSchema, type PaymentInstructions } from "./payment.ts";
import { reminderSchema, type BelongingsReminder } from "./belongings-reminder.ts";
import { pickupPolicySchema, savedPickupPolicy, type PickupPolicy } from "./pickup-policy.ts";
import { cairoDate } from "./cairo-time.ts";
import { deviceCreateSchema, deviceLive, pinHashSchema, allStations, type StationDevice } from "./stations.ts";
import { stationConfigSchema, sectionsOf, stationsOn, stationOf, nextStation, previousStation, routeOf, validateStationConfig, RECEPTION, PICKUP, type StationConfig, type StationSpan, enterStation, leaveStation } from "./stations.ts";
import { setupAnswers, setupPickupInstruction, setupPreferences, setupQuestion, type SetupAnswers, type SetupPreferences, type SetupQuestion } from "./owner-setup.ts";

export type TicketStatus = "preparing" | "ready" | "collected" | "cancelled";
export type Ticket = PolicyVisit & { sectionId?:string; stationId?:string; stations?:StationSpan[]; receivedBy?:string; handedOverBy?:string; washPassId?:string; services?:ServiceSelection; guestName?:string; detailsConfirmedAt?:number; intakePending?:boolean; id: string; number: number; reference: string; name: string; note: string; status: TicketStatus; createdAt: number; readyAt?: number; acknowledgedAt?: number; collectedAt?: number; memberId?: string; phone?: string; carModel?: string; plate?: string; guestId?: string; employeeId?: string; assignments?: {employeeId:string;at:number;reason:string;prevOrder?:number;movedTo?:number}[]; loyaltyAward?:{memberId:string;programVersion:number;visit:number;note:string;at:number;by?:string;voidedAt?:number;voidedBy?:string;voidReason?:string}; loyaltyRedeem?:{memberId:string;programVersion:number;at:number;by?:string} };
export type Guest = PolicyVisit & { sectionId?:string; washPassId?:string; services?:ServiceSelection; keysHandedOver?:boolean; keysUpdatedAt?:number; keysReceivedBy?:string; source?:"qr"; note?:string; reference?:string; id: string; number: number; name: string; size: number; status: "waiting" | "called" | "seated" | "no_show" | "cancelled" | "in_service" | "ready" | "completed"; createdAt: number; calledAt?: number; acknowledgedAt?: number; phone?:string; carModel?:string; plate?:string; queueOrder?:number; nextAt?:number; deadlineAt?:number; skipMode?:"manual"|"auto"; missedCount?:number; missedAt?:number; readyAt?:number; completedAt?:number; ticketId?:string; memberId?:string; employeeId?:string; assignments?:{employeeId:string;at:number;reason:string}[] };
export type Member = { lastEarnedDay?:string;customerId?:string;linkRequestId?:string;consentAt?:number; id: string; name: string; stamps: number; redeemed: number; phone?:string; program?:Program; cycleStartedAt?:number; expiresAt?:number; history?:{stamps:number;program:Program;endedAt:number;reason:string}[] };
export type Activity = { id: string; text: string; textAr: string; time: number; actor?:string };
const setupName = z.string().trim().min(1).max(60);
const setupBranch = z.string().trim().min(1).max(70);
type SetupDraft = { version: 1; name: string; branch?: string; next?: SetupQuestion; launch?: SetupAnswers; preferences?: SetupPreferences };

const onboardingSchema = z.strictObject({
  step:z.number().int().min(0).max(9),waitlist:z.boolean(),completed:z.boolean(),
  rolePresets:z.array(z.enum(["reception","service","operator","manager"])).max(4).optional(),
  joinEnabled:z.boolean().optional(),waitPolicy:waitPolicySchema.optional(),payment:paymentSchema.optional(),
  operations:z.strictObject({serviceMinutes:z.number().int().min(1).max(240),stalledMinutes:z.number().int().min(5).max(480),pickupMinutes:z.number().int().min(5).max(240)}).optional(),
});

export type Workspace = { stationDevices?: StationDevice[]; stationPasswords?: Record<string, string>; stationSealed?: Record<string, string>; business: { stations?: StationConfig; placePolicy?: PlacePolicy; pickupPolicy?: PickupPolicy; belongingsReminder?: BelongingsReminder; servicesEnabled?:boolean; services?:ServiceCatalog; pickupEnabled?:boolean; assignmentEnabled?:boolean; returnEnabled?:boolean; onboarding?:z.infer<typeof onboardingSchema>; setupDraft?:SetupDraft; rotation?:{mode:"round_robin"|"manual";shiftId:string|null}; operations?:{serviceMinutes:number;stalledMinutes:number;pickupMinutes:number}; type?: BusinessType; waitPolicy?:WaitPolicy; program?:Program; promotions?:Promotion[]; promotionsEnabled?:boolean; promotion?:LegacyPromotion; payment?:PaymentInstructions; loyaltyEnrollmentEnabled?:boolean; joinEnabled?:boolean; joinVersion?:number; phone?:string; mapUrl?:string; name: string; nameAr: string; branch: string; pickup: string; waitlist: boolean; loyalty: boolean; target: number; configured: boolean }; shifts?:Shift[]; employees?:Employee[]; tickets: Ticket[]; guests: Guest[]; members: Member[]; activities: Activity[]; nextTicket: number; nextGuest: number; requests: string[] };

export const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("policy.acknowledge"),kind:z.enum(["guest","ticket"]),id:z.string().uuid(),acceptance:policyAcceptance,source:z.enum(["guest","staff"])}),
  z.strictObject({action:z.literal("services.availability"),hiddenIds:hiddenServicesSchema}),
  z.strictObject({action:z.literal("services.configure"),items:serviceCatalogSchema,categories:serviceCategoriesSchema.optional(),expectedRevision:z.number().int().nonnegative().optional()}),
  z.strictObject({action:z.literal("feature.toggle"),feature:z.enum(["pickup","join","return","assignment","loyalty","promotions","services"]),enabled:z.boolean()}),
  z.strictObject({action:z.literal("guest.keysReceived"),id:z.string().uuid()}),
  z.strictObject({action:z.literal("guest.keys"),id:z.string().uuid(),handedOver:z.boolean()}),
  z.strictObject({action:z.literal("operations.configure"),policy:z.strictObject({serviceMinutes:z.number().int().min(1).max(240),stalledMinutes:z.number().int().min(5).max(480),pickupMinutes:z.number().int().min(5).max(240)})}),
  z.strictObject({action:z.literal("member.link"),id:z.string().uuid(),customerId:z.string().uuid(),phone:vehicleFields.phone,linkRequestId:z.string().uuid(),reason:z.string().trim().min(3).max(160),kind:z.enum(["ticket","guest"]),entryId:z.string().uuid()}),
  z.strictObject({action:z.literal("member.enroll"),customerId:z.string().uuid(),name:z.string().trim().min(1).max(50),phone:vehicleFields.phone,kind:z.enum(["ticket","guest"]),id:z.string().uuid()}),
  z.strictObject({ action:z.literal("ticket.details"), id:z.string().uuid(), details:joinSchema, services:serviceRequestSchema.optional() }),
  z.strictObject({ action: z.literal("alert.acknowledge"), kind: z.enum(["ticket", "guest"]), id: z.string(), readyAt: z.number().int().positive() }),
  z.strictObject({ action: z.literal("ticket.create"), reference: z.string().trim().max(40).default(""), name: z.string().trim().max(50).default(""), note: z.string().trim().max(160).default(""), ...vehicleFields }),
  z.strictObject({ action: z.literal("ticket.status"), id: z.string(), status: z.enum(["preparing", "ready", "collected", "cancelled"]) }),
  z.strictObject({ action: z.literal("guest.create"), sectionId:z.string().max(40).optional(), note:z.string().trim().max(160).default(""),reference:z.string().trim().max(40).default(""), name: z.string().trim().max(50), size: z.number().int().min(1).max(20), ...vehicleFields, services:serviceRequestSchema.optional() }),
  z.strictObject({ action: z.literal("guest.status"), id: z.string(), status: z.enum(["waiting", "called", "seated", "no_show", "cancelled"]) }),
  // Rewards are redeemed only inside the card owner's own visit; stamps are voided only by the owner.
  z.strictObject({ action: z.literal("visit.redeem"), id: z.string() }),
  z.strictObject({ action: z.literal("loyalty.void"), id: z.string(), reason: z.string().trim().min(3).max(160) }),
  z.strictObject({
    action: z.literal("business.setup"), name: setupName, branch: setupBranch.optional(),
    waitlist: z.boolean().optional(), next: setupQuestion.optional(), launch: setupAnswers.optional(), preferences: setupPreferences.optional(),
  }),
  z.strictObject({action:z.literal("business.details"),onboarding:onboardingSchema.optional(),type:businessTypeSchema.optional(),phone:optionalBusinessPhone.optional(),mapUrl:mapUrlSchema.optional(),name:z.string().trim().min(1).max(60),nameAr:z.string().trim().max(60),branch:z.string().trim().min(1).max(70),pickup:z.string().trim().min(1).max(100)}),
  z.strictObject({ action: z.literal("business.update"), onboarding:onboardingSchema.optional(), rotation:z.strictObject({mode:z.enum(["round_robin","manual"]),shiftId:z.string().uuid().nullable()}).optional(), configured:z.boolean().optional(), operations:z.strictObject({serviceMinutes:z.number().int().min(1).max(240),stalledMinutes:z.number().int().min(5).max(480),pickupMinutes:z.number().int().min(5).max(240)}).optional(), waitPolicy:waitPolicySchema.optional(), program:programSchema.safeExtend({version:z.number().int().nonnegative()}).optional(), loyaltyEnrollmentEnabled:z.boolean().optional(), joinEnabled:z.boolean().optional(), joinVersion:z.number().int().nonnegative().optional(), phone:optionalBusinessPhone.optional(), mapUrl:mapUrlSchema.optional(), type: businessTypeSchema.optional(), name: z.string().trim().min(1).max(60), nameAr: z.string().trim().max(60), branch: z.string().trim().min(1).max(70), pickup: z.string().trim().min(1).max(100), waitlist: z.boolean(), loyalty: z.boolean(), target: z.number().int().min(1).max(30) }).transform(({onboarding,rotation,configured,operations,waitPolicy,program,loyaltyEnrollmentEnabled,joinEnabled,joinVersion,...settings})=>settings),
  z.strictObject({ action: z.literal("module.toggle"), module: z.enum(["waitlist", "loyalty"]), enabled: z.boolean() }),
  z.strictObject({ action: z.literal("guest.join"), keysHandedOver:z.boolean(), acceptance:policyAcceptance.optional(), services:serviceRequestSchema.optional(), id:z.string().uuid(), name:z.string().trim().max(50).default(""), ...vehicleFields }),
  z.strictObject({action:z.literal("guest.cancelQr"),ids:z.array(z.string().uuid()).min(1).max(100)}),
  z.strictObject({action:z.literal("guest.reorder"),id:z.string(),position:z.number().int().min(1).max(100),reason:z.string().trim().min(3).max(160),expectedOrder:z.array(z.string()).max(100)}),
  z.strictObject({ action: z.literal("guest.start"), id:z.string(), washPassId:z.string().uuid().optional(), employeeId:z.string().optional(), reason:z.string().trim().max(160).default("") }),
  z.strictObject({ action: z.literal("guest.extend"), id:z.string(), minutes:z.number().int().min(1).max(60) }),
  z.strictObject({ action: z.literal("queue.expire") }),
  z.strictObject({ action: z.literal("waiting.configure"), enabled:z.boolean().optional(), policy:waitPolicySchema, joinEnabled:z.boolean() }),
  z.strictObject({ action: z.literal("join.rotate") }),
  z.strictObject({ action: z.literal("loyalty.configure"), program:programSchema }),
  z.strictObject({ action: z.literal("member.renew"), id:z.string() }),
  z.strictObject({ action: z.literal("promotions.configure"), promotions: promotionsSchema }),
  z.strictObject({ action: z.literal("payment.configure"), payment:paymentSchema }),
  z.strictObject({ action: z.literal("reminder.configure"), reminder:reminderSchema }),
  z.strictObject({ action: z.literal("pickupPolicy.configure"), policy:pickupPolicySchema }),
  z.strictObject({ action: z.literal("employee.create"), name:z.string().trim().min(1).max(50), shiftIds:z.array(z.string().uuid()).max(20).default([]) }),
  z.strictObject({ action: z.literal("employee.update"), id:z.string(), name:z.string().trim().min(1).max(50), availability:z.enum(["available","break","off_duty"]), shiftIds:z.array(z.string().uuid()).max(20).optional() }),
  z.strictObject({ action: z.literal("employee.assign"), kind:z.enum(["ticket","guest"]), id:z.string(), employeeId:z.string(), reason:z.string().trim().max(160).default("") }),
  z.strictObject({action:z.literal("shift.create"),name:z.string().trim().min(1).max(50),start:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),end:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)}),
  z.strictObject({action:z.literal("shift.update"),id:z.string().uuid(),name:z.string().trim().min(1).max(50),start:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),end:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)}),
  z.strictObject({ action: z.literal("employee.status"), id:z.string(), availability:z.enum(["available","break","off_duty"]) }),
  z.strictObject({ action: z.literal("employee.archive"), id:z.string(), archived:z.boolean() }),
  z.strictObject({ action: z.literal("employee.reorder"), id:z.string(), to:z.enum(["up","down","front","back"]) }),
  z.strictObject({ action: z.literal("employee.link"), id:z.string(), memberId:z.string().uuid().nullable() }),
  z.strictObject({action:z.literal("shift.archive"),id:z.string().uuid(),archived:z.boolean()}),
  z.strictObject({action:z.literal("shift.activate"),shiftId:z.string().uuid().nullable()}),
  z.strictObject({action:z.literal("rotation.mode"),mode:z.enum(["round_robin","manual"])}),
  z.strictObject({action:z.literal("rotation.configure"),mode:z.enum(["round_robin","manual"]),shiftId:z.string().uuid().nullable()}),
  z.strictObject({action:z.literal("stations.configure"),config:stationConfigSchema}),
  // One tap moves a car to its next station. `from` guards against a stale double tap.
  z.strictObject({action:z.literal("station.advance"),kind:z.enum(["guest","ticket"]),id:z.string(),from:z.string().max(40),by:z.string().max(80).optional()}),
  // Station phones: created and paired only by the server (codes and PINs are hashed there).
  z.strictObject({action:z.literal("device.create"),...deviceCreateSchema}),
  z.strictObject({action:z.literal("device.pair"),id:z.string().uuid()}),
  z.strictObject({action:z.literal("device.revoke"),id:z.string().uuid()}),
  z.strictObject({action:z.literal("station.password"),station:z.string().max(40),passwordHash:pinHashSchema,sealed:z.string().max(200)}),
  z.strictObject({action:z.literal("employee.pin"),id:z.string(),pinHash:pinHashSchema.nullable()}),
  z.strictObject({action:z.literal("station.back"),id:z.string(),from:z.string().max(40)}),
  z.strictObject({action:z.literal("visit.section"),kind:z.enum(["guest","ticket"]),id:z.string(),sectionId:z.string().max(40)}),
  z.strictObject({ action: z.literal("demo.reset") }),
]);
export type Command = z.input<typeof commandSchema>;
export const code = (number: number) => `A-${String(number).padStart(3, "0")}`;
export const waitCode = (number: number) => `W-${String(number).padStart(2, "0")}`;
// Blank public contact fields clear the saved value instead of storing "".
const contact = (value:{phone?:string;mapUrl?:string}) => ({
  ...(value.phone!==undefined?{phone:value.phone.trim()||undefined}:{}),
  ...(value.mapUrl!==undefined?{mapUrl:value.mapUrl.trim()||undefined}:{}),
});

export function seed(now = Date.now(), customerId?:string): Workspace {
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
    activities: [{ id: "seed-ready", text: "A-102 is ready for pickup", textAr: "الطلب A-102 جاهز للاستلام", time: now - 2 * 60000 }, { id: "seed-new", text: "A-104 joined the queue", textAr: "اتضاف الطلب A-104", time: now - 3 * 60000 }, { id: "seed-collected", text: "A-101 was collected", textAr: "اتسلّم الطلب A-101", time: now - 16 * 60000 }],
  };
}

export function applyCommand(input: Workspace, raw: Command, requestId: string, now = Date.now(), customerId?:string): Workspace {
  const parsed = commandSchema.parse(raw);
  if (input.requests.includes(requestId)) return input;
  // A station tap is translated into the existing stage command when it crosses a stage.
  const station = parsed.action === "station.advance" ? planStationAdvance(input, parsed, now) : undefined;
  const cmd = station?.command ?? parsed;
  let s = structuredClone(input);
  const record = (text: string, textAr: string) => { s.activities.unshift({ id: crypto.randomUUID(), text, textAr, time: now }); s.activities = s.activities.slice(0, 30); };
  // Just-in-time assignment: explicit choice, else a still-usable reservation, else the next worker in rotation.
  const startVisit = (g: Guest, chosenId?: string, reason = "", washPassId?:string) => {
    // Station mode records who worked each station instead of reserving one worker per car.
    if (s.business.assignmentEnabled !== false && !stationsOn(s) && activeEmployees(s).length) {
      const suggested = suggestedEmployee(s, g.id);
      const reserved = employeeUsable(s, g.employeeId, g.id) ? g.employeeId : undefined;
      const employeeId = chosenId ?? reserved ?? suggested?.id;
      const employee = s.employees!.find(e => e.id === employeeId);
      if (!employee || !employeeUsable(s, employee.id, g.id)) throw new Error("Employee is busy or unavailable. الموظف مشغول أو غير متاح.");
      if (employee.id !== reserved) {
        const outOfTurn = (s.business.rotation?.mode !== "manual" && employee.id !== suggested?.id) || Boolean(g.employeeId && g.employeeId !== employee.id);
        if (outOfTurn && !reason) throw new Error("Add a reason for reassignment or choosing out of order.");
        if (g.employeeId) restoreTurn(g);
        if ((g.assignments?.length ?? 0) >= 100) throw new Error("Assignment history limit reached for this order.");
        g.employeeId = employee.id; g.assignments = [...(g.assignments ?? []), { employeeId: employee.id, at: now, reason, ...takeTurn(employee) }];
      }
    }
    if (s.tickets.filter(t => ["preparing","ready"].includes(t.status)).length >= 100) throw new Error("The active service limit is 100.");
    const ticket:Ticket = {id:crypto.randomUUID(),number:s.nextTicket++,name:g.name,reference:g.reference || g.plate || g.carModel || waitCode(g.number),note:g.note || "",services:g.services,status:"preparing",createdAt:now,guestId:g.id,...(g.sectionId?{sectionId:g.sectionId}:{}),phone:g.phone,carModel:g.carModel,plate:g.plate,memberId:g.memberId,employeeId:g.employeeId,assignments:g.assignments};
    if(washPassId){ticket.washPassId=washPassId;g.washPassId=washPassId;}
    s.tickets.push(ticket); g.ticketId = ticket.id; g.status = "in_service";
    record(`${waitCode(g.number)} started service`, `بدأت خدمة ${waitCode(g.number)}`);
  };
  // Round robin moves a worker to the back when a car is assigned; remember where they were.
  const takeTurn = (employee: Employee) => {
    if (s.business.rotation?.mode === "manual") return {};
    const prevOrder = employee.order; employee.order = Math.max(0, ...(s.employees ?? []).map(e => e.order)) + 1;
    return { prevOrder, movedTo: employee.order };
  };
  // Give the turn back when the car is cancelled or taken away before the worker served it.
  const restoreTurn = (entry: { employeeId?: string; assignments?: Ticket["assignments"] }) => {
    const last = entry.assignments?.at(-1), employee = s.employees?.find(e => e.id === entry.employeeId);
    if (employee && last?.employeeId === employee.id && last.prevOrder !== undefined && employee.order === last.movedTo) employee.order = last.prevOrder;
  };
  // A called guest who never came: the first miss sends them to the end of the line, the second drops them.
  const missTurn = (g: Guest) => {
    restoreTurn(g);
    g.missedCount = (g.missedCount ?? 0) + 1;
    if (g.missedCount > 1) {
      g.status = "no_show";
      record(`${waitCode(g.number)} skipped after a second missed call`, `اتخطى ${waitCode(g.number)} بعد ما فاته النداء تاني مرة`);
      return;
    }
    backToLine(g); g.missedAt = now;
    record(`${waitCode(g.number)} missed the call and moved to the end of the line`, `${waitCode(g.number)} فاته النداء ورجع لآخر الدور`);
  };
  const backToLine = (g: Guest) => {
    g.status = "waiting"; g.calledAt = undefined; g.acknowledgedAt = undefined; g.deadlineAt = undefined; g.employeeId = undefined;
    g.queueOrder = Math.max(0, ...s.guests.map(guestPosition)) + 1;
  };
  // Only queue actions move overdue turns. Other saves (keys, policy, handover…) may not change another visit.
  if (["queue.expire", "guest.status", "guest.start", "guest.extend"].includes(cmd.action))
    for (const g of s.guests) if (g.status === "called" && g.skipMode === "auto" && g.deadlineAt !== undefined && g.deadlineAt <= now) missTurn(g);
  if (cmd.action === "alert.acknowledge") {
    if(cmd.kind==="guest"&&s.guests.some(g=>g.id===cmd.id&&g.status==="called"&&g.keysHandedOver===true))throw new Error("Keys already handed over; no return acknowledgement needed.");
    const entry = cmd.kind === "ticket" ? s.tickets.find(t => t.id === cmd.id) : s.guests.find(g => g.id === cmd.id);
    const readyAt = cmd.kind === "ticket" ? (entry as Ticket | undefined)?.readyAt : (entry as Guest | undefined)?.status === "ready" ? (entry as Guest).readyAt : (entry as Guest | undefined)?.calledAt;
    if (!entry || !["ready", "called"].includes(entry.status) || readyAt !== cmd.readyAt) throw new Error("This alert has changed. Refresh your ticket and try again.");
    if (!entry.acknowledgedAt) {
      entry.acknowledgedAt = now;
      const number = cmd.kind === "ticket" ? code(entry.number) : waitCode(entry.number);
      record(`${number}: customer noted the alert`, `${number}: العميل شاف التنبيه`);
    }
  }
  if (cmd.action === "policy.acknowledge") {
    const entry = (cmd.kind === "guest" ? s.guests : s.tickets).find(item => item.id === cmd.id);
    if (!entry?.policyRequired || entry.policyReceipt || !["waiting", "called", "preparing"].includes(entry.status))
      throw new Error("This visit cannot change its policy acknowledgement. الزيارة دي ما ينفعش تغيّر تأكيد السياسة.");
    entry.policyReceipt = acceptPolicy(s.business.placePolicy, cmd.acceptance, now, cmd.source);
    record("Center policy acknowledged", "اتسجّل الاطلاع على سياسة المركز");
  }
  if (cmd.action === "ticket.details") {
    const ticket=s.tickets.find(t=>t.id===cmd.id);
    if(!isVehicleBusiness(s) || !ticket || ticket.status!=="preparing" || ticket.phone) throw new Error("Vehicle details are already submitted or this ticket is closed. بيانات العربية اتسجلت أو التذكرة اتقفلت.");
    const details=joinSchema.parse(cmd.details);
    if(s.guests.some(g=>g.phone===details.phone && activeGuest(g.status)) || s.tickets.some(t=>t.id!==ticket.id && t.phone===details.phone && ["preparing","ready"].includes(t.status))) throw new Error("An active visit already uses this phone. الرقم مرتبط بزيارة حالية.");
    ticket.services=selectServices(s.business,cmd.services);
    ticket.detailsConfirmedAt=now;ticket.guestName=details.name;ticket.phone=details.phone;ticket.carModel=details.carModel;ticket.plate=details.plate;
    const registered=s.business.loyalty&&customerId&&s.members.find(m=>m.customerId===customerId);if(registered)ticket.memberId=registered.id;
    record(`${code(ticket.number)}: vehicle details received`,`${code(ticket.number)}: اتسلّم بيانات العربية`);
  }
  if (cmd.action === "ticket.create") {
    if(s.business.pickupEnabled===false)throw new Error("Direct pickup tickets are disabled. التذاكر المباشرة متوقفة.");
    if (s.tickets.filter(t => t.status === "preparing" || t.status === "ready").length >= 100) throw new Error("Finish some active tickets first. The active ticket limit is 100.");
    if (cmd.reference && s.tickets.some(t => t.reference === cmd.reference && ["preparing", "ready"].includes(t.status))) throw new Error("That receipt reference already has an active ticket.");
    if (isVehicleBusiness(s) && (cmd.phone || cmd.carModel || cmd.plate) && (!cmd.phone || !cmd.carModel && !cmd.plate)) throw new Error("Enter a phone number and car model or plate.");
    if (cmd.phone && (s.guests.some(g=>g.phone===cmd.phone && activeGuest(g.status)) || s.tickets.some(t=>t.phone===cmd.phone && ["preparing","ready"].includes(t.status)))) throw new Error("An active visit already uses this phone. Open it instead.");
    const ticket: Ticket = { ...(isVehicleBusiness(s) && s.business.placePolicy ? {policyRequired:true} : {}), id: crypto.randomUUID(), number: s.nextTicket++, reference: cmd.reference, name: cmd.name, note: cmd.note, status: "preparing", createdAt: now, phone:cmd.phone, carModel:cmd.carModel, plate:cmd.plate };
    s.tickets.push(ticket);
    record(`${code(ticket.number)} joined the queue`, `اتضاف الطلب ${code(ticket.number)}`);
  }
  if (cmd.action === "ticket.status") {
    const ticket = s.tickets.find(t => t.id === cmd.id);
    if (!ticket) throw new Error("Ticket not found.");
    const allowed: Record<TicketStatus, TicketStatus[]> = { preparing: ["ready", "cancelled"], ready: ["preparing", "collected", "cancelled"], collected: [], cancelled: [] };
    if (!allowed[ticket.status].includes(cmd.status)) throw new Error("This ticket has already changed. Refresh and try again.");
    // Direct tickets wait for the guest to scan and enter the car; reception-registered visits may have no mobile.
    if(isVehicleBusiness(s) && !ticket.phone && !ticket.guestId && ["ready","collected"].includes(cmd.status)) throw new Error("The customer must scan the QR and enter vehicle details first. العميل لازم يسجّل بيانات العربية من الكود الأول.");
    if (cmd.status === "cancelled" && ticket.status === "preparing") restoreTurn(ticket);
    ticket.status = cmd.status;
    if (cmd.status === "ready") { ticket.readyAt = now; ticket.acknowledgedAt = undefined; }
    // Station history stays accurate when My shift changes the stage directly.
    if (cmd.status === "preparing" && stationsOn(s)) enterStation(s, ticket, stationOf(s, undefined, ticket)!, now);
    else if (cmd.status !== "preparing") leaveStation(ticket, now);
    if (cmd.status === "preparing") { if(ticket.employeeId && !employeeUsable(s,ticket.employeeId,ticket.id)) ticket.employeeId=undefined; ticket.readyAt = undefined; ticket.acknowledgedAt = undefined; }
    if (cmd.status === "collected") {
      ticket.collectedAt = now;
      // Only cards owned by a verified customer account earn, at most once per Cairo day.
      const member = s.members.find(m => m.id === ticket.memberId && m.customerId);
      if (member && s.business.loyalty && !ticket.washPassId) {
        const p = member.program ?? currentProgram(s);
        if (member.lastEarnedDay === cairoDate(now)) record("Service completed; today's loyalty visit was already counted", "الخدمة خلصت؛ زيارة النهارده اتحسبت قبل كده في الولاء");
        else if (!cardExpired(member, now) && programOpen(p, now)) {
          if (!member.program) { member.program = structuredClone(p); member.cycleStartedAt = now; member.expiresAt = p.validityDays ? now + p.validityDays * 86400000 : undefined; }
          member.stamps += 1; member.lastEarnedDay = cairoDate(now);
          ticket.loyaltyAward = {memberId:member.id,programVersion:p.version,visit:member.stamps,note:p.milestones.find(n=>n.visit===member.stamps)?.note ?? "",at:now};
        } else record("Service completed; loyalty card expired or program closed", "الخدمة خلصت؛ كارت الولاء منتهي أو البرنامج مغلق");
      }
    }
    const guest = s.guests.find(g => g.id === ticket.guestId);
    if (guest) { guest.employeeId = ticket.employeeId; guest.status = cmd.status === "collected" ? "completed" : cmd.status === "preparing" ? "in_service" : cmd.status; guest.readyAt = ticket.readyAt; guest.acknowledgedAt = undefined; if(cmd.status === "collected") guest.completedAt = now; }
    const labels = { preparing: ["returned to preparing", "رجع للتحضير"], ready: ["is ready for pickup", "جاهز للاستلام"], collected: ["was collected", "اتسلّمه"], cancelled: ["was cancelled", "تم إلغاؤه"] };
    record(`${code(ticket.number)} ${labels[cmd.status][0]}`, `${code(ticket.number)} ${labels[cmd.status][1]}`);
  }
  if (cmd.action === "guest.create" || cmd.action === "guest.join") {
    if (!isVehicleBusiness(s) && !s.business.waitlist) throw new Error("The waiting list is disabled.");
    if (s.guests.filter(g => activeGuest(g.status)).length >= 100) throw new Error("The waiting list is full.");
    // Reception may skip the mobile; a guest checking in by QR always gives one.
    if (isVehicleBusiness(s) && ((cmd.action === "guest.join" && !cmd.phone) || (!cmd.carModel && !cmd.plate))) throw new Error("Enter a phone number and car model or plate.");
    if (cmd.action === "guest.join" && !cmd.keysHandedOver && s.business.returnEnabled===false) throw new Error(keyHandoverRequired);
    if (cmd.action === "guest.join" && (!s.business.joinEnabled || !s.business.configured || !isVehicleBusiness(s))) throw new Error("Online check-in is unavailable. Please ask reception.");
    if (cmd.phone && (s.guests.some(g => g.phone === cmd.phone && activeGuest(g.status)) || s.tickets.some(t => t.phone === cmd.phone && !t.guestId && ["preparing","ready"].includes(t.status)))) throw new Error("Unable to add this check-in. Please ask reception.");
    if (cmd.action === "guest.create" && cmd.services && !isVehicleBusiness(s)) throw new Error("Service quotes require a vehicle workspace.");
    // Reception can pick the section in the same step; it must be a configured, visible one.
    if (cmd.action === "guest.create" && cmd.sectionId && !sectionsOf(s).some(x => x.id === cmd.sectionId)) throw new Error("Section not found. القسم مش موجود.");
    const services = selectServices(s.business, cmd.services);
    const policyVisit = isVehicleBusiness(s) && s.business.placePolicy ? {
      policyRequired: true,
      policyReceipt: cmd.action === "guest.join" ? acceptPolicy(s.business.placePolicy,cmd.acceptance,now,"guest") : undefined,
    } : {};
    s.guests.push({ ...policyVisit, id: cmd.action === "guest.join" ? cmd.id : services ? requestId : crypto.randomUUID(), number: s.nextGuest++, name: cmd.name || "Customer", size: cmd.action === "guest.join" ? 1 : cmd.size, status: "waiting", createdAt: now, phone:cmd.phone, carModel:cmd.carModel, plate:cmd.plate, services, ...cmd.action==="guest.create"?{note:cmd.note,reference:cmd.reference}:{source:"qr" as const,keysHandedOver:cmd.keysHandedOver,keysUpdatedAt:now}, queueOrder: Math.max(0,...s.guests.map(guestPosition)) + 1 });
    if (cmd.action === "guest.create" && cmd.sectionId) s.guests.at(-1)!.sectionId = cmd.sectionId;
    const registered=s.business.loyalty&&customerId&&s.members.find(m=>m.customerId===customerId);if(registered)s.guests.at(-1)!.memberId=registered.id;
    record(`${cmd.name} joined the waiting list`, `انضم ${cmd.name} لقائمة الانتظار`);
    // Registration never starts service; staff explicitly confirm the start.

  }
  if(cmd.action==="guest.keys" || cmd.action==="guest.keysReceived") {
    const handedOver=cmd.action==="guest.keysReceived" || cmd.handedOver;
    const g=s.guests.find(g=>g.id===cmd.id);
    if(!isVehicleBusiness(s)||!g||!["waiting","called"].includes(g.status))throw new Error("This visit can no longer change its keys status. الزيارة اتغيّرت؛ حدّث الصفحة.");
    if(cmd.action==="guest.keys"&&g.status==="called"&&g.skipMode==="auto"&&g.deadlineAt!==undefined&&g.deadlineAt<=now)throw new Error("Your arrival allowance ended. Please check with reception. مهلة الوصول خلصت؛ راجع الاستقبال.");
    if(g.keysHandedOver===true || (!handedOver && g.keysHandedOver!==undefined))throw new Error("Keys status already recorded. حالة المفتاح اتسجلت بالفعل.");
    if(!handedOver && s.business.returnEnabled===false)throw new Error("Hand over your keys before joining. سلّم المفتاح للفريق.");
    g.keysHandedOver=handedOver;g.keysUpdatedAt=now;
    if(handedOver){g.calledAt=undefined;g.acknowledgedAt=undefined;g.deadlineAt=undefined;g.skipMode=undefined;}
    record(cmd.action==="guest.keysReceived"?"Staff confirmed keys received":handedOver?"Guest declared keys handed over":"Guest will return with their car",cmd.action==="guest.keysReceived"?"الفريق أكّد استلام المفتاح":handedOver?"العميل أكّد تسليم المفتاح":"العميل هيرجع بالعربية");
  }
  if(cmd.action==="services.availability"){
    const catalog=s.business.services as ServiceCatalog|undefined;
    if(!catalog||cmd.hiddenIds.some(id=>!catalog.items.some(item=>item.id===id)))throw new Error("Services changed. Refresh the branch menu.");
    s.business.services={...catalog,hiddenIds:cmd.hiddenIds,revision:catalog.revision+1};
    record("Branch service availability updated","اتحدّثت الخدمات المتاحة في الفرع");
  }
  if(cmd.action==="services.configure") {
    if (cmd.expectedRevision !== undefined && cmd.expectedRevision !== (s.business.services?.revision ?? 0))
      throw new Error("The service menu changed. Review the current menu and try again. قائمة الخدمات اتغيّرت؛ راجعها وحاول تاني.");
    const categories=cmd.categories ?? s.business.services?.categories;
    if(cmd.items.some(item=>item.categoryId&&!categories?.some(category=>category.id===item.categoryId)))throw new Error("Choose a valid service category.");
    // A branch's own unavailable list (the primary's too) survives menu edits, minus removed services.
    const hiddenIds=s.business.services?.hiddenIds?.filter(id=>cmd.items.some(item=>item.id===id));
    s.business.services={revision:(s.business.services?.revision??0)+1,items:cmd.items,categories,...(hiddenIds?{hiddenIds}:{})};
    record("Service packages updated","اتحدّثت باقات الخدمات");
  }
  if(cmd.action==="feature.toggle") {
    const fields={pickup:"pickupEnabled",join:"joinEnabled",return:"returnEnabled",assignment:"assignmentEnabled",loyalty:"loyalty",services:"servicesEnabled"} as const;
    if(cmd.feature==="promotions") {
      // The list itself is saved in Promotions; the switch only controls display.
      if(cmd.enabled && !currentPromotions(s).some(p=>p.title&&p.description))throw new Error("Save at least one offer in Promotions first. احفظ عرض واحد على الأقل في صفحة العروض الأول.");
      s.business.promotionsEnabled=cmd.enabled;
    } else s.business[fields[cmd.feature]]=cmd.enabled;
    if(isVehicleBusiness(s))s.business.waitlist=true;
    record(`Feature ${cmd.feature}: ${cmd.enabled?"enabled":"disabled"}`,`الميزة ${cmd.feature}: ${cmd.enabled?"مفعلة":"متوقفة"}`);
  }
  if(cmd.action==="guest.cancelQr") {
    // Clears suspected spam: only entrance-QR visits that never started service.
    const cancelled=s.guests.filter(g=>cmd.ids.includes(g.id)&&g.source==="qr"&&["waiting","called"].includes(g.status));
    if(!cancelled.length)throw new Error("These QR check-ins already changed. Refresh and try again. التسجيلات دي اتغيّرت؛ حدّث الصفحة.");
    for(const g of cancelled){restoreTurn(g);g.status="cancelled";g.employeeId=undefined;}
    record(`Cancelled ${cancelled.length} unconfirmed QR check-ins`,`اتلغى ${cancelled.length} تسجيل من الكود لسه ما بدأش`);
  }
  if(cmd.action==="guest.reorder") {
    if(!isVehicleBusiness(s))throw new Error("Vehicle queue required.");
    const waiting=serviceQueue(s).filter(g=>g.status==="waiting");
    if(JSON.stringify(waiting.map(g=>g.id))!==JSON.stringify(cmd.expectedOrder))throw new Error("Queue changed. Refresh before changing position. الطابور اتغيّر؛ حدّث الصفحة.");
    const from=waiting.findIndex(g=>g.id===cmd.id);
    if(from<0 || cmd.position>waiting.length)throw new Error("Choose a waiting visit and valid position.");
    const [moved]=waiting.splice(from,1);waiting.splice(cmd.position-1,0,moved);
    const base=Math.max(0,...s.guests.filter(g=>g.status!=="waiting").map(guestPosition));
    waiting.forEach((g,i)=>g.queueOrder=base+i+1);
    record(`${waitCode(moved.number)} moved to waiting position ${cmd.position}: ${cmd.reason}`,`اتنقل ${waitCode(moved.number)} للمركز ${cmd.position}: ${cmd.reason}`);
  }
  if (cmd.action === "guest.status") {
    const guest = s.guests.find(g => g.id === cmd.id);
    if (!guest) throw new Error("Guest not found.");
    const allowed: Record<Guest["status"], Guest["status"][]> = { in_service:[], ready:[], completed:[], waiting: ["called", "cancelled"], called: ["seated", "no_show", "waiting", "cancelled"], seated: [], no_show: ["waiting"], cancelled: [] };
    if (!allowed[guest.status].includes(cmd.status)) throw new Error("This entry has already changed. Refresh and try again.");
    if(isVehicleBusiness(s)&&cmd.status==="called"&&guest.keysHandedOver===true)throw new Error("Keys already handed over. Start service when ready. المفتاح متسلّم؛ ابدأ الخدمة لما تكون جاهز.");
    if (isVehicleBusiness(s) && cmd.status === "seated") throw new Error("Start a vehicle service instead.");
    if(cmd.status==="no_show"&&guest.keysHandedOver===true)throw new Error("The car is already here; cancel instead of marking no-show.");
    if (cmd.status === "no_show" && guest.deadlineAt && now < guest.deadlineAt) throw new Error("The arrival allowance has not expired. Extend or cancel the turn instead.");
    if (cmd.status === "waiting" && guest.phone && (s.guests.some(g=>g.id!==guest.id && g.phone===guest.phone && activeGuest(g.status)) || s.tickets.some(t=>t.phone===guest.phone && ["preparing","ready"].includes(t.status)))) throw new Error("An active visit already uses this phone. Open it instead.");
    if(isVehicleBusiness(s)&&cmd.status==="called"&&serviceQueue(s).find(g=>g.status==="waiting")?.id!==guest.id)throw new Error("Change queue position with a reason before calling ahead. غيّر الترتيب بالسبب الأول.");
    if (cmd.status === "no_show" && isVehicleBusiness(s)) missTurn(guest);
    else {
      if (guest.employeeId && ["cancelled","no_show","waiting"].includes(cmd.status)) restoreTurn(guest);
      // Staff bringing back a dropped guest gives them a fresh start.
      if (guest.status === "no_show") { guest.missedCount = undefined; guest.missedAt = undefined; }
      guest.status = cmd.status;
      if (cmd.status === "called") { guest.missedAt = undefined; if(guest.employeeId && !employeeUsable(s,guest.employeeId,guest.id)) guest.employeeId = undefined; guest.calledAt = now; guest.acknowledgedAt = undefined; guest.deadlineAt = isVehicleBusiness(s) ? now + (s.business.waitPolicy?.graceMinutes ?? waitingDefaults.graceMinutes) * 60000 : undefined; guest.skipMode = isVehicleBusiness(s) ? s.business.waitPolicy?.mode ?? waitingDefaults.mode : undefined; }
      if (cmd.status === "waiting") backToLine(guest);
      record(`${guest.name}: ${cmd.status.replaceAll("_", " ")}`, `${guest.name}: ${{ waiting: "مستني دوره", called: "الدور جاهز", seated: "تم الدخول", no_show: "مجاش", cancelled: "تم الإلغاء" }[cmd.status]}`);
    }
  }
  if(cmd.action==="operations.configure"){s.business.operations=cmd.policy;record("Operational timing updated","اتحدّث مدد الخدمة والتنبيه");}
  if(cmd.action==="member.link"){
    const member=s.members.find(m=>m.id===cmd.id);
    if(!s.business.loyalty||!cmd.phone||!member||member.phone!==cmd.phone||member.customerId&&member.customerId!==cmd.customerId||s.members.some(m=>m.id!==member.id&&m.customerId===cmd.customerId))throw new Error("فيه مشكلة في ربط الكارت. راجع ملكية الحساب والرقم.");
    member.customerId=cmd.customerId;member.linkRequestId=cmd.linkRequestId;member.consentAt=now;
    const entry=cmd.kind==="ticket"?s.tickets.find(t=>t.id===cmd.entryId):s.guests.find(g=>g.id===cmd.entryId);
    if(entry?.phone===cmd.phone){entry.memberId=member.id;const linked=cmd.kind==="guest"?s.tickets.find(t=>t.guestId===entry.id):s.guests.find(g=>g.ticketId===entry.id);if(linked)linked.memberId=member.id;}
    record("Legacy card linked after staff identity check: "+cmd.reason,"تم ربط كارت قديم بعد تأكيد الهوية: "+cmd.reason);
  }
  if(cmd.action==="member.enroll"){
    // The verified account is the identity; the visit capability proves this guest holds the visit.
    if(!s.business.loyalty)throw new Error("برنامج الولاء متوقف في المكان ده.");
    const entry=cmd.kind==="ticket"?s.tickets.find(t=>t.id===cmd.id):s.guests.find(g=>g.id===cmd.id);
    if(!entry || !["preparing","ready","waiting","called","in_service"].includes(entry.status))throw new Error("الزيارة خلصت أو اتقفلت. اشترك من زيارتك الجاية قبل التسليم.");
    if(isVehicleBusiness(s) && !entry.phone)throw new Error("سجّل بيانات عربيتك من التذكرة الأول.");
    let member=s.members.find(m=>m.customerId===cmd.customerId);
    if(entry.memberId && entry.memberId!==member?.id)throw new Error("الزيارة دي مرتبطة بحساب ولاء تاني.");
    if(!member){if(s.members.length>=100)throw new Error("تم الوصول لحد أعضاء البرنامج في النسخة الحالية.");member={id:crypto.randomUUID(),name:cmd.name,phone:cmd.phone,customerId:cmd.customerId,consentAt:now,stamps:0,redeemed:0};s.members.push(member);}
    entry.memberId=member.id;
    if(cmd.kind==="guest"){const ticket=s.tickets.find(t=>t.guestId===entry.id);if(ticket)ticket.memberId=member.id;}else {const guest=s.guests.find(g=>g.ticketId===entry.id);if(guest)guest.memberId=member.id;}
    record("Registered customer joined loyalty","عميل مسجّل اشترك في برنامج الولاء");
  }
  if (cmd.action === "visit.redeem") {
    if (!s.business.loyalty) throw new Error("Enable loyalty first.");
    const ticket = s.tickets.find(t => t.id === cmd.id);
    const m = ticket && s.members.find(m => m.id === ticket.memberId && m.customerId);
    const p = m?.program ?? currentProgram(s);
    if (!ticket || !["preparing","ready"].includes(ticket.status) || ticket.loyaltyRedeem || ticket.washPassId) throw new Error("Redeem the reward during the customer's active visit. الاستبدال بيتم أثناء زيارة العميل.");
    if (!m || cardExpired(m, now) || !programOpen(p, now) || m.stamps < p.target) throw new Error("This card does not have enough stamps.");
    m.stamps -= p.target; m.redeemed += 1;
    ticket.loyaltyRedeem = {memberId:m.id,programVersion:p.version,at:now};
    if (m.stamps === 0) { m.program = undefined; m.cycleStartedAt = undefined; m.expiresAt = undefined; }
    record(`${code(ticket.number)}: loyalty reward redeemed`, `${code(ticket.number)}: اتصرفت مكافأة الولاء`);
  }
  if (cmd.action === "loyalty.void") {
    const ticket = s.tickets.find(t => t.id === cmd.id);
    const award = ticket?.loyaltyAward;
    const m = award && s.members.find(m => m.id === award.memberId);
    if (!ticket || !award || award.voidedAt || !m) throw new Error("This loyalty visit can't be cancelled. زيارة الولاء دي مش قابلة للإلغاء.");
    if (m.stamps < 1) throw new Error("The stamp was already used for a reward. الختم اتستخدم في مكافأة.");
    m.stamps -= 1; award.voidedAt = now; award.voidReason = cmd.reason;
    record(`${code(ticket.number)}: loyalty visit cancelled — ${cmd.reason}`, `${code(ticket.number)}: اتلغت زيارة الولاء — ${cmd.reason}`);
  }
  if (cmd.action === "business.setup") {
    const business = s.business;
    if (business.configured) throw new Error("Setup is already complete. Use business settings to make changes. الإعداد خلص؛ تقدر تعدّل من الإعدادات.");
    const vehicle = isVehicleBusiness(s);
    const draft = business.setupDraft;
    if (cmd.branch && draft && draft.name !== cmd.name)
      throw new Error("The saved center name has changed. Go back and review it. اسم المركز المحفوظ اتغيّر؛ ارجع وراجعه.");
    if ((cmd.next || cmd.launch || cmd.preferences) && (!cmd.branch || (!vehicle && !cmd.preferences)))
      throw new Error("Enter a car-wash branch name before saving first-day setup. اكتب اسم فرع المغسلة قبل ما تكمّل الإعداد.");
    const launch = cmd.launch ?? draft?.launch;
    const preferences = cmd.preferences ?? draft?.preferences;
    if (cmd.next || !cmd.branch || (!preferences && !vehicle && cmd.waitlist === undefined)) {
      business.setupDraft = {
        version: 1, name: cmd.name, branch: cmd.branch ?? draft?.branch,
        ...(cmd.next ? { next: cmd.next } : {}),
        ...(launch ? { launch } : {}),
        ...(preferences ? { preferences } : {}),
      };
      record("Setup progress saved", "اتحفظ تقدم الإعداد");
    } else {
      if (preferences && (!cmd.preferences || !preferences.pickup || !preferences.operations || !preferences.payment))
        throw new Error("Complete pickup, service timing and payment guidance before finishing. كمّل مكان الاستلام ومدة الخدمة وطريقة الدفع الأول.");
      if (launch) {
        if (!cmd.launch)
          throw new Error("Refresh to finish first-day setup. حدّث الصفحة علشان تكمّل إعداد أول يوم.");
        if (!launch.pricing || (!preferences && !launch.staffing) || (launch.policyRequired === undefined && !business.placePolicy))
          throw new Error("Review first-day setup before finishing. راجع إعدادات أول يوم قبل ما تخلّص.");
        if (launch.pricing === "ranna" && (!business.servicesEnabled || !publicCatalog(business.services).items.some(item => item.price > 0)))
          throw new Error("Add an available wash with a price before finishing. ضيف خدمة متاحة بسعرها قبل ما تخلّص.");
        if (launch.staffing === "team" && !launch.staffEmail)
          throw new Error("Add a reception email before finishing. ضيف إيميل الاستقبال قبل ما تخلّص.");
        if (launch.policyRequired && !business.placePolicy)
          throw new Error("Publish the center policy before finishing. انشر سياسة المركز قبل ما تخلّص.");
      }
      const legacy = business.onboarding;
      business.name = cmd.name;
      // The seeded Arabic placeholder must not override the actual display name.
      if (business.nameAr === "نشاطك") business.nameAr = "";
      business.branch = cmd.branch;
      if (preferences?.pickup) business.pickup = setupPickupInstruction(preferences.pickup);
      else business.pickup ||= vehicle ? vehiclePickupInstruction : genericPickupInstruction;
      business.waitlist = vehicle || (preferences ? legacy?.waitlist ?? business.waitlist : cmd.waitlist === true);
      if (vehicle) {
        business.joinEnabled ??= true;
        business.returnEnabled ??= false;
      }
      business.waitPolicy ??= legacy?.waitPolicy;
      business.operations = preferences?.operations ?? business.operations ?? legacy?.operations;
      business.payment = preferences?.payment ?? business.payment ?? legacy?.payment;
      business.configured = true;
      delete business.setupDraft;
      delete business.onboarding;
      record("Business details saved", "اتحفظت بيانات النشاط");
    }
  }
  if(cmd.action==="business.details") {
    const {action,onboarding,...details}=cmd;
    if(onboarding && (s.business.configured || s.business.setupDraft)) throw new Error("Setup is already complete. Use business settings to make changes. الإعداد خلص؛ تقدر تعدّل من الإعدادات.");
    s.business={
      ...s.business,...details,...contact(details),
      ...(onboarding?{onboarding}:{}),
      ...(onboarding?.completed?{
        waitlist:isVehicleBusiness(s)?true:onboarding.waitlist,
        ...(onboarding.joinEnabled!==undefined?{joinEnabled:(isVehicleBusiness(s)||onboarding.waitlist)&&onboarding.joinEnabled}:{}),
        ...(onboarding.waitPolicy?{waitPolicy:onboarding.waitPolicy}:{}),
        ...(onboarding.operations?{operations:onboarding.operations}:{}),
        ...(onboarding.payment?{payment:onboarding.payment}:{}),
      }:{}),
      type:details.type??s.business.type??"generic",
      configured:s.business.configured || !onboarding || onboarding.completed,
    };
    record(onboarding && !onboarding.completed?"Setup progress saved":"Business details saved",onboarding && !onboarding.completed?"اتحفظ تقدم الإعداد":"بيانات النشاط اتحفظت");
  }
  if (cmd.action === "business.update") {
    const { action, ...business } = cmd;
    business.loyalty=s.business.loyalty;
    if(isVehicleBusiness(s))business.waitlist=true;
    if (business.target !== s.business.target && !s.business.program) for(const m of s.members) if(m.stamps>0 && !m.program) m.program=structuredClone(currentProgram(s));
    s.business = { ...s.business, ...business, ...contact(business), target: s.business.program?.target ?? business.target, type: business.type ?? s.business.type ?? "generic", configured: true };
    record("Business settings updated", "اتحدّث إعدادات النشاط");
  }
  if (cmd.action === "waiting.configure") { s.business.waitPolicy = cmd.policy; record("Waiting policy updated", "اتحدّث قواعد الانتظار"); }
  if (cmd.action === "join.rotate") s.business.joinVersion = (s.business.joinVersion ?? 0) + 1;
  if (cmd.action === "loyalty.configure") {
    // Freeze legacy earned balances before changing the current program.
    for (const m of s.members) if (m.stamps > 0 && !m.program) m.program = structuredClone(currentProgram(s));
    s.business.program = {...cmd.program,version:(s.business.program?.version ?? 0)+1}; s.business.target = cmd.program.target;
    record("Loyalty program updated; existing cycles retain their rules", "اتحدّث برنامج الولاء مع الاحتفاظ بقواعد الكروت الحالية");
  }
  if (cmd.action === "member.renew") {
    const m = s.members.find(m => m.id === cmd.id);
    if (!m || !cardExpired(m, now)) throw new Error("Only expired cards can start a new cycle.");
    if ((m.history?.length ?? 0) >= 50) throw new Error("Card history is full. Contact the owner before starting another cycle.");
    m.history = [...(m.history ?? []), {stamps:m.stamps,program:m.program ?? currentProgram(s),endedAt:now,reason:"expired"}];
    m.stamps = 0; m.program = undefined; m.expiresAt = undefined; m.cycleStartedAt = undefined;
    record("Expired loyalty cycle archived and renewed", "اتحفظ دورة الولاء المنتهية وبدء دورة جديدة");
  }
  if (cmd.action === "promotions.configure") {
    // Offer ids are generated in list order so a saved offer keeps its identity across edits.
    s.business.promotions = cmd.promotions.map((p, i) => ({ ...p, id: p.id || `offer-${i + 1}` }));
    record("Customer offers updated", "اتحدّثت عروض العملاء");
  }
  if (cmd.action === "payment.configure") { s.business.payment = cmd.payment; record("Payment instructions updated", "اتحدّثت تعليمات الدفع"); }
  if (cmd.action === "pickupPolicy.configure") {
    s.business.pickupPolicy = savedPickupPolicy(cmd.policy);
    record(s.business.pickupPolicy ? "Pickup policy updated" : "Pickup policy removed", s.business.pickupPolicy ? "اتحدّثت سياسة الاستلام" : "اتشالت سياسة الاستلام");
  }
  if (cmd.action === "reminder.configure") { s.business.belongingsReminder = cmd.reminder; record("Belongings reminder updated", "اتحدّث تذكير المتعلقات"); }
  if (cmd.action === "guest.extend") {
    const g = s.guests.find(g => g.id === cmd.id);
    if (!g || g.status !== "called" || g.keysHandedOver===true) throw new Error("This turn is no longer called.");
    g.deadlineAt = Math.max(now,g.deadlineAt ?? now) + cmd.minutes * 60000;
    record(`${waitCode(g.number)} arrival extended`, `تم تمديد مهلة ${waitCode(g.number)}`);
  }
  if (cmd.action === "guest.start") {
    const g = s.guests.find(g => g.id === cmd.id);
    if (!g || !["waiting","called"].includes(g.status)) throw new Error("Call this customer before starting service.");
    // Only station sections enforce line order; reception may start any waiting car.
    if(g.status==="waiting" && stationsOn(s) && !canStartVisit(s,g.id) && g.keysHandedOver!==false)throw new Error("Follow queue order before starting. اتبع ترتيب الدور.");
    if(g.keysHandedOver===false)throw new Error("The guest must return and confirm handing over their keys. العميل لازم يرجع ويأكّد تسليم المفتاح.");
    if(!canStartVisit(s,g.id))throw new Error("No free employee on this shift. Wait or mark someone available. مفيش موظف فاضي في الوردية دي.");
    if (cmd.washPassId && !g.services?.items.some(item => item.price > 0))
      throw new Error("Record a priced wash before using a pass. سجّل سعر الغسلة قبل استخدام الاشتراك.");
    startVisit(g, cmd.employeeId, cmd.reason, cmd.washPassId);
  }
  if (cmd.action === "employee.create") {
    if (cmd.shiftIds.some(id=>!s.shifts?.some(shift=>shift.id===id))) throw new Error("Shift not found.");
    s.employees ??= []; if (activeEmployees(s).length >= 50) throw new Error("Employee limit is 50."); if (s.employees.length >= 200) throw new Error("Archived employee history is full.");
    s.employees.push({id:crypto.randomUUID(),name:cmd.name,availability:"available",shiftIds:cmd.shiftIds,order:Math.max(0,...s.employees.map(e => e.order))+1});
    record(`Employee added: ${cmd.name}`, `اتضاف الموظف ${cmd.name}`);
  }
  if (cmd.action === "employee.update") {
    const employee = s.employees?.find(e => e.id === cmd.id); if(!employee) throw new Error("Employee not found.");
    if(cmd.shiftIds?.some(id=>!s.shifts?.some(shift=>shift.id===id))) throw new Error("Shift not found.");
    employee.name = cmd.name; employee.availability = cmd.availability;
    if(cmd.shiftIds) employee.shiftIds=cmd.shiftIds;
    record(`Employee availability updated: ${cmd.name}`, `اتحدّث إتاحة الموظف ${cmd.name}`);
  }
  if (cmd.action === "employee.assign") {
    if(s.business.assignmentEnabled===false)throw new Error("Employee assignment is disabled. تعيين الموظفين متوقف.");
    const employee = s.employees?.find(e => e.id === cmd.employeeId);
    const entry = cmd.kind === "ticket" ? s.tickets.find(t => t.id === cmd.id && t.status === "preparing") : s.guests.find(g => g.id === cmd.id && ["waiting","called"].includes(g.status));
    if (!employee || !entry) throw new Error("Choose an employee and active order.");
    if(employee.availability!=="available" || !employeeOnShift(s,employee) || employeeBusy(s,employee.id,entry.id))throw new Error("Employee is busy or unavailable; a reason cannot override capacity. الموظف مشغول أو غير متاح.");
    const first = suggestedEmployee(s, entry.id);
    const override = (s.business.rotation?.mode!=="manual" && first?.id!==employee.id) || Boolean(entry.employeeId && entry.employeeId!==employee.id);
    if (override && !cmd.reason) throw new Error("Add a reason for reassignment or choosing out of order.");
    if ((entry.assignments?.length ?? 0) >= 100) throw new Error("Assignment history limit reached for this order.");
    if (entry.employeeId && entry.employeeId !== employee.id) restoreTurn(entry);
    const turn = entry.employeeId === employee.id ? {} : takeTurn(employee);
    entry.employeeId = employee.id; entry.assignments = [...(entry.assignments ?? []),{employeeId:employee.id,at:now,reason:cmd.reason,...turn}];
    if (cmd.kind === "ticket") { const g = s.guests.find(g => g.ticketId === entry.id); if(g) {g.employeeId = employee.id;g.assignments = entry.assignments;} }
    record(`${employee.name} assigned to ${cmd.kind === "ticket" ? code(entry.number) : waitCode(entry.number)}${cmd.reason ? ": " + cmd.reason : ""}`, `اتعيّن ${employee.name} إلى ${cmd.kind === "ticket" ? code(entry.number) : waitCode(entry.number)}${cmd.reason ? ": " + cmd.reason : ""}`);
  }
  if(cmd.action==="shift.create" || cmd.action==="shift.update") {
    s.shifts??=[];
    if(cmd.start===cmd.end)throw new Error("Shift start and end must differ.");
    if(cmd.action==="shift.create") {if(activeShifts(s).length>=20)throw new Error("Shift limit is 20.");if(s.shifts.length>=60)throw new Error("Shift limit is 20.");s.shifts.push({id:crypto.randomUUID(),name:cmd.name,start:cmd.start,end:cmd.end});}
    else {const shift=s.shifts.find(x=>x.id===cmd.id);if(!shift)throw new Error("Shift not found.");Object.assign(shift,{name:cmd.name,start:cmd.start,end:cmd.end});}
    record("Shift roster updated", "اتحدّث الوردية");
  }
  if (cmd.action === "employee.status") {
    const employee = activeEmployees(s).find(e => e.id === cmd.id); if (!employee) throw new Error("Employee not found.");
    employee.availability = cmd.availability;
    record(`${employee.name}: ${cmd.availability.replace("_", " ")}`, `${employee.name}: ${{ available: "متاح", break: "استراحة", off_duty: "خارج الشغل" }[cmd.availability]}`);
  }
  if (cmd.action === "employee.archive") {
    const employee = s.employees?.find(e => e.id === cmd.id); if (!employee) throw new Error("Employee not found.");
    if (cmd.archived && employeeAssignment(s, employee.id)) throw new Error("Finish or reassign this employee's car first. خلّص أو انقل عربية الموظف الأول.");
    if (!cmd.archived && employee.archivedAt && activeEmployees(s).length >= 50) throw new Error("Employee limit is 50.");
    if (cmd.archived) { employee.archivedAt = now; employee.memberId = undefined; } else { employee.archivedAt = undefined; employee.order = Math.max(0, ...s.employees!.map(e => e.order)) + 1; }
    record(`${employee.name} ${cmd.archived ? "archived" : "restored"}`, `${employee.name} ${cmd.archived ? "اتأرشف" : "رجع للفريق"}`);
  }
  if (cmd.action === "employee.reorder") {
    const queue = employeeQueue(s), index = queue.findIndex(e => e.id === cmd.id); if (index < 0) throw new Error("Employee not found.");
    const [employee] = queue.splice(index, 1);
    queue.splice(cmd.to === "front" ? 0 : cmd.to === "back" ? queue.length : cmd.to === "up" ? Math.max(0, index - 1) : Math.min(queue.length, index + 1), 0, employee);
    queue.forEach((e, i) => { e.order = i + 1; });
    record("Rotation order updated", "اتغيّر ترتيب الدور");
  }
  if (cmd.action === "employee.link") {
    const employee = activeEmployees(s).find(e => e.id === cmd.id); if (!employee) throw new Error("Employee not found.");
    if (cmd.memberId && s.employees!.some(e => e.id !== employee.id && e.memberId === cmd.memberId)) throw new Error("This login is already linked to another employee. الحساب ده مربوط بموظف تاني.");
    employee.memberId = cmd.memberId ?? undefined;
    record(`${employee.name} login ${cmd.memberId ? "linked" : "unlinked"}`, `${cmd.memberId ? "اتربط" : "اتفك"} حساب ${employee.name}`);
  }
  if (cmd.action === "shift.archive") {
    const shift = s.shifts?.find(x => x.id === cmd.id); if (!shift) throw new Error("Shift not found.");
    if (cmd.archived && s.business.rotation?.shiftId === shift.id) throw new Error("Switch the active shift first. غيّر الوردية النشطة الأول.");
    if (!cmd.archived && shift.archivedAt && activeShifts(s).length >= 20) throw new Error("Shift limit is 20.");
    shift.archivedAt = cmd.archived ? now : undefined;
    record(`Shift ${cmd.archived ? "archived" : "restored"}: ${shift.name}`, `الوردية ${shift.name} ${cmd.archived ? "اتأرشفت" : "رجعت"}`);
  }
  if (cmd.action === "shift.activate") {
    const shift = cmd.shiftId ? activeShifts(s).find(x => x.id === cmd.shiftId) : undefined;
    if (cmd.shiftId && !shift) throw new Error("Shift not found.");
    s.business.rotation = { mode: s.business.rotation?.mode ?? "round_robin", shiftId: cmd.shiftId };
    record(shift ? `Shift started: ${shift.name}` : "Shift filter cleared", shift ? `بدأت وردية ${shift.name}` : "اتشال فلتر الوردية");
  }
  if (cmd.action === "rotation.mode") {
    s.business.rotation = { mode: cmd.mode, shiftId: s.business.rotation?.shiftId ?? null };
    record("Rotation method updated", "اتغيّر نظام الدور");
  }
  if(cmd.action==="rotation.configure") {
    if(cmd.shiftId && !s.shifts?.some(x=>x.id===cmd.shiftId))throw new Error("Shift not found.");
    s.business.rotation={mode:cmd.mode,shiftId:cmd.shiftId};record("Active shift and rotation updated", "اتحدّث الوردية النشطة ونظام الدور");
  }
  if (cmd.action === "module.toggle") { if(cmd.module==="waitlist"&&isVehicleBusiness(s))throw new Error("The internal vehicle queue stays available."); s.business[cmd.module] = cmd.enabled; }
  if (cmd.action === "stations.configure") {
    if (!isVehicleBusiness(s)) throw new Error("Stations are for vehicle centers.");
    validateStationConfig(s, cmd.config);
    s.business.stations = cmd.config;
    record(cmd.config.enabled ? "Station mode updated" : "Station mode turned off", cmd.config.enabled ? "اتحدّث نظام المحطات" : "اتقفل نظام المحطات");
  }
  if (cmd.action === "visit.section") {
    if (!sectionsOf(s).some(x => x.id === cmd.sectionId)) throw new Error("Section not found. القسم مش موجود.");
    const guest = cmd.kind === "guest" ? s.guests.find(g => g.id === cmd.id) : s.guests.find(g => g.ticketId === cmd.id);
    const ticket = cmd.kind === "ticket" ? s.tickets.find(t => t.id === cmd.id) : guest?.ticketId ? s.tickets.find(t => t.id === guest.ticketId) : undefined;
    const active = (guest && activeGuest(guest.status)) || (ticket && ["preparing", "ready"].includes(ticket.status));
    if (!active) throw new Error("This visit is closed. الزيارة اتقفلت.");
    if (guest) guest.sectionId = cmd.sectionId;
    if (ticket) ticket.sectionId = cmd.sectionId;
  }
  if (cmd.action === "station.back") {
    const ticket = s.tickets.find(t => t.id === cmd.id);
    const guest = ticket && s.guests.find(g => g.ticketId === ticket.id);
    if (!stationsOn(s) || !ticket || stationOf(s, guest, ticket) !== cmd.from) throw new Error("This car already moved. Refresh. العربية اتنقلت؛ حدّث الصفحة.");
    const back = previousStation(s, ticket, cmd.from);
    if (!back) throw new Error("This is the first station. دي أول محطة.");
    leaveStation(ticket, now);
    enterStation(s, ticket, back, now);
  }
  if (cmd.action === "device.create") {
    if (!stationsOn(s) || !allStations(s).some(x => x.id === cmd.station)) throw new Error("Turn on station mode and pick a station first. شغّل المحطات واختار محطة الأول.");
    if (cmd.expiresAt <= now || cmd.expiresAt > now + 31 * 86400000) throw new Error("Choose when this pairing ends. اختار ميعاد انتهاء الربط.");
    const kept = (s.stationDevices ?? []).filter(d => deviceLive(d, now));
    if (kept.length >= 30) throw new Error("Unpair some phones first. The limit is 30. افصل شوية موبايلات الأول.");
    s.stationDevices = [...kept, { id: cmd.id, station: cmd.station, label: cmd.label, kind: cmd.kind, createdAt: now, expiresAt: cmd.expiresAt, codeHash: cmd.codeHash, codeExpiresAt: cmd.codeExpiresAt ?? (cmd.kind === "phone" && !cmd.passwordHash ? now + 600000 : undefined), ...(cmd.passwordHash ? { passwordHash: cmd.passwordHash } : {}) }];
    record(`Station QR created: ${cmd.label}`, `اتعمل كود محطة: ${cmd.label}`);
  }
  if (cmd.action === "device.pair") {
    const device = s.stationDevices?.find(d => d.id === cmd.id);
    if (!deviceLive(device, now) || !device.codeHash || (device.codeExpiresAt !== undefined && device.codeExpiresAt <= now)) throw new Error("This QR has expired or was used. اطلب كود جديد من المدير.");
    device.pairedAt = now;
    // A phone code without a password works once; a password-protected or printed code stays until it expires or is unpaired.
    if (device.kind === "phone" && !device.passwordHash) { device.codeHash = undefined; device.codeExpiresAt = undefined; }
  }
  if (cmd.action === "device.revoke") {
    const device = s.stationDevices?.find(d => d.id === cmd.id);
    if (!device) throw new Error("Phone not found.");
    device.revokedAt = now; device.codeHash = undefined;
    record(`Station phone unpaired: ${device.label}`, `اتفصل موبايل المحطة: ${device.label}`);
  }
  if (cmd.action === "station.password") {
    if (!allStations(s).some(x => x.id === cmd.station)) throw new Error("Station not found. المحطة مش موجودة.");
    s.stationPasswords = { ...s.stationPasswords, [cmd.station]: cmd.passwordHash };
    s.stationSealed = { ...s.stationSealed, [cmd.station]: cmd.sealed };
    record(`Station password changed: ${cmd.station}`, `اتغيّرت كلمة سر المحطة: ${cmd.station}`);
  }
  if (cmd.action === "employee.pin") {
    const employee = s.employees?.find(e => e.id === cmd.id && !e.archivedAt);
    if (!employee) throw new Error("Employee not found.");
    if (cmd.pinHash) employee.pinHash = cmd.pinHash; else delete employee.pinHash;
  }
  station?.after(s);
  if (cmd.action === "demo.reset") s = seed(now);
  s.requests = [...s.requests, requestId].slice(-100);
  const finished = s.tickets.filter(t => ["collected", "cancelled"].includes(t.status)).slice(-200);
  s.tickets = [...finished, ...s.tickets.filter(t => ["preparing", "ready"].includes(t.status))].sort((a,b) => a.number - b.number);
  s.guests = [...s.guests.filter(g => !activeGuest(g.status)).slice(-100), ...s.guests.filter(g => activeGuest(g.status))].sort((a,b) => guestPosition(a) - guestPosition(b));
  return s;
}

type Advance = Extract<z.output<typeof commandSchema>, { action: "station.advance" }>;
// Works out what one station tap means. Crossing reception, the last service
// station or pickup reuses guest.start / ticket.status so every existing rule
// (policy, vehicle details, loyalty, alerts) still applies.
function planStationAdvance(input: Workspace, c: Advance, now: number): { command?: z.output<typeof commandSchema>; after: (s: Workspace) => void } {
  if (!stationsOn(input)) throw new Error("Station mode is off. نظام المحطات مقفول.");
  const find = (s: Workspace) => {
    const guest = c.kind === "guest" ? s.guests.find(g => g.id === c.id) : s.guests.find(g => g.ticketId === c.id);
    const ticket = c.kind === "ticket" ? s.tickets.find(t => t.id === c.id) : guest?.ticketId ? s.tickets.find(t => t.id === guest.ticketId) : undefined;
    return { guest, ticket };
  };
  const { guest, ticket } = find(input);
  if (stationOf(input, guest, ticket) !== c.from) throw new Error("This car already moved. Refresh. العربية اتنقلت؛ حدّث الصفحة.");
  if (c.by && !input.employees?.some(e => e.id === c.by && !e.archivedAt)) throw new Error("Worker not found. الموظف مش موجود.");
  if (c.from === RECEPTION) return {
    command: { action: "guest.start", id: guest!.id, reason: "" },
    after: s => { const t = s.tickets.find(x => x.guestId === guest!.id && x.status === "preparing"); if (!t) return; if (c.by) t.receivedBy = c.by; enterStation(s, t, routeOf(s, t)[0], now); },
  };
  if (c.from === PICKUP) return { command: { action: "ticket.status", id: ticket!.id, status: "collected" }, after: s => { const t = find(s).ticket; if (t && c.by) t.handedOverBy = c.by; } };
  const next = nextStation(input, ticket!, c.from);
  if (next === PICKUP) return { command: { action: "ticket.status", id: ticket!.id, status: "ready" }, after: s => { const t = find(s).ticket; if (t) leaveStation(t, now, c.by); } };
  return { after: s => { const t = find(s).ticket!; leaveStation(t, now, c.by); enterStation(s, t, next!, now); } };
}
/** The command the database should validate: a station tap that crosses a stage is checked as that stage change. */
export function effectiveCommand(s: Workspace, raw: Command, now = Date.now()) {
  const c = commandSchema.parse(raw);
  return c.action === "station.advance" ? planStationAdvance(s, c, now).command ?? c : c;
}
