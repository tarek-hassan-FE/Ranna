import {securityEvent} from "../../../../lib/http-security";
import {authRateLimit} from "../../../../lib/rate-limit";
import {requireRecovery,clearRecovery} from "../../../../lib/recovery";
import {z} from "../../../../lib/validation.ts";
import {cookies} from "next/headers";
import {customerVisit,customerAccount} from "../../../../lib/customer";
import {authClient,admin} from "../../../../lib/supabase";
import {body,json,failure,HttpError} from "../../../../lib/server";
import {mutate} from "../../../../lib/mutations";
import {phoneSchema} from "../../../../lib/vehicle";
import {readGarage} from "../../../../lib/garage";
export const dynamic="force-dynamic";
export async function GET(request:Request){let monitoringWorkspace:string|undefined;try{const {claims,snapshot,entry}=await customerVisit(request);monitoringWorkspace=claims.workspace;const account=await customerAccount();const member=account&&snapshot.workspace.members.find(m=>m.customerId===account.user.id);const {data:pending,error:pendingError}=account?await admin().from("ranna_loyalty_link_requests").select("id").eq("workspace_id",claims.workspace).eq("customer_id",account.user.id).eq("status","pending").limit(1).maybeSingle():{data:null,error:null};if(pendingError)throw pendingError;return json({linkPending:Boolean(pending),ticketPath:"/?view="+claims.kind+"&id="+claims.id+"&access="+encodeURIComponent(new URL(request.url).searchParams.get("access")||""),business:{name:snapshot.workspace.business.name,nameAr:snapshot.workspace.business.nameAr,enabled:snapshot.workspace.business.loyalty},intakeComplete:Boolean(entry.phone)||!["car_wash","car_detailing"].includes(snapshot.workspace.business.type||""),account:account?{name:account.profile?.name||account.user.user_metadata?.full_name||"",email:account.user.email}:null,member:member&&entry.memberId===member.id?{stamps:member.stamps,target:member.program?.target??snapshot.workspace.business.program?.target??snapshot.workspace.business.target}:null,visitCar:entry.carModel||entry.plate?{carModel:entry.carModel||"",plate:entry.plate||""}:null,garage:member&&entry.memberId===member.id?readGarage(account?.profile?.vehicles):null,visitClosed:!["preparing","ready","waiting","called","in_service"].includes(entry.status),otherAccount:Boolean(entry.memberId&&entry.memberId!==member?.id)});}catch(e){if(e instanceof HttpError&&e.status===401)securityEvent("auth_failed","/api/customer/loyalty",401);return failure(e,{workspaceId:monitoringWorkspace,route:"/api/customer/loyalty"});}}
export async function POST(request:Request){let monitoringWorkspace:string|undefined;try{
 const input=z.strictObject({action:z.enum(["signup","signin","signout","recover","password","enroll"]),name:z.string().trim().min(1).max(50).optional(),email:z.string().email().max(254).optional(),phone:phoneSchema.optional(),password:z.string().min(12).max(128).optional(),consent:z.literal(true).optional(),requestId:z.string().uuid().optional()}).parse(await body(request));
 await authRateLimit(request,input.action,input.email);
 const {claims,snapshot,entry}=await customerVisit(request);monitoringWorkspace=claims.workspace;const auth=await authClient();
 if(input.action==="signout"){const {error}=await auth.auth.signOut();if(error)throw new HttpError(503,"Could not sign out. Please retry. فيه مشكلة في تسجيل الخروج؛ حاول تاني.");await clearRecovery();return json({ok:true});}
 if(input.action==="password"){if(!input.password)throw new HttpError(400,"اكتب كلمة مرور 12 حرف على الأقل.");await requireRecovery(auth);const {error}=await auth.auth.updateUser({password:input.password});if(error)throw error;await clearRecovery();return json({ok:true});}
 if(!snapshot.workspace.business.loyalty)throw new HttpError(403,"برنامج الولاء مش متاح في المركز ده.");
 if(!entry.phone&&["car_wash","car_detailing"].includes(snapshot.workspace.business.type||""))throw new HttpError(409,"سجّل بيانات عربيتك من التذكرة الأول.");
 const site=process.env.NEXT_PUBLIC_SITE_URL;if(!site)throw new Error("CONFIGURATION");
 if(["signup","recover"].includes(input.action)){
   const jar=await cookies();jar.set("ranna-customer-return","/loyalty?access="+encodeURIComponent(new URL(request.url).searchParams.get("access")||"")+(input.action==="recover"?"&reset=1":""),{httpOnly:true,secure:new URL(site).protocol==="https:",sameSite:"lax",path:"/",maxAge:3600});
 }
 if(input.action==="recover"){if(!input.email)throw new HttpError(400,"اكتب بريدك الإلكتروني.");await auth.auth.resetPasswordForEmail(input.email,{redirectTo:site+"/auth/callback"});return json({message:"لو الحساب موجود هيوصلك رابط الاسترجاع. ارجع للرابط ده بعد تأكيد البريد."});}
 if(input.action==="signup"||input.action==="signin"){
  if(!input.email||!input.password)throw new HttpError(400,"اكتب البريد وكلمة السر.");
  if(input.action==="signup"){
   if(!input.name||!input.phone||!input.consent)throw new HttpError(400,"اكتب اسمك ورقم موبايلك ووافق على شروط الاشتراك.");
   const {error}=await auth.auth.signUp({email:input.email.toLowerCase(),password:input.password,options:{emailRedirectTo:site+"/auth/callback",data:{full_name:input.name,phone:input.phone}}});
   if(error)throw new HttpError(400,"مقدرناش نبعت تأكيد الحساب. جرّب تاني أو كلم المركز لتجهيز خدمة البريد.");
   return json({message:"أكّد بريدك من الرسالة، وبعدها ارجع للرابط ده وسجّل دخولك لتأكيد الاشتراك."});
  }
  const {error}=await auth.auth.signInWithPassword({email:input.email,password:input.password});if(error)throw new HttpError(401,"راجع البريد وكلمة السر وتأكيد الحساب.");return json({ok:true});
 }
 if(!input.consent||!input.requestId)throw new HttpError(400,"أكّد موافقتك على الاشتراك.");
 const account=await customerAccount();if(!account)throw new HttpError(401,"اعمل حساب وأكّد بريدك الأول.");
 const name=input.name||account.profile?.name||account.user.user_metadata?.full_name;if(!name)throw new HttpError(400,"اكتب اسمك علشان تكمل الاشتراك.");
 const {error}=await admin().from("ranna_customer_accounts").upsert({id:account.user.id,name,email:account.user.email,phone:entry.phone||account.profile?.phone||account.user.user_metadata?.phone||"",car_model:entry.carModel||"",plate:entry.plate||"",consent_at:new Date().toISOString()});if(error)throw error;
 // An older staff-made phone card keeps its balance only after reception confirms the owner.
 const legacy=!snapshot.workspace.members.some(m=>m.customerId===account.user.id)&&entry.phone?snapshot.workspace.members.find(m=>m.phone===entry.phone&&!m.customerId):undefined;
 if(legacy){
  const db=admin();const {data:existing,error:lookupError}=await db.from("ranna_loyalty_link_requests").select("id,status").eq("workspace_id",claims.workspace).eq("customer_id",account.user.id).eq("member_id",legacy.id).maybeSingle();if(lookupError)throw lookupError;
  if(!existing){const {count,error:countError}=await db.from("ranna_loyalty_link_requests").select("id",{count:"exact",head:true}).eq("workspace_id",claims.workspace).eq("status","pending");if(countError)throw countError;if((count||0)>=100)throw new HttpError(429,"طلبات الربط مشغولة. راجع الاستقبال.");const {error}=await db.from("ranna_loyalty_link_requests").insert({workspace_id:claims.workspace,customer_id:account.user.id,member_id:legacy.id,name,email:account.user.email,phone:entry.phone,kind:claims.kind,entry_id:claims.id});if(error&&error.code!=="23505")throw error;}
  return json({ok:true,message:"طلب ربط الكارت القديم وصل للاستقبال. هيأكدوا هويتك، والرصيد القديم هيفضل زي ما هو."});
 }
 await mutate(claims.workspace,{action:"member.enroll",customerId:account.user.id,name,phone:entry.phone,kind:claims.kind,id:claims.id},input.requestId,"customer:"+account.user.id);
 return json({ok:true,message:"تم الاشتراك. الزيارات بتتحسب بعد التسليم، من وقت الاشتراك، مش بأثر رجعي."});
}catch(e){if(e instanceof HttpError&&e.status===401)securityEvent("auth_failed","/api/customer/loyalty",401);return failure(e,{workspaceId:monitoringWorkspace,route:"/api/customer/loyalty"});}}
