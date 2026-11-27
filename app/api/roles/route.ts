import {rolePresets, vehicleHandoverPermission} from "../../../lib/role-presets";
import {z} from "../../../lib/validation";
import {body,context,failure,json,HttpError} from "../../../lib/server";
import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
export const dynamic="force-dynamic";
const schema=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("save"),id:z.string().uuid().optional(),name:z.string().trim().min(1).max(60),permissions:z.array(z.enum(["cashier","counter","admin","queue_manage","employee_assign",vehicleHandoverPermission])).min(1).max(6).refine(p=>p.some(x=>["cashier","counter","admin"].includes(x)) || p.every(x=>x===vehicleHandoverPermission),"Choose reception, service, management or vehicle handover access.")}),
 z.strictObject({action:z.literal("presets"),presets:z.array(z.enum(["reception","service","operator","manager"])).max(4)}),
 z.strictObject({action:z.literal("delete"),id:z.string().uuid()})
]);
export async function GET(request:Request){try{
 query(request,emptyQuery);const ctx=await context(request);if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
 const {data,error}=await ctx.db.from("ranna_roles").select("id,name,permissions").eq("workspace_id",ctx.businessId).order("name");if(error)throw error;
 return json({roles:data});
}catch(e){return failure(e,{route:"/api/roles"});}}
export async function POST(request:Request){try{
 const input=schema.parse(await body(request));const ctx=await context(request);if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");await rateLimit(request,"roles-write",ctx.user.id,120);
 if(input.action==="presets"){
  const rows=rolePresets.filter(p=>input.presets.includes(p.id)).map(p=>({workspace_id:ctx.businessId,name:p.name,permissions:[...p.permissions]}));
  if(rows.length){const {error}=await ctx.db.from("ranna_roles").upsert(rows,{onConflict:"workspace_id,name",ignoreDuplicates:true});if(error)throw error;}
  return json({ok:true});
 }
 const result=input.action==="delete"?await ctx.db.from("ranna_roles").delete().eq("workspace_id",ctx.businessId).eq("id",input.id).select("id"):
 input.id?await ctx.db.from("ranna_roles").update({name:input.name,permissions:[...new Set(input.permissions)]}).eq("workspace_id",ctx.businessId).eq("id",input.id).select("id"):
 await ctx.db.from("ranna_roles").insert({workspace_id:ctx.businessId,name:input.name,permissions:[...new Set(input.permissions)]}).select("id");
 if(result.error){if(result.error.code==="23505")throw new HttpError(409,"Role name already exists. اسم الدور موجود بالفعل.");if(result.error.message.includes("assigned"))throw new HttpError(409,"Reassign team members before deleting this role. غيّر أدوار الموظفين قبل حذف الدور.");throw result.error;}
 if(!result.data?.length)throw new HttpError(404,"Role not found.");return json({ok:true});
}catch(e){return failure(e,{route:"/api/roles"});}}
