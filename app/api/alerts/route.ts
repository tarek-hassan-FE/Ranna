import { createHash } from "node:crypto";
import { z } from "../../../lib/validation.ts";
import { body,failure,json,publicContext,readWorkspace,HttpError } from "../../../lib/server";
import { pushConfigured,readyEvent,subscriptionSchema } from "../../../lib/push";
import { drainJobs } from "../../../lib/delivery";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const {claims}=await publicContext(request);monitoringWorkspace=claims.workspace;const {workspace}=await readWorkspace(claims.workspace);
    return json({enabled:pushConfigured(process.env),publicKey:pushConfigured(process.env)?process.env.VAPID_PUBLIC_KEY:null,event:readyEvent(workspace,claims.kind,claims.id)});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/alerts"});}
}
export async function POST(request:Request) {let monitoringWorkspace:string|undefined;
  try {
    const input=z.strictObject({kind:z.enum(["ticket","guest"]).optional(),id:z.string().uuid().optional(),subscription:subscriptionSchema,language:z.enum(["en","ar"]),remove:z.boolean().optional()}).parse(await body(request));
    const {db,claims,token}=await publicContext(request);monitoringWorkspace=claims.workspace;const {workspace}=await readWorkspace(claims.workspace);
    const id=createHash("sha256").update(JSON.stringify([claims.workspace,claims.kind,claims.id,input.subscription.endpoint])).digest("hex");
    if(input.remove){const {error}=await db.from("ranna_subscriptions").delete().eq("id",id);if(error)throw error;return json({enabled:false});}
    const entry=claims.kind==="ticket"?workspace.tickets.find(t=>t.id===claims.id):workspace.guests.find(g=>g.id===claims.id);
    if(!entry||!["preparing","ready","waiting","called","in_service"].includes(entry.status))throw new HttpError(404,"Ticket is no longer active.");
    if(!pushConfigured(process.env))throw new HttpError(503,"Background alerts unavailable. Keep your ticket open.");
    const {data,error}=await db.rpc("ranna_subscribe",{sid:id,wid:claims.workspace,k:claims.kind,tid:claims.id,sub:input.subscription,lang:input.language,access_token:token});
    if(error)throw error;
    if(!data)throw new HttpError(409,"This ticket has closed or already has five notification devices. Refresh your ticket.");
    // Enrolling after the ready transition still gets a current event.
    const latest=await readWorkspace(claims.workspace);const event=readyEvent(latest.workspace,claims.kind,claims.id);
    if(event){
      const {error}=await db.from("ranna_push_jobs").upsert({workspace_id:claims.workspace,kind:claims.kind,target_id:claims.id,ready_at:event.readyAt,completed_at:null,next_attempt_at:new Date().toISOString(),attempts:0},{onConflict:"workspace_id,kind,target_id,ready_at"});
      if(error)throw error;
      await drainJobs(claims.workspace);
    }
    return json({enabled:true});
  }catch(e){return failure(e,{workspaceId:monitoringWorkspace,route:"/api/alerts"});}
}
