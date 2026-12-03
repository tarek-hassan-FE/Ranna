import { z } from './validation.ts';
import { paymentSchema } from './payment.ts';
import { servicePackageSchema } from './service-packages.ts';
import { rememberedTickets, type TicketKind } from './guest-tickets.ts';
import type { Workspace } from './model.ts';

export const VISITS_KEY = 'ranna-guest-visits-v1';
const OLD_KEY = 'ranna-guest-tickets-v1';
const DAY = 86400000;
const stamp = z.number().finite().nonnegative();
const visitSchema = z.object({
  workspaceId:z.string().uuid().optional(),
  kind:z.enum(['ticket','guest']), id:z.string().regex(/^[A-Za-z0-9-]{1,100}$/), number:z.string().max(20),
  visitAt:stamp, updatedAt:stamp, completedAt:stamp.optional(), observedOnly:z.boolean().optional(),
  status:z.enum(['preparing','waiting','called','in_service','ready','collected','completed','seated','cancelled','no_show','unknown']),
  business:z.object({name:z.string().max(200),nameAr:z.string().max(200).optional(),branch:z.string().max(200),pickup:z.string().max(500)}).optional(),
  carModel:z.string().max(100).optional(),plate:z.string().max(100).optional(),
  services:z.object({items:z.array(servicePackageSchema.omit({active:true,cost:true})).max(30),total:z.number().int().nonnegative().max(300000000),currency:z.literal('EGP'),note:z.string().max(500)}).optional(),
  payment:paymentSchema.optional(),
  link:z.object({access:z.string().min(1).max(1024),expiresAt:stamp}).optional(),
});
export type GuestVisit = z.infer<typeof visitSchema>;
type Store = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const unavailable:Store={getItem:()=>null,setItem:()=>{throw new Error('Storage unavailable');},removeItem:()=>{}};
function deviceStore():Store {try{return globalThis.localStorage??unavailable;}catch{return unavailable;}}
export const finishedVisit = (status:string) => ['collected','completed','seated'].includes(status);
export const closedVisit = (status:string) => finishedVisit(status)||['cancelled','no_show'].includes(status);
export const visitKey = (v:Pick<GuestVisit,'kind'|'id'>) => `${v.kind}:${v.id}`;
export const visitHome = (v:Pick<GuestVisit,'kind'|'id'>) => `/guest?visit=${encodeURIComponent(visitKey(v))}`;
// History is sorted with active visits first; the home card instead follows arrival time.
export const latestGuestVisit = (visits:readonly GuestVisit[]) => visits.reduce<GuestVisit|undefined>((latest,visit)=>!latest||visit.visitAt>latest.visitAt||visit.visitAt===latest.visitAt&&visit.updatedAt>latest.updatedAt?visit:latest,undefined);
// Reviews are limited to the one center the guest last finished a visit at.
export const latestFinishedVisit = (visits:readonly GuestVisit[]) => latestGuestVisit(visits.filter(v=>finishedVisit(v.status)));
// This timestamp only controls local link cleanup. The server still verifies the signature.
function linkExpiry(access:string,fallback:number) {
  try {const exp=JSON.parse(atob(access.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))).exp;return typeof exp==='number'&&Number.isFinite(exp)?Math.min(exp,fallback):fallback;}catch{return fallback;}
}
function persist(list:GuestVisit[],storage:Store) {const value=JSON.stringify({version:1,visits:list});if(storage.getItem(VISITS_KEY)!==value)storage.setItem(VISITS_KEY,value);}
export function guestVisits(storage:Store=deviceStore(),now=Date.now()):GuestVisit[] {
  try {
    let raw;try{raw=JSON.parse(storage.getItem(VISITS_KEY)||'null');}catch{raw=null;}
    const list:GuestVisit[]=[];
    if(raw?.version===1&&Array.isArray(raw.visits))for(const value of raw.visits){const parsed=visitSchema.safeParse(value);if(parsed.success&&parsed.data.visitAt<=now&&now-parsed.data.visitAt<90*DAY){const v=parsed.data;if(v.link&&v.link.expiresAt<=now)delete v.link;if(!list.some(r=>visitKey(r)===visitKey(v)))list.push(v);}}
    for(const old of rememberedTickets(storage,now))if(!list.some(v=>visitKey(v)===visitKey(old))){list.push({kind:old.kind,id:old.id,number:old.number,visitAt:old.savedAt,updatedAt:old.savedAt,status:'unknown',observedOnly:true,link:{access:old.access,expiresAt:linkExpiry(old.access,old.savedAt+7*DAY)}});}
    for(const v of list)if(v.link&&v.link.expiresAt<=now)delete v.link;
    const sorted=list.sort((a,b)=>Number(closedVisit(a.status))-Number(closedVisit(b.status))||b.visitAt-a.visitAt).slice(0,100);
    try{persist(sorted,storage);storage.removeItem(OLD_KEY);}catch{}return sorted;
  }catch{return [];}
}
export function saveGuestVisit(workspace:Workspace,kind:TicketKind,id:string,access:string,storage:Store=deviceStore(),now=Date.now()):GuestVisit|undefined {
  const entry=kind==='ticket'?workspace.tickets.find(v=>v.id===id):workspace.guests.find(v=>v.id===id);
  if(!entry)return;
  let list:GuestVisit[]=[];try{list=guestVisits(storage,now);}catch{}
  const previous=list.find(v=>v.kind===kind&&v.id===id);
  const completedAt=finishedVisit(entry.status)?('collectedAt' in entry?entry.collectedAt:undefined)??('completedAt' in entry?entry.completedAt:undefined)??previous?.completedAt??now:undefined;
  const b=workspace.business;
  // Display/navigation hint only. Review APIs independently verify the signature
  // or account booking; local storage is never proof of a visit or identity.
  let workspaceId=previous?.workspaceId;
  try{const claims=JSON.parse(atob(access.split('.')[0].replace(/-/g,'+').replace(/_/g,'/')));if(z.string().uuid().safeParse(claims.workspace).success)workspaceId=claims.workspace;}catch{}
  const parsed=visitSchema.safeParse({workspaceId,kind,id,number:`${kind==='ticket'?'A':'W'}-${String(entry.number).padStart(3,'0')}`,visitAt:entry.createdAt,updatedAt:now,completedAt,status:entry.status,business:{name:b.name,nameAr:b.nameAr,branch:b.branch,pickup:b.pickup},carModel:entry.carModel,plate:entry.plate,services:entry.services,payment:b.payment,link:access?{access,expiresAt:linkExpiry(access,previous?.link?.expiresAt??now+7*DAY)}:undefined});
  if(!parsed.success)return;
  const visit=parsed.data;if(visit.link&&visit.link.expiresAt<=now)delete visit.link;
  try{persist([visit,...list.filter(v=>visitKey(v)!==visitKey(visit))].filter(v=>now-v.visitAt<90*DAY).sort((a,b)=>b.visitAt-a.visitAt).slice(0,100),storage);}catch{/* The live ticket remains usable without storage. */}
  return visit;
}
export function removeGuestVisit(key?:string,storage:Store=deviceStore()) {
  try{const list=guestVisits(storage);persist(key?list.filter(v=>visitKey(v)!==key):[],storage);storage.removeItem(OLD_KEY);}catch{}
}
