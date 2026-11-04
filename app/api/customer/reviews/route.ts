import { z } from '../../../../lib/validation';
import { body,failure,HttpError,json,ticketSecret } from '../../../../lib/server';
import { verifyTicket } from '../../../../lib/access';
import { admin } from '../../../../lib/supabase';
import { customerAccount } from '../../../../lib/customer';
import { rateLimit } from '../../../../lib/rate-limit';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{
 const input=z.strictObject({center:z.string().uuid(),kind:z.enum(['guest','ticket']),visit:z.string().uuid(),access:z.string().max(1024).optional(),rating:z.number().int().min(1).max(5),comment:z.string().trim().max(500)}).parse(await body(request));
 const account=await customerAccount();if(!account)throw new HttpError(401,'Sign in to leave a review. سجّل علشان تكتب تقييم.');
 await rateLimit(request,'center-review',account.user.id,10);
 const claims=input.access?verifyTicket(input.access,ticketSecret()):null;
 const capability=claims?.workspace===input.center&&claims.id===input.visit&&claims.kind===input.kind;
 if(!capability){const {data,error}=await admin().from('ranna_queue_bookings').select('guest_id').eq('workspace_id',input.center).eq('customer_id',account.user.id).eq('guest_id',input.visit).maybeSingle();if(error)throw error;if(!data||input.kind!=='guest')throw new HttpError(403,'Open your completed visit to review this center. افتح زيارتك المكتملة علشان تقيّم المركز.');}
 const {error}=await admin().rpc('ranna_save_center_review',{wid:input.center,reviewer:account.user.id,visit_kind:input.kind,visit:input.visit,score:input.rating,review_text:input.comment});
 if(error){if(error.code==='23505')throw new HttpError(409,'This visit has already been reviewed. الزيارة دي اتقيّمت بالفعل.');if(/Completed visit|another account|Team cannot/.test(error.message))throw new HttpError(403,'Only your own completed visit can be reviewed. التقييم لزيارتك المكتملة فقط، وفريق المركز مينفعش يقيّمه.');throw error;}
 return json({ok:true});
}catch(e){return failure(e,{route:'/api/customer/reviews'});}}
