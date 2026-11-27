import { z } from '../../../../lib/validation';
import { guestVehicleDetailsSchema } from '../../../../lib/guest-vehicle';
import { joinSchema } from '../../../../lib/vehicle';
import { serviceRequestSchema } from '../../../../lib/service-packages';
import { customerAccount } from '../../../../lib/customer';
import { body,failure,HttpError,json,readCustomerSnapshot,readWorkspace,ticketSecret } from '../../../../lib/server';
import { admin } from '../../../../lib/supabase';
import { mutate } from '../../../../lib/mutations';
import { signTicket } from '../../../../lib/access';
import { rateLimit } from '../../../../lib/rate-limit';
import { publicCenter,type CenterRow } from '../../../../lib/center-discovery';
import { guestBookingEnabled } from '../../../../lib/guest-booking';
export const dynamic='force-dynamic';
export async function POST(request:Request){try{
 const input=z.strictObject({center:z.string().uuid(),requestId:z.string().uuid(),details:joinSchema,services:serviceRequestSchema.optional()}).parse(await body(request));
 const account=await customerAccount();if(!account)throw new HttpError(401,'Sign in with a verified account to book. سجّل بحساب مؤكد علشان تحجز.');
 if(!guestBookingEnabled)throw new HttpError(503,'Online booking is paused until online payment is available. Join the queue on arrival. الحجز الإلكتروني متوقف لحد ما الدفع الإلكتروني يتاح. سجّل دورك لما توصل.');
 await rateLimit(request,'queue-booking',account.user.id,10);
 const {data,error}=await admin().rpc('ranna_discover_centers',{center_id:input.center});if(error)throw error;
 const row=data.items[0] as CenterRow|undefined;if(!row||!publicCenter(row).bookable)throw new HttpError(409,'This center cannot accept online bookings now. الحجز مش متاح دلوقتي في المركز ده.');
 const {workspace}=await readWorkspace(input.center);
 // Recover only the account's own active booking before applying domain duplicate-phone checks.
 const {data:bookings,error:lookupError}=await admin().from('ranna_queue_bookings').select('guest_id').eq('workspace_id',input.center).eq('customer_id',account.user.id).order('created_at',{ascending:false}).limit(100);
 if(lookupError)throw lookupError;
 const existing=bookings?.find(b=>workspace.guests.some(g=>g.id===b.guest_id&&['waiting','called','in_service','ready'].includes(g.status))||b.guest_id===input.requestId);
 const result=existing?undefined:await mutate(input.center,{action:'guest.join',id:input.requestId,...guestVehicleDetailsSchema.parse(input.details),keysHandedOver:false,services:input.services},input.requestId,'join:'+input.center+':'+(workspace.business.joinVersion??0),account.user.id,true);
 const id=existing?.guest_id||result?.bookingGuestId||input.requestId;
 const snapshot=await readCustomerSnapshot({workspace:input.center,id,kind:'guest'});
 const guest=snapshot.workspace.guests.find(g=>g.id===id)!;
 if(guest.createdAt+7*86400000<=Date.now())throw new HttpError(409,'This old booking link has expired. افتح زيارة جديدة بطلب جديد.');
 const access=signTicket({workspace:input.center,id,kind:'guest',exp:guest.createdAt+7*86400000},ticketSecret());
 return json({url:'/?view=guest&id='+id+'&access='+encodeURIComponent(access),existing:Boolean(existing)});
}catch(e){return failure(e,{route:'/api/customer/bookings'});}}
