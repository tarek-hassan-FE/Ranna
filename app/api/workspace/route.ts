import {readPlanAccess} from "../../../lib/business-plan";
import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import { z } from "../../../lib/validation.ts";
import { context, body, failure, json, ticketLinks, HttpError } from "../../../lib/server";
import { commandSchema } from "../../../lib/model";
import { canCommand, staffWorkspace } from "../../../lib/access";
import { rosterForPlan } from "../../../lib/entitlements";
import { mutate } from "../../../lib/mutations";
import { settleQueue } from "../../../lib/queue-server";
import { signJoin } from "../../../lib/access";
import { ticketSecret } from "../../../lib/server";
import { drainJobs } from "../../../lib/delivery";
export const dynamic="force-dynamic";
const selfOf=(workspace:import("../../../lib/model").Workspace,memberId:string)=>({memberId,employeeId:workspace.employees?.find(e=>e.memberId===memberId&&!e.archivedAt)?.id});
export const maxDuration=60;
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {query(request,emptyQuery);
    const ctx=await context();monitoringWorkspace=ctx.workspaceId; const result=await settleQueue(ctx.workspaceId);
    const planAccess=await readPlanAccess(ctx.workspaceId);
    return json({...result,workspace:rosterForPlan(staffWorkspace(result.workspace,ctx.role),planAccess.premium),role:ctx.role,permissions:ctx.permissions,self:selfOf(result.workspace,ctx.memberId),planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ctx.role==="display"?{}:ticketLinks(ctx.workspaceId,result.workspace)});
  } catch(e) { return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"}); }
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const input=z.strictObject({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request, 24576));
    const ctx=await context();monitoringWorkspace=ctx.workspaceId;await rateLimit(request,"staff-write",ctx.user.id,120);
    const {readWorkspace}=await import("../../../lib/server");
    // A linked worker may set their own availability even without service permissions.
    const command=input.command;const self=command.action==="employee.status"&&(await readWorkspace(ctx.workspaceId)).workspace.employees?.some(e=>e.id===command.id&&!e.archivedAt&&e.memberId===ctx.memberId);
    if(!self&&!canCommand(ctx.role,input.command,ctx.permissions)) throw new HttpError(403,"You do not have permission for this action. الصلاحية دي مش معاك.");
    if(input.command.action==="employee.link"&&input.command.memberId){const {data,error}=await ctx.db.from("ranna_members").select("id").eq("id",input.command.memberId).eq("workspace_id",ctx.workspaceId).is("revoked_at",null).maybeSingle();if(error)throw error;if(!data)throw new HttpError(409,"Choose an active team login from this business. اختار حساب فريق شغال في النشاط ده.");}
    if(input.command.action==="member.create") {const snapshot=await readWorkspace(ctx.workspaceId);if(["car_wash","car_detailing"].includes(snapshot.workspace.business.type||""))throw new HttpError(403,"العميل لازم يعمل حساب ويشترك بنفسه في برنامج الولاء.");}
    const result=await mutate(ctx.workspaceId,input.command,input.requestId,ctx.user.id);
    let alertWarning=false;
    try { alertWarning=(await drainJobs(ctx.workspaceId))>0; } catch { alertWarning=true; }
    const planAccess=await readPlanAccess(ctx.workspaceId);
    return json({...result,workspace:rosterForPlan(staffWorkspace(result.workspace,ctx.role),planAccess.premium),role:ctx.role,permissions:ctx.permissions,self:selfOf(result.workspace,ctx.memberId),planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ticketLinks(ctx.workspaceId,result.workspace),alertWarning});
  } catch(e) {return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"});}
}
