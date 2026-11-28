import {readPlanAccess} from "../../../lib/business-plan";
import {query,emptyQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import { z } from "../../../lib/validation.ts";
import { context, body, failure, json, ticketLinks, HttpError, listBranches } from "../../../lib/server";
import { commandSchema } from "../../../lib/model";
import { canCommand, staffWorkspace } from "../../../lib/access";
import { workspaceForPlan } from "../../../lib/entitlements";
import { mutate } from "../../../lib/mutations";
import { settleQueue } from "../../../lib/queue-server";
import { signJoin } from "../../../lib/access";
import { ticketSecret } from "../../../lib/server";
import { drainJobs } from "../../../lib/delivery";
import { isVehicleBusiness } from "../../../lib/vehicle";
export const dynamic="force-dynamic";
const selfOf=(workspace:import("../../../lib/model").Workspace,memberId:string)=>({memberId,employeeId:workspace.employees?.find(e=>e.memberId===memberId&&!e.archivedAt)?.id});
export const maxDuration=60;

async function visitCoverage(ctx: Awaited<ReturnType<typeof context>>, workspace: Parameters<typeof staffWorkspace>[0]) {
  const covered = workspace.tickets
    .filter(ticket => ticket.washPassId && (ticket.status === "preparing" || ticket.status === "ready"))
    .map(ticket => ticket.id);
  if (!covered.length) return {};
  const { data, error } = await ctx.db.from("ranna_wash_uses")
    .select("ticket_id,covered_piasters,state")
    .eq("workspace_id", ctx.workspaceId)
    .in("ticket_id", covered);
  // Keep successful writes usable if the read fails. The staff view treats missing
  // coverage as unknown and never presents the full price as payable.
  if (error) return {};
  return Object.fromEntries(data.map(row => [row.ticket_id, {
    coveredPrice: row.covered_piasters,
    state: row.state,
  }]));
}
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {query(request,emptyQuery);
    const ctx=await context(request);monitoringWorkspace=ctx.workspaceId; const result=await settleQueue(ctx.workspaceId);
    const staffView = staffWorkspace(result.workspace,ctx.role);
    const [planAccess,branches,coverage]=await Promise.all([readPlanAccess(ctx.workspaceId),listBranches(ctx),visitCoverage(ctx,staffView)]);
    return json({...result,coverage,branchId:ctx.workspaceId,primaryBranchId:ctx.businessId,branches,workspace:workspaceForPlan(staffView,planAccess.selected_plan),role:ctx.role,permissions:ctx.permissions,self:selfOf(staffView,ctx.memberId),planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ctx.role==="display"?{}:ticketLinks(ctx.workspaceId,staffView)});
  } catch(e) { return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"}); }
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const input=z.strictObject({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request, 24576));
    const ctx=await context(request);monitoringWorkspace=ctx.workspaceId;await rateLimit(request,"staff-write",ctx.user.id,120);
    const {readWorkspace}=await import("../../../lib/server");
    // A linked worker may set their own availability even without service permissions.
    const command=input.command;
    if ((command.action==="services.configure"&&ctx.workspaceId!==ctx.businessId)
      || (command.action==="services.availability"&&ctx.workspaceId===ctx.businessId))
      throw new HttpError(403,"Manage the shared menu at the primary branch. عدّل القائمة المشتركة في الفرع الرئيسي.");
    const self=ctx.role!=="handover"&&command.action==="employee.status"&&(await readWorkspace(ctx.workspaceId)).workspace.employees?.some(e=>e.id===command.id&&!e.archivedAt&&e.memberId===ctx.memberId);
    if (!self && !canCommand(ctx.role,command,ctx.permissions)) {
      const handover = canCommand(ctx.role,command,ctx.permissions,true) &&
        isVehicleBusiness((await readWorkspace(ctx.workspaceId)).workspace);
      if (!handover) throw new HttpError(403,"You do not have permission for this action. الصلاحية دي مش معاك.");
    }
    if(input.command.action==="employee.link"&&input.command.memberId){const {data,error}=await ctx.db.from("ranna_members").select("id,role,branch_ids").eq("id",input.command.memberId).eq("workspace_id",ctx.businessId).is("revoked_at",null).maybeSingle();if(error)throw error;if(!data||(data.role!=="owner"&&!(data.branch_ids??[ctx.businessId]).includes(ctx.workspaceId)))throw new HttpError(409,"Choose an active team login for this branch. اختار حساب فريق شغال في الفرع ده.");}
    if (command.action === "business.setup" && command.branch && !command.next && command.launch?.staffing === "team") {
      const { data: member, error } = await ctx.db.from("ranna_members").select("role,branch_ids")
        .eq("workspace_id", ctx.businessId).eq("email", command.launch.staffEmail ?? "").is("revoked_at", null).maybeSingle();
      if (error) throw error;
      if (!member || !["admin", "cashier", "operator"].includes(member.role) || !(member.branch_ids ?? [ctx.businessId]).includes(ctx.workspaceId))
        throw new HttpError(409, "Add reception access for this branch before finishing. ضيف صلاحية الاستقبال للفرع ده قبل ما تخلّص.");
    }
    const result=await mutate(ctx.workspaceId,input.command,input.requestId,ctx.user.id);
    let alertWarning=false;
    try { alertWarning=(await drainJobs(ctx.workspaceId))>0; } catch { alertWarning=true; }
    const staffView = staffWorkspace(result.workspace,ctx.role);
    const [planAccess,branches,coverage]=await Promise.all([readPlanAccess(ctx.workspaceId),listBranches(ctx),visitCoverage(ctx,staffView)]);
    return json({...result,coverage,branchId:ctx.workspaceId,primaryBranchId:ctx.businessId,branches,workspace:workspaceForPlan(staffView,planAccess.selected_plan),role:ctx.role,permissions:ctx.permissions,self:selfOf(staffView,ctx.memberId),planAccess,joinAccess:["owner","admin","cashier","operator"].includes(ctx.role) ? signJoin(ctx.workspaceId,result.workspace.business.joinVersion ?? 0,ticketSecret()) : undefined,tokens:ticketLinks(ctx.workspaceId,staffView),alertWarning});
  } catch(e) {return failure(e,{workspaceId:monitoringWorkspace,route:"/api/workspace"});}
}
