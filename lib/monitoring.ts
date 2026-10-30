import "server-only";
import {admin} from "./supabase";
export async function recordIncident(workspaceId:string|undefined,code:"api_unavailable"|"queue_settlement_failed"|"push_delivery_failed",route:string){try{await admin().rpc("ranna_record_incident",{wid:workspaceId||null,issue_code:code,source:route}).abortSignal(AbortSignal.timeout(1500));}catch{/* Monitoring must never replace the original response. */}}
