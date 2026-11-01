import "server-only";
import { createHmac } from "node:crypto";
import { admin } from "./supabase";
import { HttpError, securityEvent } from "./http-security";

export async function rateLimit(request: Request, scope: string, identity: string, limit: number, seconds = 60) {
  const secret = process.env.TICKET_SIGNING_SECRET;
  if (!secret || secret.length < 32) throw new Error("CONFIGURATION");
  const bucket = createHmac("sha256", secret).update("ranna-rate-v1\0" + scope + "\0" + identity).digest("hex");
  const { data, error } = await admin().rpc("ranna_rate_limit", { bucket, maximum: limit, seconds });
  if (error || !data) throw new HttpError(503, "Security service unavailable. Please retry.");
  if (!data.allowed) {
    securityEvent("rate_limited", new URL(request.url).pathname, 429);
    throw new HttpError(429, "Too many requests. Please retry later. حاول تاني بعد شوية.", data.retryAfter);
  }
}

export async function authRateLimit(request: Request, action: string, email?: string) {
  // An exhausted login budget must not prevent users from ending their session.
  if(action === "signout")return;
  // One shared budget across staff and guest auth endpoints; no spoofable client-IP headers.
  await rateLimit(request, "auth-global", "all", 300);
  if (email && ["signin", "signup", "recover"].includes(action)) {
    const identity = email.trim().toLowerCase();
    await rateLimit(request, "auth-" + action, identity, action === "signin" ? 10 : 3, 900);
    // Signup and recovery both send mail; share spacing across endpoints/actions.
    if (action === "signup" || action === "recover")
      await rateLimit(request, "auth-email-send", identity, 1, 60);
  }
}
