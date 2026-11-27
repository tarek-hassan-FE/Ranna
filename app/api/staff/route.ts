import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import { z } from "../../../lib/validation.ts";
import { body,context,failure,json,HttpError } from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;
  try{query(request,emptyQuery);const ctx=await context(request);monitoringWorkspace=ctx.businessId;if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    const {data,error}=await ctx.db.from("ranna_members").select("id,email,role,role_ids,branch_ids,revoked_at,user_id").eq("workspace_id",ctx.businessId).order("created_at");
    // Expose only whether the person has signed in, never their Auth identifier.
    if(error)throw error;return json({members:(data??[]).map(({user_id,branch_ids,...m})=>({...m,branchIds:branch_ids??[ctx.businessId],signedIn:Boolean(user_id)}))});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
export async function POST(request:Request){let monitoringWorkspace:string|undefined;
  try{
    const input=z.discriminatedUnion("action",[
      z.strictObject({action:z.literal("add"),email:z.string().email().max(254),roles:z.array(z.string().uuid()).min(1).max(20),branches:z.array(z.string().uuid()).min(1).max(100).optional()}),
      z.strictObject({action:z.literal("revoke"),id:z.string().uuid()})
    ]).parse(await body(request));
    const ctx=await context(request);monitoringWorkspace=ctx.businessId;await rateLimit(request,"staff-write",ctx.user.id,120);if(ctx.role!=="owner")throw new HttpError(403,"Owner access required.");
    let memberId:string|undefined;
    if(input.action==="revoke"){
      const {error}=await ctx.db.rpc("ranna_update_branch_membership",{
        bid:ctx.businessId,mid:input.id,actor:ctx.user.id,member_email:null,
      });
      if(error){
        if(error.message.includes("Owner access required"))throw new HttpError(403,"Owner access required.");
        throw error;
      }
    }else{
      const roles=[...new Set(input.roles)];
      const {data:available,error:rolesError}=await ctx.db.from("ranna_roles").select("id").eq("workspace_id",ctx.businessId).in("id",roles);
      if(rolesError)throw rolesError;if(available?.length!==roles.length)throw new HttpError(400,"Choose valid roles for this business.");
      const {data:saved,error}=await ctx.db.rpc("ranna_save_branch_staff",{
        bid:ctx.businessId,actor:ctx.user.id,staff_email:input.email.toLowerCase(),roles,branches:input.branches??null,
      });
      if(error){
        if(error.message.includes("Plan staff limit"))throw new HttpError(403,"Team limit reached. Upgrade your package. وصلت لحد حسابات الفريق، رقّي الباقة.");
        if(error.message.includes("Choose valid branches"))throw new HttpError(400,"Choose branches from this business. اختار فروع من نفس النشاط.");
        if(error.code==="23505"||error.message.includes("Email cannot be assigned"))throw new HttpError(409,"This email cannot be assigned here. الإيميل ده مش متاح هنا.");
        if(/Owner access|Business access/.test(error.message))throw new HttpError(403,"Owner access required.");
        throw error;
      }
      memberId=saved;
    }return json({ok:true,memberId});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/staff"});}
}
