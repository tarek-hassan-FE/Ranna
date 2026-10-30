import {z} from "../../../lib/validation.ts";
import {query,pageParameter} from "../../../lib/http-security";
import {digits} from "../../../lib/vehicle";
import {context,json,failure,HttpError} from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;try{const ctx=await context();monitoringWorkspace=ctx.workspaceId;if(!["owner","cashier","operator"].includes(ctx.role))throw new HttpError(403,"صلاحية الاستقبال مطلوبة.");const params=query(request,z.strictObject({page:pageParameter,phone:z.string().max(40).default("")}));const page=params.page;const search=digits(params.phone).replace(/[^+0-9]/g,"").slice(0,16);let lookup=ctx.db.from("ranna_guest_profiles").select("phone,name,car_model,plate,visits,last_seen",{count:"exact"}).eq("workspace_id",ctx.workspaceId).order("last_seen",{ascending:false});if(search)lookup=lookup.ilike("phone","%"+search+"%");const {data,count,error}=await lookup.range((page-1)*8,page*8-1);if(error)throw error;return json({guests:data,total:Math.max(1,Math.ceil((count||0)/8)),page});}catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/guests"});}}
