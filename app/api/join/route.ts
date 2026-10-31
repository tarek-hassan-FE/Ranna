import {publicPlanWorkspace,readPlanAccess} from "../../../lib/business-plan";
import {query,accessQuery} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import {customerAccount} from "../../../lib/customer";
import { z } from "../../../lib/validation.ts";
import { body, failure, HttpError, json, ticketSecret, readWorkspace } from "../../../lib/server";
import { publicBusiness, signTicket, verifyJoin } from "../../../lib/access";
import { joinSchema, isVehicleBusiness } from "../../../lib/vehicle";
import { mutate } from "../../../lib/mutations";
import { settleQueue } from "../../../lib/queue-server";
export const dynamic = "force-dynamic";
async function joinContext(request:Request) {
  const {access:token}=query(request,accessQuery);
  const claims=verifyJoin(token,ticketSecret());
  if(!claims)throw new HttpError(404,"Check-in link unavailable. Ask reception. رابط التسجيل غير متاح؛ اسأل الاستقبال.");
  await rateLimit(request,request.method==="GET"?"join-read":"join-write",claims.workspace,request.method==="GET"?1200:120);
  const s=await readWorkspace(claims.workspace);
  if(claims.version!==(s.workspace.business.joinVersion ?? 0)||!s.workspace.business.joinEnabled||!s.workspace.business.waitlist||!s.workspace.business.configured||!isVehicleBusiness(s.workspace))throw new HttpError(404,"Online check-in is closed. Please ask reception. التسجيل مغلق؛ اسأل الاستقبال.");
  const usage=await readPlanAccess(claims.workspace);
  if(request.method==="GET"&&usage.used>=usage.limit)throw new HttpError(403,"This centre cannot accept new check-ins right now. Please ask reception. التسجيلات الجديدة متوقفة حاليًا؛ اسأل الاستقبال.");
  return claims;
}
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {const claims=await joinContext(request);monitoringWorkspace=claims.workspace;const s=await settleQueue(claims.workspace);return json({business:publicBusiness(await publicPlanWorkspace(claims.workspace,s.workspace))});}catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/join"});}
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {requestId,details}=z.strictObject({requestId:z.string().uuid(),details:joinSchema}).parse(await body(request));
    const claims=await joinContext(request);monitoringWorkspace=claims.workspace;
    const s=await mutate(claims.workspace,{action:"guest.join",id:requestId,...details},requestId,"join:"+claims.workspace+":"+claims.version,(await customerAccount())?.user.id);
    const guest=s.workspace.guests.find(g=>g.id===requestId);
    if(!guest)throw new HttpError(409,"Check-in unavailable. Please ask reception.");
    const access=signTicket({workspace:claims.workspace,id:guest.id,kind:"guest",exp:guest.createdAt+7*86400000},ticketSecret());
    return json({url:"/?view=guest&id="+encodeURIComponent(guest.id)+"&access="+encodeURIComponent(access)});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/join"});}
}
