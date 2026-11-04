import { z } from '../../../lib/validation';
import { query, pageParameter } from '../../../lib/http-security';
import { admin } from '../../../lib/supabase';
import { failure, json } from '../../../lib/server';
import { publicCenter, type CenterRow } from '../../../lib/center-discovery';
import { rateLimit } from '../../../lib/rate-limit';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
  const p=query(request,z.strictObject({search:z.string().trim().max(80).default(''),page:pageParameter,id:z.string().uuid().optional()}));
  await rateLimit(request,'center-discovery','public',1200);
  const {data,error}=await admin().rpc('ranna_discover_centers',{search_text:p.search,page_number:p.page,center_id:p.id??null});
  if(error)throw error;
  return json({centers:(data.items as CenterRow[]).map(row=>publicCenter(row)),total:data.total,page:p.page,pages:Math.max(1,Math.ceil(data.total/12))});
}catch(e){return failure(e,{route:'/api/centers'});}}
