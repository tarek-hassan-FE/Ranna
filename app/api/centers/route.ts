import { z } from '../../../lib/validation';
import { query, pageParameter } from '../../../lib/http-security';
import { admin } from '../../../lib/supabase';
import { failure, json } from '../../../lib/server';
import { publicPhotoUrl } from '../../../lib/center-photos';
import { publicCenter, type CenterRow } from '../../../lib/center-discovery';
import { rateLimit } from '../../../lib/rate-limit';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{
  const p=query(request,z.strictObject({search:z.string().trim().max(80).default(''),page:pageParameter,id:z.string().uuid().optional()}));
  await rateLimit(request,'center-discovery','public',1200);
  const db=admin();
  const {data,error}=await db.rpc('ranna_discover_centers',{search_text:p.search,page_number:p.page,center_id:p.id??null});
  if(error)throw error;
  const items=data.items as CenterRow[];
  const {data:photos}=items.length?await db.rpc('ranna_center_photo_refs',{wids:items.map(row=>row.id)}):{data:null};
  const refs=new Map<string,string>((photos??[]).map((row:{center_id:string;photo_id:string})=>[row.center_id,row.photo_id]));
  return json({centers:items.map(row=>{
    const photo=refs.get(row.id);
    return {...publicCenter(row),photoUrl:photo?publicPhotoUrl(photo):undefined};
  }),total:data.total,page:p.page,pages:Math.max(1,Math.ceil(data.total/12))});
}catch(e){return failure(e,{route:'/api/centers'});}}
