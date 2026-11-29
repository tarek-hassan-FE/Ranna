import {requestTrial} from "../../../lib/trial-requests";
import {securityEvent,query,emptyQuery} from "../../../lib/http-security";
import {accessRoute,guestPath,workspacePath} from "../../../lib/access-route";
import {authRateLimit} from "../../../lib/rate-limit";
import {requireRecovery,clearRecovery} from "../../../lib/recovery";
import { z } from "../../../lib/validation.ts";
import { admin,authClient } from "../../../lib/supabase";
import { body,json,failure,ownerAllowed,HttpError } from "../../../lib/server";
import { ownerBusinessTypeSchema } from "../../../lib/business";
export const dynamic="force-dynamic";
/** Tells the guest home and the installed app where the signed-in account belongs; never exposes membership details. */
export async function GET(request:Request) {
  try {
    query(request,emptyQuery);
    const {data:{user},error}=await(await authClient()).auth.getUser();
    if(error||!user?.email)return json({signedIn:false});
    const route=await accessRoute(user);
    return json({signedIn:true,destination:route.to==="workspace"?workspacePath:route.to==="guest"?guestPath:"/access"});
  }catch(e){return failure(e,{route:"/api/auth"});}
}
export async function POST(request:Request) {
  try {
    const input=z.strictObject({action:z.enum(["signin","signup","signout","recover","password"]),email:z.string().email().max(254).optional(),password:z.string().min(12).max(128).optional(),businessType:ownerBusinessTypeSchema.optional(),plan:z.enum(["starter","growth","business"]).optional(),billingCycle:z.enum(["monthly","annual"]).optional(),registration:z.enum(["owner","team"]).optional()}).parse(await body(request));
    await authRateLimit(request,input.action,input.email);
    const auth=await authClient();
    if(input.action==="signout"){const {error}=await auth.auth.signOut();if(error)throw new HttpError(503,"Could not sign out. Please retry. فيه مشكلة في تسجيل الخروج؛ حاول تاني.");await clearRecovery();return json({ok:true});}
    if(input.action==="password"){
      if(!input.password)throw new HttpError(400,"Enter a password with at least 12 characters.");
      await requireRecovery(auth);
      const {error}=await auth.auth.updateUser({password:input.password});
      if(error)throw new HttpError(400,"Could not update password. Request a new recovery link.");
      await clearRecovery();
      return json({ok:true});
    }
    if(!input.email)throw new HttpError(400,"Email is required.");
    const email=input.email.toLowerCase();
    const site=process.env.NEXT_PUBLIC_SITE_URL;
    if(!site)throw new Error("CONFIGURATION");
    if(input.action==="recover"){
      await auth.auth.resetPasswordForEmail(email,{redirectTo:site+"/auth/callback?next=/auth?reset=1"});
      return json({message:"If this account exists, check your email. راجع بريدك الإلكتروني."});
    }
    if(!input.password)throw new HttpError(400,"Password is required.");
    if(input.action==="signup"){
      const {data}=await admin().from("ranna_members").select("id").eq("email",email).is("revoked_at",null).maybeSingle();
      const ownerRegistration=input.registration==="owner" || !!input.businessType || ownerAllowed(email);
      if(!ownerRegistration&&!data)throw new HttpError(403,"Ask the business owner to add your email first. اطلب من صاحب النشاط يضيف إيميلك الأول.");
      if(ownerRegistration&&!input.businessType)throw new HttpError(400,"Choose your business type. اختار نوع نشاطك.");
      const {data:signup,error}=await auth.auth.signUp({email,password:input.password,options:{emailRedirectTo:site+"/auth/callback",...(ownerRegistration?{data:{registration_kind:"owner",business_type:input.businessType,plan:input.plan||"growth",billing_cycle:input.billingCycle||"monthly"}}:{})}});
      if(error)throw new HttpError(400,"Could not register. Try signing in or resetting your password.");
      if(signup.user&&ownerRegistration&&!ownerAllowed(email))await requestTrial(signup.user);
      return json({message:"Check your email to confirm your account. أكّد الحساب من بريدك الإلكتروني."});
    }
    const {error}=await auth.auth.signInWithPassword({email,password:input.password});
    if(error)throw new HttpError(401,"Check your email, password, and email confirmation. راجع البريد وكلمة السر وتأكيد الحساب.");
    return json({ok:true,next:"/access"});
  }catch(e){if(e instanceof HttpError&&e.status===401)securityEvent("auth_failed","/api/auth",401);return failure(e,{route:"/api/auth"});}
}
