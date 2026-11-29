import { policyAcceptance } from "../../../lib/place-policy";
import { serviceRequestSchema } from "../../../lib/service-packages";
import {publicPlanWorkspace} from "../../../lib/business-plan";
import {query,accessQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import {customerAccount} from "../../../lib/customer";
import { z } from "../../../lib/validation.ts";
import { body, failure, HttpError, json, ticketSecret, readWorkspace } from "../../../lib/server";
import { cookies } from "next/headers";
import { publicBusiness, signTicket, verifyJoin, signJoinDevice, verifyJoinDevice } from "../../../lib/access";
import { entranceVehicleDetailsSchema } from "../../../lib/guest-vehicle";
import { isVehicleBusiness, activeGuest, keyHandoverRequired } from "../../../lib/vehicle";
import type { Workspace } from "../../../lib/model";
import { mutate } from "../../../lib/mutations";
import { settleQueue } from "../../../lib/queue-server";
export const dynamic = "force-dynamic";
async function joinContext(request:Request) {
  const {access:token}=query(request,accessQuery);
  const claims=verifyJoin(token,ticketSecret());
  if(!claims)throw new HttpError(404,"Check-in link unavailable. Ask reception. رابط التسجيل مش متاح؛ اسأل الاستقبال.");
  await rateLimit(request,request.method==="GET"?"join-read":"join-write",claims.workspace,request.method==="GET"?1200:30);
  const s=await readWorkspace(claims.workspace);
  if(claims.version!==(s.workspace.business.joinVersion ?? 0)||!s.workspace.business.joinEnabled||!s.workspace.business.configured||!isVehicleBusiness(s.workspace))throw new HttpError(404,"Online check-in is closed. Please ask reception. التسجيل مغلق؛ اسأل الاستقبال.");
  return {claims,workspace:s.workspace};
}
const deviceCookie="ranna-join-visit";
const visitUrl=(workspace:string,guest:{id:string;createdAt:number})=>"/?view=guest&id="+encodeURIComponent(guest.id)+"&access="+encodeURIComponent(signTicket({workspace,id:guest.id,kind:"guest",exp:guest.createdAt+7*86400000},ticketSecret()));
// The visit this browser already has open at this business, if it is still active.
async function deviceVisit(workspaceId:string,s:Workspace){
  const marker=verifyJoinDevice((await cookies()).get(deviceCookie)?.value,ticketSecret());
  const guest=marker?.workspace===workspaceId?s.guests.find(g=>g.id===marker.id&&activeGuest(g.status)):undefined;
  return guest?visitUrl(workspaceId,guest):undefined;
}
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {claims}=await joinContext(request);monitoringWorkspace=claims.workspace;
    const s=await settleQueue(claims.workspace);
    const activeVisit=await deviceVisit(claims.workspace,s.workspace);
    return json({business:publicBusiness(await publicPlanWorkspace(claims.workspace,s.workspace)),activeVisit});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/join"});}
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {requestId,details,keysHandedOver,services,acceptance}=z.strictObject({requestId:z.string().uuid(),details:entranceVehicleDetailsSchema,keysHandedOver:z.boolean(),acceptance:policyAcceptance.optional(),services:serviceRequestSchema.optional()}).parse(await body(request));
    const {claims,workspace}=await joinContext(request);monitoringWorkspace=claims.workspace;
    // One active visit per browser: send it back to its current visit instead of adding another.
    const existing=await deviceVisit(claims.workspace,workspace);
    if(existing)return json({url:existing,existing:true});
    const s=await mutate(claims.workspace,{action:"guest.join",id:requestId,...details,phone:details.phone || undefined,keysHandedOver,services,acceptance},requestId,"join:"+claims.workspace+":"+claims.version,(await customerAccount())?.user.id);
    const guest=s.workspace.guests.find(g=>g.id===requestId);
    if(!guest)throw new HttpError(409,"Check-in unavailable. Please ask reception.");
    const site=process.env.NEXT_PUBLIC_SITE_URL;
    (await cookies()).set(deviceCookie,signJoinDevice({workspace:claims.workspace,id:guest.id,exp:Date.now()+86400000},ticketSecret()),{httpOnly:true,secure:!site||new URL(site).protocol==="https:",sameSite:"lax",path:"/api/join",maxAge:86400});
    return json({url:visitUrl(claims.workspace,guest)});
  } catch (error) {
    if (error instanceof HttpError && error.status === 409 && error.message === keyHandoverRequired)
      return json({ error: error.message, code: "keys_required" }, 409);
    return failure(error, { workspaceId: monitoringWorkspace, route: "/api/join" });
  }
}
