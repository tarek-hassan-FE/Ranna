import {z} from "../../../lib/validation.ts";
import {query,pageParameter} from "../../../lib/http-security";
import {digits} from "../../../lib/vehicle";
import {plateKey} from "../../../lib/plate";
import {cairoBoundary} from "../../../lib/cairo-time";
import {context,json,failure,HttpError} from "../../../lib/server";
export const dynamic="force-dynamic";
const date=z.union([z.literal(""),z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;})]).default("");
const literal=(value:string)=>value.replace(/[\\%_]/g,"\\$&");
export async function GET(request:Request){let monitoringWorkspace:string|undefined;try{
  const ctx=await context(request);monitoringWorkspace=ctx.workspaceId;if(ctx.role!=="owner")throw new HttpError(403,"Owner access required. السجل متاح لصاحب النشاط بس.");
  const p=query(request,z.strictObject({page:pageParameter,phone:z.string().max(60).default(""),name:z.string().max(60).default(""),plate:z.string().max(60).default(""),car:z.string().max(60).default(""),visits:z.enum(["all","first","repeat"]).default("all"),from:date,to:date}));
  if(p.from&&p.to&&p.from>p.to)throw new HttpError(400,"Check the date range. راجع فترة البحث.");
  let lookup=ctx.db.from("ranna_guest_profiles").select("phone,name,car_model,plate,visits,last_seen",{count:"exact"}).eq("workspace_id",ctx.workspaceId).order("last_seen",{ascending:false}).order("phone");
  const phone=digits(p.phone).replace(/[^+0-9]/g,"").slice(0,16);
  if(phone)lookup=lookup.ilike("phone","%"+literal(phone)+"%");
  for(const [column,value] of [["name",p.name],["plate_key",plateKey(p.plate)],["car_model",p.car]])if(value.trim())lookup=lookup.ilike(column,"%"+literal(value.trim())+"%");
  if(p.visits==="first")lookup=lookup.eq("visits",1);if(p.visits==="repeat")lookup=lookup.gt("visits",1);
  if(p.from)lookup=lookup.gte("last_seen",new Date(cairoBoundary(p.from)).toISOString());if(p.to)lookup=lookup.lte("last_seen",new Date(cairoBoundary(p.to,true)).toISOString());
  const {data,count,error}=await lookup.range((p.page-1)*8,p.page*8-1);if(error)throw error;return json({guests:data,count:count||0,total:Math.max(1,Math.ceil((count||0)/8)),page:p.page});
}catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/guests"});}}
