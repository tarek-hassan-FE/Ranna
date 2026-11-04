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
  const url=new URL(request.url);let params;try{params=query(request,z.strictObject({code:z.string().min(1).max(2048).optional(),next:z.string().max(200).optional(),error:z.string().max(100).optional(),error_code:z.string().max(100).optional(),error_description:z.string().max(1000).optional()}));}catch{securityEvent("auth_failed",url.pathname,400);return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));}const jar=await cookies();const saved=jar.get("ranna-customer-return")?.value;let customerNext:string|undefined;if(saved){jar.delete("ranna-customer-return");try{const dest=new URL(saved,url.origin);if(dest.origin===url.origin&&(guestReturn(saved)||(dest.pathname==="/loyalty"&&verifyTicket(dest.searchParams.get("access")||"",ticketSecret()))))customerNext=dest.pathname+dest.search;}catch{}} const code=params.code;
  const next=customerNext || guestReturn(params.next) || (params.next==="/auth?reset=1"?"/auth?reset=1":"/access");
  if(code){const auth=await authClient();const {data,error}=await auth.auth.exchangeCodeForSession(code);if(!error){if("redirectType" in data&&data.redirectType==="recovery"&&data.user&&data.session)await grantRecovery(data.user.id,data.session.access_token);return NextResponse.redirect(new URL(next,url.origin));}}
  securityEvent("auth_failed",url.pathname,401);return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
