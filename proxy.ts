import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "./lib/http-security";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV !== "production");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  // Per-response nonces and authenticated HTML must never be shared through a CDN.
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = { matcher: ["/", "/auth/:path*", "/join", "/loyalty", "/privacy", "/terms", "/creator/:path*"] };
