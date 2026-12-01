import { NextResponse, type NextRequest } from "next/server";
import type { CookieOptions } from "@supabase/ssr";
import { contentSecurityPolicy } from "./lib/http-security";
import { cookieAuthClient } from "./lib/auth-cookie-client";

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV !== "production");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const refreshed = new Map<string, { name: string; value: string; options?: CookieOptions }>();
  const path = request.nextUrl.pathname;
  if ((path === "/access" || path === "/creator" || path.startsWith("/creator/")) && request.cookies.getAll().some(cookie => cookie.name.startsWith("sb-"))) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("CONFIGURATION");
    const auth = cookieAuthClient(url,key,{
      getAll:()=>request.cookies.getAll(),
      setAll:values=>values.forEach(cookie=>{
        request.cookies.set(cookie.name,cookie.value);
        refreshed.set(cookie.name,cookie);
      }),
    },process.env.NODE_ENV === "production");
    // Verify through Auth; never trust an incoming cookie as proof of identity.
    // Page/API authorization still checks the verified user and creator role.
    await auth.auth.getUser();
    headers.set("cookie",request.headers.get("cookie") || "");
  }
  const response = NextResponse.next({ request: { headers } });
  refreshed.forEach(({name,value,options})=>response.cookies.set(name,value,options));
  response.headers.set("Content-Security-Policy", policy);
  // Preserve private nonce-bearing responses, including session refresh cookies.
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = { matcher: ["/", "/station", "/partners", "/access", "/auth/:path*", "/join", "/guest", "/loyalty", "/privacy", "/terms", "/creator/:path*"] };
