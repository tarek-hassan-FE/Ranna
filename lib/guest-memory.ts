import { normalizePhone } from "./vehicle.ts";
export type GuestDetails={name?:string;phone:string;carModel:string;plate:string};
const key="ranna-guest-memory-v1";
type Saved={last:string;profiles:Record<string,GuestDetails & {savedAt:number}>};
function stored():Saved {try{return JSON.parse(localStorage.getItem(key)||'null')||{last:"",profiles:{}};}catch{return {last:"",profiles:{}};}}
export function recalledGuest(phone?:string):GuestDetails|undefined {const data=stored();const p=data.profiles[phone?normalizePhone(phone):data.last];return p&&Date.now()-p.savedAt<90*86400000?p:undefined;}
export function rememberGuest(details:GuestDetails){try{const data=stored();const phone=normalizePhone(details.phone);data.last=phone;data.profiles[phone]={...details,phone,savedAt:Date.now()};data.profiles=Object.fromEntries(Object.entries(data.profiles).sort((a,b)=>b[1].savedAt-a[1].savedAt).slice(0,5));localStorage.setItem(key,JSON.stringify(data));}catch{}}
export function forgetGuests(){try{localStorage.removeItem(key);}catch{}}
