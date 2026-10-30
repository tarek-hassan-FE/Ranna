import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import { z } from "../../../lib/validation.ts";
import { body,context,failure,json,HttpError } from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;
  try{query(request,emptyQuery);const ctx=await context();monitoringWorkspace=ctx.workspaceId;if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    const {data,error}=await ctx.db.from("ranna_members").select("id,email,role,revoked_at").eq("workspace_id",ctx.workspaceId).order("created_at");
    if(error)throw error;return json({members:data});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
export async function POST(request:Request){let monitoringWorkspace:string|undefined;
  try{
    const input=z.discriminatedUnion("action",[
      z.strictObject({action:z.literal("add"),email:z.string().email().max(254),role:z.enum(["cashier","counter","operator","display"])}),
      z.strictObject({action:z.literal("revoke"),id:z.string().uuid()})
    ]).parse(await body(request));
    const ctx=await context();monitoringWorkspace=ctx.workspaceId;await rateLimit(request,"staff-write",ctx.user.id,120);if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    if(input.action==="revoke"){
      const {error}=await ctx.db.from("ranna_members").update({revoked_at:new Date().toISOString()}).eq("workspace_id",ctx.workspaceId).eq("id",input.id).neq("role","owner");
      if(error)throw error;
    }else{
      const email=input.email.toLowerCase();
      const {data:existing}=await ctx.db.from("ranna_members").select("id,workspace_id,role").eq("email",email).maybeSingle();
      if(existing&&(existing.workspace_id!==ctx.workspaceId||existing.role==="owner"))throw new HttpError(409,"This email cannot be assigned here.");
      const {error}=existing?await ctx.db.from("ranna_members").update({role:input.role,revoked_at:null}).eq("id",existing.id):
        await ctx.db.from("ranna_members").insert({workspace_id:ctx.workspaceId,email,role:input.role});
      if(error)throw error;
    }return json({ok:true});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
