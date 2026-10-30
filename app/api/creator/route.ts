import {z} from "../../../lib/validation.ts";
import {query,pageParameter} from "../../../lib/http-security";
import {creatorContext} from "../../../lib/creator";
import {json,failure} from "../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{const {db}=await creatorContext();const p=query(request,z.strictObject({demos:z.enum(["0","1"]).default("0"),places:pageParameter,issues:pageParameter,search:z.string().max(80).default(""),status:z.enum(["all","active","inactive","setup"]).default("all")}));const {data,error}=await db.rpc("ranna_creator_overview",{include_demos:p.demos==='1',place_page:p.places,issue_page:p.issues,search:p.search,state_filter:p.status});if(error)throw error;return json(data);}catch(e){return failure(e,{route:'/api/creator'});}}
