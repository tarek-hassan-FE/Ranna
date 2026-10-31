import "server-only";
import {workspaceEnabled} from "./workspace-access";
import {recordIncident} from "./monitoring";
import { admin } from "./supabase";
import { readWorkspace } from "./server";
import { pushConfigured, readyEvent, deliverPush } from "./push";
export async function drainJobs(workspaceId?:string) {
  const db=admin();
  const {data:jobs,error}=await db.rpc("ranna_claim_jobs",{only_workspace:workspaceId||null});
  if(error)throw error;
  let failures=0;
  await Promise.all((jobs||[]).map(async (job:{id:string;workspace_id:string;kind:"ticket"|"guest";target_id:string;ready_at:number;attempts:number})=>{
    try {
      if(!await workspaceEnabled(job.workspace_id))return;
      const {workspace}=await readWorkspace(job.workspace_id);
      const event=readyEvent(workspace,job.kind,job.target_id);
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
          const ar=row.language==="ar";
          const res=await deliverPush(process.env,row.subscription,{...event,access:row.token,title:ar?event.number+" — جاهز":event.number+" — Ready",body:ar?"افتح التذكرة واضغط «تمام، جاي»":"Open your ticket and tap “Noted, on my way”",language:row.language});
          if([404,410].includes(res.status))await db.from("ranna_subscriptions").delete().eq("id",row.id);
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
