import { timingSafeEqual } from "node:crypto";
import { drainJobs } from "../../../lib/delivery";
import { json,failure } from "../../../lib/server";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  const provided=request.headers.get("authorization")||"";
  const expected="Bearer "+secret;
  if(!secret||Buffer.byteLength(provided)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(provided),Buffer.from(expected)))return json({error:"Unauthorized"},401);
  try{return json({failed:await drainJobs()});}catch(e){return failure(e);}
}
