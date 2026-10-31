import {publicPlanWorkspace} from "../../../lib/business-plan";
import {customerAccount} from "../../../lib/customer";
import { z } from "../../../lib/validation.ts";
import { body,failure,json,publicContext,readCustomerSnapshot,HttpError } from "../../../lib/server";
import { customerWorkspace,canCustomerCommand } from "../../../lib/access";
import { mutate } from "../../../lib/mutations";
import { commandSchema } from "../../../lib/model";
import { settleQueue } from "../../../lib/queue-server";
export const dynamic="force-dynamic";
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {const {claims}=await publicContext(request);monitoringWorkspace=claims.workspace;await settleQueue(claims.workspace);const s=await readCustomerSnapshot(claims); return json({...s,workspace:customerWorkspace(await publicPlanWorkspace(claims.workspace,s.workspace),claims)});}
  catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/ticket"});}
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {claims}=await publicContext(request);monitoringWorkspace=claims.workspace;
    const {command,requestId}=z.strictObject({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request));
    if(!canCustomerCommand(claims,command))throw new HttpError(403,"This ticket cannot perform that action.");
    const s=await mutate(claims.workspace,command,requestId,"ticket:"+claims.id,command.action==="ticket.details"?(await customerAccount())?.user.id:undefined);
    return json({...s,workspace:customerWorkspace(await publicPlanWorkspace(claims.workspace,s.workspace),claims)});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/ticket"});}
}
