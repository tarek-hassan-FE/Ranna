import { z } from "zod";
import { context, body, failure, json, readWorkspace, ticketLinks, HttpError } from "../../../lib/server";
import { commandSchema } from "../../../lib/model";
import { canCommand, staffWorkspace } from "../../../lib/access";
import { mutate } from "../../../lib/mutations";
import { drainJobs } from "../../../lib/delivery";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET() {
  try {
    const ctx=await context(); const result=await readWorkspace(ctx.workspaceId);
    return json({...result,workspace:staffWorkspace(result.workspace,ctx.role),role:ctx.role,tokens:ctx.role==="display"?{}:ticketLinks(ctx.workspaceId,result.workspace)});
  } catch(e) { return failure(e); }
}
export async function POST(request:Request) {
  try {
    const input=z.object({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request));
    const ctx=await context();
    if(!canCommand(ctx.role,input.command)) throw new HttpError(403,"You do not have permission for this action. غير مسموح بهذا الإجراء.");
    const result=await mutate(ctx.workspaceId,input.command,input.requestId,ctx.user.id);
    let alertWarning=false;
    try { alertWarning=(await drainJobs(ctx.workspaceId))>0; } catch { alertWarning=true; }
    return json({...result,workspace:staffWorkspace(result.workspace,ctx.role),role:ctx.role,tokens:ticketLinks(ctx.workspaceId,result.workspace),alertWarning});
  } catch(e) {return failure(e);}
}
