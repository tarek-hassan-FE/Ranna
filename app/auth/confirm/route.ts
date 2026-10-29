import { NextResponse } from "next/server";
import { authClient } from "../../../lib/supabase";
export async function GET(request:Request){
 const url=new URL(request.url);const hash=url.searchParams.get("token_hash");const type=url.searchParams.get("type");
 if(hash && ["signup","recovery","email"].includes(type||"")){
  const auth=await authClient();const {error}=await auth.auth.verifyOtp({token_hash:hash,type:type as "signup"|"recovery"|"email"});
  if(!error)return NextResponse.redirect(new URL(type==="recovery"?"/auth?reset=1":"/?view=overview",url.origin));
 }
 return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
