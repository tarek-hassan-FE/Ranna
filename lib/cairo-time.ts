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
