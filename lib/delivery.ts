import "server-only";
import {workspaceEnabled} from "./workspace-access";
import {recordIncident} from "./monitoring";
import { admin } from "./supabase";
import { readWorkspace } from "./server";
import { code, waitCode } from "./model";
import { pushConfigured, statusEvent, deliverPush, pushMessage, type ClosedEntry } from "./push";
export async function drainJobs(workspaceId?:string) {
  const db=admin();
  const {data:jobs,error}=await db.rpc("ranna_claim_jobs",{only_workspace:workspaceId||null});
  if(error)throw error;
  let failures=0;
  await Promise.all((jobs||[]).map(async (job:{id:string;workspace_id:string;kind:"ticket"|"guest";target_id:string;ready_at:number;attempts:number})=>{
    try {
      if(!await workspaceEnabled(job.workspace_id))return;
      const {workspace}=await readWorkspace(job.workspace_id);
      const event=statusEvent(workspace,job.kind,job.target_id);
      if(!event || event.readyAt!==job.ready_at || Date.now()-event.readyAt>300000 || job.attempts>5){
        await db.from("ranna_push_jobs").update({completed_at:new Date().toISOString()}).eq("id",job.id);return;
      }
      const {data:rows,error}=await db.from("ranna_subscriptions").select("*").eq("workspace_id",job.workspace_id).eq("kind",job.kind).eq("target_id",job.target_id).gt("expires_at",new Date().toISOString());
      if(error)throw error;
      let failed=false;
      for(const row of rows||[]){
        if(!await workspaceEnabled(job.workspace_id))return;
        if(row.last_ready_at===event.readyAt)continue;
        try {
          if(!pushConfigured(process.env))throw new Error("Push is not configured");
          const res=await deliverPush(process.env,row.subscription,{...event,access:row.token,...pushMessage(event.type,event.number,row.language),language:row.language});
          if([404,410].includes(res.status)) {
            await db.from("ranna_subscriptions").delete().eq("id",row.id);
            // Stop new browser enrollments against a revoked/expired installed-app endpoint.
            if(row.id.startsWith("pair:")) {
              const {error}=await db.from("ranna_alert_pairs").update({subscription:null}).eq("subscription->>endpoint",row.subscription.endpoint);
              if(error)throw error;
            }
          }
          else if(!res.ok)failed=true;
          else { const {error}=await db.from("ranna_subscriptions").update({last_ready_at:event.readyAt}).eq("id",row.id); if(error)failed=true; }
        }catch{failed=true;}
      }
      if(failed){failures++;await recordIncident(job.workspace_id,"push_delivery_failed","push-worker");return;}
      await db.from("ranna_push_jobs").update({completed_at:new Date().toISOString()}).eq("id",job.id);
    }catch{failures++;await recordIncident(job.workspace_id,"push_delivery_failed","push-worker");}
  }));
  return failures;
}

/** Best-effort notice for a cancelled or skipped visit; its devices were removed when it closed. */
export async function notifyClosed(workspaceId:string,closed:ClosedEntry[],rows:{kind:string;target_id:string;subscription:unknown;language:string;token:string}[]){
  if(!pushConfigured(process.env))return;
  const at=Date.now();
  const results=await Promise.allSettled(rows.map(row=>{
    const entry=closed.find(c=>c.id===row.target_id&&c.kind===row.kind);
    if(!entry)return Promise.resolve(null);
    const number=entry.kind==="ticket"?code(entry.number):waitCode(entry.number);
    return deliverPush(process.env,row.subscription,{kind:entry.kind,id:entry.id,readyAt:at,number,type:entry.type,access:row.token,...pushMessage(entry.type,number,row.language),language:row.language});
  }));
  if(results.some(r=>r.status==="rejected"||r.value&&!r.value.ok&&![404,410].includes(r.value.status)))await recordIncident(workspaceId,"push_delivery_failed","push-closed");
}
