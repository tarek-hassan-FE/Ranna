import {cookies} from "next/headers";
import {verifyTicket} from "../../../lib/access";
import {ticketSecret} from "../../../lib/server";
import { NextResponse } from "next/server";
import { authClient } from "../../../lib/supabase";
export async function GET(request:Request){
 const url=new URL(request.url);const jar=await cookies();const saved=jar.get("ranna-customer-return")?.value;let customerNext:string|undefined;if(saved){jar.delete("ranna-customer-return");try{const dest=new URL(saved,url.origin);if(dest.origin===url.origin&&dest.pathname==="/loyalty"&&verifyTicket(dest.searchParams.get("access")||"",ticketSecret()))customerNext=dest.pathname+dest.search;}catch{}}const hash=url.searchParams.get("token_hash");const type=url.searchParams.get("type");
 if(hash && ["signup","recovery","email"].includes(type||"")){
  const auth=await authClient();const {error}=await auth.auth.verifyOtp({token_hash:hash,type:type as "signup"|"recovery"|"email"});
  if(!error)return NextResponse.redirect(new URL(customerNext || (type==="recovery"?"/auth?reset=1":"/?view=overview"),url.origin));
 }
 return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
