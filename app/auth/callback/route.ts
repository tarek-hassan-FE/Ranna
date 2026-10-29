import { NextResponse } from "next/server";
import { authClient } from "../../../lib/supabase";
export async function GET(request:Request){
  const url=new URL(request.url); const code=url.searchParams.get("code");
  const next=url.searchParams.get("next")==="/auth?reset=1"?"/auth?reset=1":"/?view=overview";
  if(code){const auth=await authClient();const {error}=await auth.auth.exchangeCodeForSession(code);if(!error)return NextResponse.redirect(new URL(next,url.origin));}
  return NextResponse.redirect(new URL("/auth?error=confirmation",url.origin));
}
