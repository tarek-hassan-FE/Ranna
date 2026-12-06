import type { GuestLoyaltyCard } from "./guest-loyalty.ts";
import {centerWait} from "./center-discovery.ts";
import {estimatedWait,serviceSince} from "./operations.ts";
import { cairoDate } from "./cairo-time.ts";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "./validation.ts";
import type { Command, Workspace } from "./model.ts";
import { queueInfo, activePromotions, promotionsEnabled, cardExpired, currentProgram, programOpen } from "./vehicle.ts";
import { genericPickupInstruction, vehiclePickupInstruction, initialBusinessType } from "./business.ts";
import { publicCatalog } from "./service-packages.ts";
import { activePayment } from "./payment.ts";
import { effectiveReminder } from "./belongings-reminder.ts";
import { stationsOn, MVP_STATIONS } from "./stations.ts";

import { canHandOverVehicles } from "./role-presets.ts";

export type Role = "owner" | "cashier" | "counter" | "operator" | "admin" | "handover" | "display";
export function canCommand(role: Role, command: Command, permissions?:readonly string[], vehicle = false): boolean {
  if (vehicle && command.action === "ticket.status" && command.status === "collected")
    return canHandOverVehicles(role, permissions);
  if (role === "handover") return false;
  if(command.action==="policy.acknowledge")return command.source==="staff"&&role!=="display";
  if(command.action==="services.configure"||command.action==="services.availability")return role==="owner";
  if(command.action==="feature.toggle")return role==="owner";
  if(command.action==="guest.keys")return false;
  if(command.action==="guest.keysReceived")return ["owner","admin","cashier","counter","operator"].includes(role);
  // Choosing a specific worker at start is an assignment; without one, Ranna takes the rotation suggestion.
  if(command.action==="guest.start" && command.employeeId) return canCommand(role,{action:"guest.start",id:command.id,reason:""},permissions) && canCommand(role,{action:"employee.assign",kind:"guest",id:command.id,employeeId:command.employeeId,reason:""},permissions);
  if(command.action==="employee.status") return ["owner","admin","counter","operator"].includes(role) || Boolean(permissions?.includes("employee_assign"));
  if(command.action==="employee.link") return role==="owner";
  if(["guest.reorder","guest.cancelQr","employee.assign"].includes(command.action))return role==="owner"||role==="admin"||(permissions ? permissions.includes(command.action==="employee.assign"?"employee_assign":"queue_manage") : role==="operator");
  if (["device.create","device.pair","employee.pin","station.password","demo.reset","guest.join","queue.expire","ticket.details","member.enroll","member.link"].includes(command.action)) return false;
  if (command.action === "alert.acknowledge") return false;
  if(command.action === "business.setup" || command.action === "business.details" && command.onboarding) return role === "owner";
  if(command.action === "loyalty.void") return role === "owner";
  if (role === "owner" || role === "admin") return true;
  if(role === "operator") return canCommand("cashier",command) || canCommand("counter",command);
  if (role === "cashier") return command.action === "visit.section" || command.action === "ticket.create" || command.action === "guest.create" || command.action === "visit.redeem" || command.action === "member.renew";
  if (role === "counter") return command.action === "station.advance" || command.action === "station.back" || command.action === "visit.section" || command.action === "ticket.status" || command.action === "guest.status" || command.action === "guest.start" || command.action === "guest.extend" || command.action === "visit.redeem";
  return false;
}
export function emptyWorkspace(businessType?: unknown): Workspace {
  const type = initialBusinessType(businessType);
  const vehicleBusiness = type !== "generic";
  return { business: { type, name: "Your business", nameAr: "نشاطك", branch: "Egypt", pickup: vehicleBusiness ? vehiclePickupInstruction : genericPickupInstruction, configured: false, waitlist: vehicleBusiness, loyalty: false, target: 8 }, tickets: [], guests: [], members: [], activities: [], nextTicket: 1, nextGuest: 1, requests: [] };
}
const claimsSchema = z.object({ workspace: z.string().uuid(), id: z.string().uuid(), kind: z.enum(["ticket", "guest"]), exp: z.number().int() });
export type Claims = z.infer<typeof claimsSchema>;
export function canCustomerCommand(claims: Claims, command: Command) {
  return (command.action === "policy.acknowledge" && command.source === "guest" && command.kind === claims.kind && command.id === claims.id)
    || (command.action === "guest.keys" && claims.kind === "guest" && command.id === claims.id)
    || (command.action === "ticket.details" && claims.kind === "ticket" && command.id === claims.id)
    || (command.action === "alert.acknowledge" && command.kind === claims.kind && command.id === claims.id)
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
const isVehicleBusinessForProjection = (s:Workspace)=>s.business.type === "car_wash" || s.business.type === "car_detailing";
export function customerWorkspace(s: Workspace, claims: Claims): Workspace & { queueEstimate?:ReturnType<typeof centerWait>; queue?:ReturnType<typeof queueInfo>; estimatedWait?:{min:number;max:number}|null; ahead: number; customerCard?: GuestLoyaltyCard; stationMode?: boolean; serviceSince?: number; rewardRedeemed?: true; passLinked?: true } {
  const ticket = claims.kind === "ticket" ? s.tickets.find(t => t.id === claims.id) : undefined;
  const guest = claims.kind === "guest" ? s.guests.find(g => g.id === claims.id) : undefined;
  if (!ticket && !guest) throw new Error("Ticket not found.");
  const member = s.business.loyalty && s.members.find(m => m.id === (ticket?.memberId ?? guest?.memberId) && m.customerId);
  const serviceTicket = ticket ?? (guest?.ticketId ? s.tickets.find(t => t.id === guest.ticketId) : undefined);
  const program = member ? member.program ?? currentProgram(s) : undefined;
  const award = serviceTicket?.loyaltyAward;
  const earned = award && !award.voidedAt ? award : undefined;
  const activeVisit = ["waiting", "called", "in_service", "preparing", "ready"].includes((ticket ?? guest)!.status);
  // MVP station mode: the guest sees three plain states (in the wash, ready, collected), with no
  // queue position, line or estimate.
  const stationMode = MVP_STATIONS && stationsOn(s);
  const benefitVisit = member && program ? member.stamps >= program.target ? program.target : activeVisit && member.lastEarnedDay !== cairoDate(Date.now()) ? member.stamps + 1 : earned?.visit : undefined;
  return {
    ...emptyWorkspace(), business: {...publicBusiness(s), payment: activePayment(s.business.payment, (ticket ?? guest)!.status),
      // Only the pickup policy text: shown to the guest while the car is washed (folded) and when it is ready.
      ...(s.business.pickupPolicy ? { pickupPolicy: { ar: s.business.pickupPolicy.ar, en: s.business.pickupPolicy.en } } : {})},
    customerCard: member && program ? {stamps:member.stamps,target:program.target,expiresAt:member.expiresAt !== undefined || program.endAt !== null ? Math.min(member.expiresAt ?? Infinity,program.endAt ?? Infinity) : undefined,expired:cardExpired(member,Date.now()) || !programOpen(program,Date.now()),rewardReady:member.stamps>=program.target && !cardExpired(member,Date.now()) && programOpen(program,Date.now()),countedToday:member.lastEarnedDay===cairoDate(Date.now()),redeemed:Boolean(serviceTicket?.loyaltyRedeem),benefitNote:program.milestones.find(m => m.visit === benefitVisit)?.note,benefitOnThisVisit:activeVisit || Boolean(earned),earnedAt:earned?.at,cycle:`${program.version}:${member.cycleStartedAt ?? 0}`} : undefined,
    tickets: ticket ? [{ id: ticket.id, number: ticket.number, status: ticket.status, createdAt: ticket.createdAt, readyAt: ticket.readyAt, acknowledgedAt: ticket.acknowledgedAt, collectedAt: ticket.collectedAt, intakePending: isVehicleBusinessForProjection(s) && !ticket.phone && ticket.status === "preparing", services:ticket.services, policyRequired:ticket.policyRequired&&!ticket.policyReceipt, carModel:ticket.carModel,plate:ticket.plate, name: "", note: "", reference: "" }] : [],
    guests: guest ? [{ id: guest.id, number: guest.number, size: guest.size, name: "", status: guest.status, keysHandedOver:guest.keysHandedOver, createdAt: guest.createdAt, calledAt: guest.calledAt, acknowledgedAt: guest.acknowledgedAt, deadlineAt:guest.deadlineAt, missedAt:guest.missedAt, readyAt:guest.readyAt, completedAt:guest.completedAt, services:guest.services, policyRequired:guest.policyRequired&&!guest.policyReceipt, carModel:guest.carModel, plate:guest.plate }] : [],
    ...(stationMode ? { stationMode: true } : {}),
    ...(serviceTicket?.status === "preparing" && (serviceTicket.phone || serviceTicket.guestId) ? { serviceSince: serviceSince(serviceTicket) } : {}),
    // Yes/no only, so the guest page never guesses an amount to pay when a reward or pass changes it.
    ...(serviceTicket?.loyaltyRedeem ? { rewardRedeemed: true as const } : {}),
    ...((ticket ?? guest)?.washPassId || serviceTicket?.washPassId ? { passLinked: true as const } : {}),
    estimatedWait:guest&&!stationMode?estimatedWait(s,guest.id):undefined,
    queueEstimate:guest&&!stationMode&&isVehicleBusinessForProjection(s)&&["waiting","called"].includes(guest.status)?centerWait(s,Date.now(),guest.id):undefined,
    queue:guest&&!stationMode&&isVehicleBusinessForProjection(s)?queueInfo(s,guest.id):undefined,
    ahead: guest && !stationMode ? (isVehicleBusinessForProjection(s)?queueInfo(s,guest.id).ahead:s.guests.filter(g=>g.status==="waiting"&&(g.queueOrder??g.number)<(guest.queueOrder??guest.number)).length) : 0,
  };
}
// Worker PIN hashes and pairing-code hashes never leave the server.
export function staffWorkspace(s: Workspace, role: Role): Workspace {
  const out = staffProjection(s, role);
  const manager = role === "owner" || role === "admin";
  return {
    ...out,
    // What a service costs the center is for the owner only.
    ...(role !== "owner" && out.business.services ? { business: { ...out.business, services: { ...out.business.services, items: out.business.services.items.map(({ cost: _cost, ...item }) => item) } } } : {}),
    ...(out.employees ? { employees: out.employees.map(({ pinHash, ...e }) => ({ ...e, ...(pinHash ? { hasPin: true } : {}) })) } : {}),
    stationSealed: undefined,
    stationPasswords: manager && out.stationPasswords ? Object.fromEntries(Object.keys(out.stationPasswords).map(id => [id, "set"])) : undefined,
    stationDevices: manager ? out.stationDevices?.map(({ codeHash: _code, passwordHash: _password, ...d }) => d) : undefined,
  };
}
function staffProjection(s: Workspace, role: Role): Workspace {
  if (role === "owner") return s;
  if (s.business.setupDraft) {
    const { setupDraft: _draft, ...business } = s.business;
    s = { ...s, business };
  }
  if (role === "admin") return s;
  if (role === "handover") return {
    ...s, requests: [], activities: [], members: [], employees: [], shifts: [],
    tickets: s.tickets.filter(t => t.status === "ready"),
    guests: s.guests.filter(g => g.status === "ready"),
  };
  if (role === "display") return { ...emptyWorkspace(), business: publicBusiness(s), tickets: s.tickets.filter(t => ["preparing", "ready"].includes(t.status)).map(t => ({ id: t.id, number: t.number, status: t.status, createdAt: t.createdAt, name: "", reference: "", note: "" })) };
  return { ...s, requests: [], activities: [], members: ["cashier","operator"].includes(role) ? s.members : s.members.map(m=>({...m,name:"",phone:undefined,history:undefined})) };
}

// Public projections deliberately omit internal program notes and employee configuration.
// Phone, map link and offers are owner-provided public contact details.
export function publicBusiness(s: Workspace): Workspace["business"] {
  const b = s.business;
  const reminder=effectiveReminder(b.belongingsReminder,isVehicleBusinessForProjection(s));
  return {placePolicy:b.placePolicy?{...b.placePolicy,assisted:false}:undefined,belongingsReminder:reminder&&{enabled:true,...reminder},servicesEnabled:b.servicesEnabled,services:b.servicesEnabled?publicCatalog(b.services):undefined,returnEnabled:b.returnEnabled,type:b.type,name:b.name,nameAr:b.nameAr,branch:b.branch,pickup:b.pickup,waitlist:b.waitlist,loyaltyEnrollmentEnabled:b.loyalty,loyalty:false,target:0,configured:b.configured,phone:b.phone,mapUrl:b.mapUrl,promotions:activePromotions(s),promotionsEnabled:promotionsEnabled(s)};
}
const joinClaimsSchema = z.object({scope:z.literal("join"),workspace:z.string().uuid(),version:z.number().int().nonnegative()});
// Compact entrance token: 16-byte workspace UUID + 4-byte version, 128-bit truncated MAC.
// ~50 characters keeps the printed QR sparse enough for Android cameras to hold a lock.
export function signJoin(workspace:string,version:number,secret:string) {
  const claims=joinClaimsSchema.parse({scope:"join",workspace,version});
  if(secret.length<32)throw new Error("Invalid signing key");
  const bytes=Buffer.alloc(20);Buffer.from(claims.workspace.replaceAll("-",""),"hex").copy(bytes);bytes.writeUInt32BE(claims.version,16);
  const payload=bytes.toString("base64url");
  return payload+"."+createHmac("sha256",secret).update("join2:"+payload).digest().subarray(0,16).toString("base64url");
}
function compactJoin(parts:string[],secret:string) {
  const bytes=Buffer.from(parts[0],"base64url");if(bytes.length!==20||bytes.toString("base64url")!==parts[0])return null;
  const expected=createHmac("sha256",secret).update("join2:"+parts[0]).digest().subarray(0,16);const actual=Buffer.from(parts[1],"base64url");
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
  const hex=bytes.subarray(0,16).toString("hex");
  return joinClaimsSchema.parse({scope:"join",workspace:`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`,version:bytes.readUInt32BE(16)});
}
// Per-browser marker for the entrance QR: one active visit per browser per business.
// Domain-separated from ticket/join signatures; it grants no access by itself.
const joinDeviceSchema=z.object({workspace:z.string().uuid(),id:z.string().uuid(),exp:z.number().int()});
export function signJoinDevice(claims:z.infer<typeof joinDeviceSchema>,secret:string){
  if(secret.length<32)throw new Error("Ticket secret must have at least 32 characters.");
  const payload=Buffer.from(JSON.stringify(claims)).toString("base64url");
  return payload+"."+createHmac("sha256",secret).update("join-device:"+payload).digest("base64url");
}
export function verifyJoinDevice(token:string|undefined,secret:string,now=Date.now()){
  try {
    if(!token||secret.length<32||token.length>1024)return null;
    const parts=token.split(".");if(parts.length!==2)return null;
    const expected=createHmac("sha256",secret).update("join-device:"+parts[0]).digest();const actual=Buffer.from(parts[1],"base64url");
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
    const claims=joinDeviceSchema.parse(JSON.parse(Buffer.from(parts[0],"base64url").toString()));
    return claims.exp>now?claims:null;
  }catch{return null;}
}
export function verifyJoin(token:string,secret:string) {
  try {
    if(secret.length<32||token.length>1024)return null;
    const parts=token.split(".");if(parts.length!==2)return null;
    if(parts[0].length===27)return compactJoin(parts,secret);
    // Legacy JSON tokens stay valid so already-printed entrance QRs keep working.
    const expected=createHmac("sha256",secret).update("join:"+parts[0]).digest();const actual=Buffer.from(parts[1],"base64url");
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
    return joinClaimsSchema.parse(JSON.parse(Buffer.from(parts[0],"base64url").toString()));
  }catch{return null;}
}
