import {guestReturn} from "../../../lib/guest-return";
import {z} from "../../../lib/validation.ts";
import {query,securityEvent} from "../../../lib/http-security";
import {grantRecovery} from "../../../lib/recovery";
import {cookies} from "next/headers";
import {verifyTicket} from "../../../lib/access";
import {ticketSecret} from "../../../lib/server";
import { NextResponse } from "next/server";
import { authClient } from "../../../lib/supabase";
export async function GET(request:Request){
 const url=new URL(request.url);let params;try{params=query(request,z.strictObject({token_hash:z.string().min(1).max(1024).optional(),type:z.enum(["signup","recovery","email"]).optional()}));}catch{securityEvent("auth_failed",url.pathname,400);return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));}const jar=await cookies();const saved=jar.get("ranna-customer-return")?.value;let customerNext:string|undefined;if(saved){jar.delete("ranna-customer-return");try{const dest=new URL(saved,url.origin);if(dest.origin===url.origin&&(guestReturn(saved)||(dest.pathname==="/loyalty"&&verifyTicket(dest.searchParams.get("access")||"",ticketSecret()))))customerNext=dest.pathname+dest.search;}catch{}}const hash=params.token_hash;const type=params.type;
 if(hash && ["signup","recovery","email"].includes(type||"")){
  const auth=await authClient();const {data,error}=await auth.auth.verifyOtp({token_hash:hash,type:type as "signup"|"recovery"|"email"});
  if(!error){if(type==="recovery"&&data.user&&data.session)await grantRecovery(data.user.id,data.session.access_token);return NextResponse.redirect(new URL(customerNext || (type==="recovery"?"/auth?reset=1":"/access"),url.origin));}
 }
 return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
