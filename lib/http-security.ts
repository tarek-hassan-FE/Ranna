import { z } from "./validation.ts";

export class HttpError extends Error {
  status: number;
  retryAfter?: number;
  constructor(status: number, message: string, retryAfter?: number) { super(message); this.status=status; this.retryAfter=retryAfter; }
}

export function validateMutationOrigin(request: Request) {
  const url=new URL(request.url);
  let expectedOrigin=url.origin;
  // Next's local production server normalizes request.url to localhost even
  // when bound to 127.0.0.1. Only reconcile Host for loopback aliases/same port.
  const loopback=(host:string)=>["localhost","127.0.0.1","[::1]"].includes(host);
  if(loopback(url.hostname)&&request.headers.get("host")){
    try{const actual=new URL(url.protocol+"//"+request.headers.get("host"));if(loopback(actual.hostname)&&actual.port===url.port)expectedOrigin=actual.origin;}catch{/* Reject through the normal origin check. */}
  }
  if (request.headers.get("origin") !== expectedOrigin || request.headers.get("sec-fetch-site") === "cross-site")
    throw new HttpError(403, "Invalid request origin.");
}

export function validateMutationHeaders(request: Request) {
  validateMutationOrigin(request);
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") || ""))
    throw new HttpError(415, "Use application/json.");
}

// Reject duplicate parameters rather than allowing first/last-value ambiguity.
export function query<T extends z.ZodType>(request: Request, schema: T): z.output<T> {
  const params = new URL(request.url).searchParams;
  const values: Record<string, string> = Object.create(null);
  for (const [key, value] of params) {
    if (Object.hasOwn(values, key)) throw new HttpError(400, "Duplicate query parameter.");
    values[key] = value;
  }
  return schema.parse(values);
}
export const pageParameter = z.string().regex(/^[1-9]\d{0,5}$/).transform(Number).refine(n => n <= 100000).default(1);
export const accessQuery = z.object({ access: z.string().min(1).max(1024) }).strict();
export const emptyQuery = z.object({}).strict();
export function securityEvent(event: "access_denied" | "auth_failed" | "rate_limited", route: string, status: number) {
  // Never accept an exception, body, email, IP, token, or query string here.
  const safeRoute = /^\/(?:api|auth)(?:\/[a-z-]+)*$/.test(route) ? route : "/api";
  console.warn(JSON.stringify({ category: "security", event, route: safeRoute, status, time: new Date().toISOString() }));
}

export function contentSecurityPolicy(nonce: string, development: boolean) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // React and Base UI use style attributes for layout; scripts still require a nonce.
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
    `connect-src 'self'${development ? " ws: wss:" : ""}`, "worker-src 'self'", "manifest-src 'self'",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ...(!development ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
