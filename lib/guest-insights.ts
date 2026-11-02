// Visit-frequency groups and lapsed-guest thresholds for the owner overview.
// Counts come from ranna_guest_profiles: one row per phone, total check-ins and the latest check-in time.
export const frequencyBuckets=[
  {id:"once",min:1,max:1,en:"1 visit",ar:"زيارة واحدة"},
  {id:"few",min:2,max:3,en:"2–3 visits",ar:"2–3 زيارات"},
  {id:"regular",min:4,max:9,en:"4–9 visits",ar:"4–9 زيارات"},
  {id:"loyal",min:10,max:null,en:"10+ visits",ar:"10 زيارات أو أكتر"},
] as const;
export type FrequencyBucket=(typeof frequencyBuckets)[number]["id"];
export const lapseOptions=[30,60,90] as const;
export type LapseDays=(typeof lapseOptions)[number];
// A guest counts as lapsed only after returning at least once: one-time visitors are reported separately.
export const lapsedMinVisits=2;
export const activeWindowDays=30;
export const insightsPageSize=8;
const day=86400000;
export const cutoff=(days:number,now=Date.now())=>new Date(now-days*day).toISOString();
export const daysSince=(iso:string,now=Date.now())=>Math.max(0,Math.floor((now-Date.parse(iso))/day));
export const share=(part:number,total:number)=>total>0?Math.round(part/total*100):0;
export type LapsedGuest={phone:string;name:string;car_model:string;plate:string;visits:number;last_seen:string};
export type GuestInsights={
  total:number;active:number;
  frequency:Record<FrequencyBucket,number>;
  days:LapseDays;lapsed:number;neverReturned:number;
  guests:LapsedGuest[];page:number;pages:number;
};
