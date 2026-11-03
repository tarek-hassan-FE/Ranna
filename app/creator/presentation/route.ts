import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { creatorContext } from "../../../lib/creator";
import { contentSecurityPolicy, HttpError } from "../../../lib/http-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const privateHeaders = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };
  // Check the verified creator identity before reading or returning the deck.
  try {
    await creatorContext();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      return NextResponse.redirect(new URL("/auth?next=presentation", request.url), { headers: privateHeaders });
    }
    if (error instanceof HttpError && error.status === 403) {
      return new Response("Not found", { status: 404, headers: privateHeaders });
    }
    throw error;
  }

  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const deck = await readFile(path.join(process.cwd(), "docs/presentations/ranna-client-pitch.html"), "utf8");
  // Keep the standalone deck and its embedded fonts/art; authorize only its script.
  const html = deck.replaceAll("<script>", `<script nonce="${nonce}">`);
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV !== "production")
    .replace("font-src 'self'", "font-src 'self' data:");
  return new Response(html, {
    headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": policy },
  });
}
