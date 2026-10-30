import { z } from "zod";
import { admin,authClient } from "../../../lib/supabase";
import { body,json,failure,ownerAllowed,HttpError } from "../../../lib/server";
import { ownerBusinessTypeSchema } from "../../../lib/business";
export const dynamic="force-dynamic";
export async function POST(request:Request) {
  try {
    const input=z.object({action:z.enum(["signin","signup","signout","recover","password"]),email:z.string().email().optional(),password:z.string().min(12).max(128).optional(),businessType:ownerBusinessTypeSchema.optional()}).parse(await body(request));
    const auth=await authClient();
    if(input.action==="signout"){await auth.auth.signOut();return json({ok:true});}
    if(input.action==="password"){
      if(!input.password)throw new HttpError(400,"Enter a password with at least 12 characters.");
      const {error}=await auth.auth.updateUser({password:input.password});
      if(error)throw new HttpError(400,"Could not update password. Request a new recovery link.");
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
      if(!ownerAllowed(email)&&!data)throw new HttpError(403,"Registration is by invitation. Ask the business owner. التسجيل بدعوة من صاحب النشاط.");
      if(ownerAllowed(email)&&!input.businessType)throw new HttpError(400,"Choose your business type. اختار نوع نشاطك.");
      const {error}=await auth.auth.signUp({email,password:input.password,options:{emailRedirectTo:site+"/auth/callback",...(ownerAllowed(email)?{data:{business_type:input.businessType}}:{})}});
      if(error)throw new HttpError(400,"Could not register. Try signing in or resetting your password.");
      return json({message:"Check your email to confirm your account. أكّد الحساب من بريدك الإلكتروني."});
    }
    const {error}=await auth.auth.signInWithPassword({email,password:input.password});
    if(error)throw new HttpError(401,"Check your email, password, and email confirmation. راجع البريد وكلمة المرور وتأكيد الحساب.");
    return json({ok:true});
  }catch(e){return failure(e);}
}
