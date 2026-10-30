import {cookies} from "next/headers";
import {verifyTicket} from "../../../lib/access";
import {ticketSecret} from "../../../lib/server";
import { NextResponse } from "next/server";
import { authClient } from "../../../lib/supabase";
export async function GET(request:Request){
  const url=new URL(request.url);const jar=await cookies();const saved=jar.get("ranna-customer-return")?.value;let customerNext:string|undefined;if(saved){jar.delete("ranna-customer-return");try{const dest=new URL(saved,url.origin);if(dest.origin===url.origin&&dest.pathname==="/loyalty"&&verifyTicket(dest.searchParams.get("access")||"",ticketSecret()))customerNext=dest.pathname+dest.search;}catch{}} const code=url.searchParams.get("code");
  const next=customerNext || (url.searchParams.get("next")==="/auth?reset=1"?"/auth?reset=1":"/?view=overview");
  if(code){const auth=await authClient();const {error}=await auth.auth.exchangeCodeForSession(code);if(!error)return NextResponse.redirect(new URL(next,url.origin));}
  return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
