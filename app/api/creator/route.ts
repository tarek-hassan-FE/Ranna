import {creatorContext} from "../../../lib/creator";
import {json,failure} from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{const {db}=await creatorContext();const p=new URL(request.url).searchParams;const page=(key:string)=>Math.max(1,Math.min(100000,Math.trunc(Number(p.get(key))||1)));const {data,error}=await db.rpc("ranna_creator_overview",{include_demos:p.get('demos')==='1',place_page:page('places'),issue_page:page('issues'),search:(p.get('search')||'').slice(0,80),state_filter:['active','inactive','setup'].includes(p.get('status')||'')?p.get('status'):'all'});if(error)throw error;return json(data);}catch(e){return failure(e,{route:'/api/creator'});}}
