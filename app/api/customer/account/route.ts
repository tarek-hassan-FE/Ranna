import { cookies } from 'next/headers';
import { z } from '../../../../lib/validation';
import { query, emptyQuery } from '../../../../lib/http-security';
import { authClient } from '../../../../lib/supabase';
import { body, failure, HttpError, json } from '../../../../lib/server';
import { customerAccount } from '../../../../lib/customer';
import { authRateLimit } from '../../../../lib/rate-limit';
import { clearRecovery, requireRecovery } from '../../../../lib/recovery';
import { guestReturn } from '../../../../lib/guest-return';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{query(request,emptyQuery);const account=await customerAccount();return json({account:account?{name:account.profile?.name||account.user.user_metadata?.full_name||'',email:account.user.email}:null});}catch(e){return failure(e);}}
export async function POST(request:Request){try{
 const input=z.strictObject({action:z.enum(['signup','signin','signout','recover','password']),name:z.string().trim().min(1).max(50).optional(),email:z.string().email().max(254).optional(),password:z.string().min(12).max(128).optional(),consent:z.literal(true).optional(),returnTo:z.string().max(200).optional()}).parse(await body(request));
 await authRateLimit(request,input.action,input.email);const auth=await authClient();
 if(input.action==='signout'){const {error}=await auth.auth.signOut();if(error)throw new HttpError(503,'Could not sign out. حاول تاني.');await clearRecovery();return json({ok:true});}
 if(input.action==='password'){if(!input.password)throw new HttpError(400,'Password required. اكتب كلمة السر.');await requireRecovery(auth);const {error}=await auth.auth.updateUser({password:input.password});if(error)throw new HttpError(400,'Request a new recovery link. اطلب رابط استرجاع جديد.');await clearRecovery();return json({ok:true});}
 if(!input.email)throw new HttpError(400,'Email required. اكتب بريدك.');
 const site=process.env.NEXT_PUBLIC_SITE_URL;if(!site)throw new Error('CONFIGURATION');
 const next=guestReturn(input.returnTo)||'/guest';
 if(input.action==='signup'||input.action==='recover'){
   const dest=new URL(next,site);if(input.action==='recover')dest.searchParams.set('reset','1');
   (await cookies()).set('ranna-customer-return',dest.pathname+dest.search,{httpOnly:true,secure:new URL(site).protocol==='https:',sameSite:'lax',path:'/',maxAge:3600});
   const redirect=site+'/auth/callback?next='+encodeURIComponent(dest.pathname+dest.search);
   if(input.action==='recover'){await auth.auth.resetPasswordForEmail(input.email,{redirectTo:redirect});return json({message:'If this account exists, check your email. لو الحساب موجود راجع بريدك.'});}
   if(!input.name||!input.password||!input.consent)throw new HttpError(400,'Enter your name and accept the terms. اكتب اسمك ووافق على الشروط.');
   const {error}=await auth.auth.signUp({email:input.email.toLowerCase(),password:input.password,options:{emailRedirectTo:redirect,data:{full_name:input.name}}});
   if(error)throw new HttpError(400,'Could not register. Try signing in or recovering your account. جرّب الدخول أو استرجاع الحساب.');
   return json({message:'Confirm your email, then return here to continue. أكّد بريدك وبعدها ارجع هنا علشان تكمّل.'});
 }
 if(!input.password)throw new HttpError(400,'Password required. اكتب كلمة السر.');
 const {data,error}=await auth.auth.signInWithPassword({email:input.email,password:input.password});
 if(error||!data.user?.email_confirmed_at)throw new HttpError(401,'Check your email, password and email confirmation. راجع البريد وكلمة السر وتأكيد الحساب.');
 return json({ok:true});
}catch(e){return failure(e,{route:'/api/customer/account'});}}
