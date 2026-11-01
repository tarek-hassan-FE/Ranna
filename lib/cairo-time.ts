// Date-only owner settings use Cairo calendar boundaries, including DST changes.
const cairo = new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"});
export function cairoDate(timestamp:number) {
  const parts=Object.fromEntries(cairo.formatToParts(timestamp).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function cairoBoundary(date:string,end=false) {
  const utc=Date.parse(date+"T00:00:00Z");
  if(!Number.isFinite(utc))throw new Error("Invalid date");
  const target=end?new Date(utc+86400000).toISOString().slice(0,10):date;
  let low=utc-18*3600000,high=utc+(end?42:18)*3600000;
  while(low<high){const middle=Math.floor((low+high)/2);if(cairoDate(middle)<target)low=middle+1;else high=middle;}
  return end?low-1:low;
}
const clock = new Intl.DateTimeFormat("en-GB", {timeZone:"Africa/Cairo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function cairoMinutes(timestamp:number) {
  const parts=Object.fromEntries(clock.formatToParts(timestamp).map(p=>[p.type,p.value]));
  return Number(parts.hour)*60+Number(parts.minute);
}
const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3,5));
// The shift whose reference hours cover now (overnight aware), started most recently, when it isn't the active one.
// Only a suggestion: the manager confirms the handover.
export function dueShift<S extends {id:string;start:string;end:string;archivedAt?:number}>(shifts:readonly S[],activeId:string|null|undefined,now:number) {
  const current=cairoMinutes(now);
  const running=shifts.filter(s=>!s.archivedAt).map(s=>{const start=minutes(s.start),end=minutes(s.end);const elapsed=(current-start+1440)%1440;return {shift:s,elapsed,open:elapsed<((end-start+1440)%1440)};}).filter(x=>x.open).sort((a,b)=>a.elapsed-b.elapsed)[0];
  return running && running.shift.id!==activeId ? running.shift : undefined;
}
