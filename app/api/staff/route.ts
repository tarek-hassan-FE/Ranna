import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import { z } from "../../../lib/validation.ts";
import { body,context,failure,json,HttpError } from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;
  try{query(request,emptyQuery);const ctx=await context();monitoringWorkspace=ctx.workspaceId;if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    const {data,error}=await ctx.db.from("ranna_members").select("id,email,role,role_ids,revoked_at,user_id").eq("workspace_id",ctx.workspaceId).order("created_at");
    // Expose only whether the person has signed in, never their Auth identifier.
    if(error)throw error;return json({members:(data??[]).map(({user_id,...m})=>({...m,signedIn:Boolean(user_id)}))});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
export async function POST(request:Request){let monitoringWorkspace:string|undefined;
  try{
    const input=z.discriminatedUnion("action",[
      z.strictObject({action:z.literal("add"),email:z.string().email().max(254),roles:z.array(z.string().uuid()).min(1).max(20)}),
      z.strictObject({action:z.literal("revoke"),id:z.string().uuid()})
    ]).parse(await body(request));
    const ctx=await context();monitoringWorkspace=ctx.workspaceId;await rateLimit(request,"staff-write",ctx.user.id,120);if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    let memberId:string|undefined;
    if(input.action==="revoke"){
      const {error}=await ctx.db.from("ranna_members").update({revoked_at:new Date().toISOString()}).eq("workspace_id",ctx.workspaceId).eq("id",input.id).neq("role","owner");
      if(error)throw error;
    }else{
      const roles=[...new Set(input.roles)];
      const {data:available,error:rolesError}=await ctx.db.from("ranna_roles").select("id").eq("workspace_id",ctx.workspaceId).in("id",roles);
      if(rolesError)throw rolesError;if(available?.length!==roles.length)throw new HttpError(400,"Choose valid roles for this business.");
      const email=input.email.toLowerCase();
      const {data:existing,error:lookupError}=await ctx.db.from("ranna_members").select("id,workspace_id,role").eq("email",email).maybeSingle();
      if(lookupError)throw lookupError;
      if(existing&&(existing.workspace_id!==ctx.workspaceId||existing.role==="owner"))throw new HttpError(409,"This email cannot be assigned here.");
      const {data:saved,error}=existing?await ctx.db.from("ranna_members").update({role_ids:roles,revoked_at:null}).eq("id",existing.id).select("id").single():
        await ctx.db.from("ranna_members").insert({workspace_id:ctx.workspaceId,email,role:"cashier",role_ids:roles}).select("id").single();
      memberId=saved?.id;
      if(error){if(error.message.includes("Plan staff limit"))throw new HttpError(403,"Team limit reached. Upgrade your package. وصلت لحد حسابات الفريق، رقّي الباقة.");throw error;}
    }return json({ok:true,memberId});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
