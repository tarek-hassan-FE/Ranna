import {z} from "../../../lib/validation.ts";
import {query,pageParameter} from "../../../lib/http-security";
import {context,json,failure,HttpError} from "../../../lib/server";
import {frequencyBuckets,activeWindowDays,lapsedMinVisits,insightsPageSize,cutoff,type LapseDays,type GuestInsights,type LapsedGuest} from "../../../lib/guest-insights";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;try{
  const ctx=await context(request);monitoringWorkspace=ctx.workspaceId;if(ctx.role!=="owner")throw new HttpError(403,"Owner access required. بيانات العملاء متاحة لصاحب النشاط بس.");
  const p=query(request,z.strictObject({page:pageParameter,days:z.enum(["30","60","90"]).default("60")}));
  const days=Number(p.days) as LapseDays,now=Date.now(),since=cutoff(days,now);
  const guests=()=>ctx.db.from("ranna_guest_profiles").select("phone",{count:"exact",head:true}).eq("workspace_id",ctx.workspaceId);
  const counted=async(lookup:PromiseLike<{count:number|null;error:unknown}>)=>{const {count,error}=await lookup;if(error)throw error;return count||0;};
  const list=ctx.db.from("ranna_guest_profiles").select("phone,name,car_model,plate,visits,last_seen",{count:"exact"}).eq("workspace_id",ctx.workspaceId)
    .gte("visits",lapsedMinVisits).lt("last_seen",since).order("visits",{ascending:false}).order("last_seen",{ascending:false}).order("phone")
    .range((p.page-1)*insightsPageSize,p.page*insightsPageSize-1);
  const [total,active,neverReturned,bucketCounts,lapsed]=await Promise.all([
    counted(guests()),
    counted(guests().gte("last_seen",cutoff(activeWindowDays,now))),
    counted(guests().eq("visits",1).lt("last_seen",since)),
    Promise.all(frequencyBuckets.map(b=>{let lookup=guests().gte("visits",b.min);if(b.max!==null)lookup=lookup.lte("visits",b.max);return counted(lookup);})),
    list,
  ]);
  if(lapsed.error)throw lapsed.error;
  const body:GuestInsights={total,active,frequency:Object.fromEntries(frequencyBuckets.map((b,i)=>[b.id,bucketCounts[i]])) as GuestInsights["frequency"],
    days,lapsed:lapsed.count||0,neverReturned,guests:(lapsed.data||[]) as LapsedGuest[],page:p.page,pages:Math.max(1,Math.ceil((lapsed.count||0)/insightsPageSize))};
  return json(body);
}catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/guest-insights"});}}
