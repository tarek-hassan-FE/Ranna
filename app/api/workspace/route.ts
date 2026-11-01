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
export const maxDuration=60;
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {query(request,emptyQuery);
    const ctx=await context();monitoringWorkspace=ctx.workspaceId; const result=await settleQueue(ctx.workspaceId);
    const planAccess=await readPlanAccess(ctx.workspaceId);
    return json({...result,workspace:rosterForPlan(staffWorkspace(result.workspace,ctx.role),planAccess.premium),role:ctx.role,permissions:ctx.permissions,planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ctx.role==="display"?{}:ticketLinks(ctx.workspaceId,result.workspace)});
  } catch(e) { return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"}); }
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const input=z.strictObject({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request, 24576));
    const ctx=await context();monitoringWorkspace=ctx.workspaceId;await rateLimit(request,"staff-write",ctx.user.id,120);
    if(!canCommand(ctx.role,input.command,ctx.permissions)) throw new HttpError(403,"You do not have permission for this action. الصلاحية دي مش معاك.");
    if(input.command.action==="member.create") {const {readWorkspace}=await import("../../../lib/server");const snapshot=await readWorkspace(ctx.workspaceId);if(["car_wash","car_detailing"].includes(snapshot.workspace.business.type||""))throw new HttpError(403,"العميل لازم يعمل حساب ويشترك بنفسه في برنامج الولاء.");}
    const result=await mutate(ctx.workspaceId,input.command,input.requestId,ctx.user.id);
    let alertWarning=false;
    try { alertWarning=(await drainJobs(ctx.workspaceId))>0; } catch { alertWarning=true; }
    const planAccess=await readPlanAccess(ctx.workspaceId);
    return json({...result,workspace:rosterForPlan(staffWorkspace(result.workspace,ctx.role),planAccess.premium),role:ctx.role,permissions:ctx.permissions,planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ticketLinks(ctx.workspaceId,result.workspace),alertWarning});
  } catch(e) {return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"});}
}
