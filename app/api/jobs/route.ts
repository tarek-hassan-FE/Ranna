import {query,emptyQuery,securityEvent} from "../../../lib/http-security";
import {processMonthlyReports} from "../../../lib/report-server";
import {recordIncident} from "../../../lib/monitoring";
import { timingSafeEqual } from "node:crypto";
import { drainJobs } from "../../../lib/delivery";
import { admin } from "../../../lib/supabase";
import { settleQueue } from "../../../lib/queue-server";
import { json,failure } from "../../../lib/server";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  const provided=request.headers.get("authorization")||"";
  const expected="Bearer "+secret;
  if(!secret||Buffer.byteLength(provided)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(provided),Buffer.from(expected))){securityEvent("access_denied","/api/jobs",401);return json({error:"Unauthorized"},401);}
  try{query(request,emptyQuery);const {data,error}=await admin().rpc("ranna_due_queues");if(error)throw error;let queueFailures=0;for(const row of data||[]){try{await settleQueue(row.id);}catch{queueFailures++;await recordIncident(row.id,"queue_settlement_failed","/api/jobs");}}const failed=await drainJobs();let reports;try{reports=await processMonthlyReports();}catch{await recordIncident(undefined,"api_unavailable","/api/jobs");reports={failed:1};}return json({failed,queueFailures,reports});}catch(e){return failure(e,{route:"/api/jobs"});}
}
