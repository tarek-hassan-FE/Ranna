import {publicPlanWorkspace} from "../../../lib/business-plan";
import {customerAccount} from "../../../lib/customer";
import { z } from "../../../lib/validation.ts";
import { admin } from "../../../lib/supabase";
import { publicPhotoUrl } from "../../../lib/center-photos";
import { body,failure,json,publicContext,readCustomerSnapshot,HttpError } from "../../../lib/server";
import type { Claims } from "../../../lib/access";
import type { Workspace } from "../../../lib/model";
import { customerWorkspace,canCustomerCommand } from "../../../lib/access";
import { mutate } from "../../../lib/mutations";
import { guestVehicleDetailsSchema } from "../../../lib/guest-vehicle";
import { commandSchema } from "../../../lib/model";
import { settleQueue } from "../../../lib/queue-server";
export const dynamic="force-dynamic";
async function project(snapshot:{ workspace:Workspace; version:number },claims:Claims) {
  const source=snapshot.workspace;
  const entry=(claims.kind==="guest"?source.guests:source.tickets).find(item=>item.id===claims.id);
  let washPass;
  if(entry?.washPassId){
    const result=await admin().rpc("ranna_visit_wash_pass",{wid:claims.workspace,kind:claims.kind,visit:claims.id});
    if(result.error)throw result.error;
    washPass=result.data??undefined;
  }
  // The business logo is optional decoration: a failed lookup must never block live tracking,
  // so it falls back to the name-only header.
  const logo=await admin().rpc("ranna_center_logo_ref",{wid:claims.workspace});
  const logoUrl=!logo.error&&typeof logo.data==="string"?publicPhotoUrl(logo.data):undefined;
  return {version:snapshot.version,workspace:{...customerWorkspace(await publicPlanWorkspace(claims.workspace,source),claims),logoUrl},washPass};
}
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {const {claims}=await publicContext(request);monitoringWorkspace=claims.workspace;await settleQueue(claims.workspace);const s=await readCustomerSnapshot(claims); return json(await project(s,claims));}
  catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/ticket"});}
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {claims}=await publicContext(request);monitoringWorkspace=claims.workspace;
    const {command,requestId}=z.strictObject({command:commandSchema,requestId:z.string().uuid()}).parse(await body(request));
    if(!canCustomerCommand(claims,command))throw new HttpError(403,"This ticket cannot perform that action.");
    if(command.action==="ticket.details")guestVehicleDetailsSchema.parse(command.details);
    const s=await mutate(claims.workspace,command,requestId,"ticket:"+claims.id,command.action==="ticket.details"?(await customerAccount())?.user.id:undefined);
    return json(await project(s,claims));
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/ticket"});}
}
