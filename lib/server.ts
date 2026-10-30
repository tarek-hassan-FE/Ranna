import "server-only";
import {recordIncident} from "./monitoring";
import { z } from "zod";
import { admin, authClient } from "./supabase";
import { emptyWorkspace, signTicket, verifyTicket, type Role } from "./access";
import type { Workspace } from "./model";

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie", "Referrer-Policy": "no-referrer" } });
export async function failure(error: unknown, monitoring?:{workspaceId?:string;route?:string}) {
  if(!(error instanceof z.ZodError)&&!(error instanceof SyntaxError)&&(!(error instanceof HttpError)||error.status>=500))await recordIncident(monitoring?.workspaceId,"api_unavailable",monitoring?.route||"api");
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Please check your input. راجع البيانات." }, 400);
  return json({ error: "Service unavailable. Please retry. الخدمة غير متاحة مؤقتًا." }, 503);
}
export async function body(request: Request, maxBytes = 8192) {
  if (request.headers.get("origin") !== new URL(request.url).origin) throw new HttpError(403, "Invalid request origin.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing request body.");
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.length;
    if (length > maxBytes) { await reader.cancel(); throw new HttpError(413, "Request too large."); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export function ownerAllowed(email: string) {
  return (process.env.OWNER_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).includes(email.toLowerCase());
}
export async function context() {
  const auth = await authClient();
  const { data: { user }, error } = await auth.auth.getUser();
  if (error || !user || !user.email_confirmed_at || !user.email) throw new HttpError(401, "Please sign in with a verified account. سجّل الدخول بحساب مؤكد.");
  const db = admin(); const email = user.email.toLowerCase();
  if (ownerAllowed(email)) {
    const { error } = await db.rpc("ranna_provision_owner", { actor: user.id, actor_email: email, initial_data: emptyWorkspace(user.user_metadata?.business_type) });
    if (error) throw error;
  }
  const { data: membership, error: membershipError } = await db.from("ranna_members").select("*").eq("email", email).is("revoked_at", null).single();
  if (membershipError || !membership || (membership.user_id && membership.user_id !== user.id)) throw new HttpError(403, "Ask the business owner for access. اطلب صلاحية من صاحب النشاط.");
  if (!membership.user_id) {
    const { error } = await db.from("ranna_members").update({ user_id: user.id }).eq("id", membership.id).is("user_id", null);
    if (error) throw error;
  }
  return { db, user, role: membership.role as Role, workspaceId: membership.workspace_id as string };
}
export function ticketSecret() { const key = process.env.TICKET_SIGNING_SECRET; if (!key || key.length < 32) throw new Error("CONFIGURATION"); return key; }
export async function publicContext(request: Request) {
  const token = new URL(request.url).searchParams.get("access") || "";
  const claims = verifyTicket(token, ticketSecret());
  if (!claims) throw new HttpError(404, "This ticket link is invalid or expired. رابط التذكرة غير صالح أو منتهي.");
  return { db: admin(), claims, token };
}
export async function readWorkspace(workspaceId: string) {
  const { data, error } = await admin().from("ranna_workspaces").select("data,version").eq("id", workspaceId).single();
  if (error || !data) throw new HttpError(404, "Workspace not found.");
  return { workspace: data.data as Workspace, version: data.version as number };
}
export async function readCustomerSnapshot(claims: {workspace:string;kind:"ticket"|"guest";id:string}) {
  const snapshot=await readWorkspace(claims.workspace);
  const list=claims.kind==="ticket"?snapshot.workspace.tickets:snapshot.workspace.guests;
  if(!list.some(item=>item.id===claims.id)){
    const {data,error}=await admin().from("ranna_ticket_archive").select("data").eq("workspace_id",claims.workspace).eq("kind",claims.kind).eq("id",claims.id).maybeSingle();
    if(error)throw error;
    if(!data)throw new HttpError(404,"This ticket is unavailable. التذكرة غير متاحة.");
    list.push(data.data);
  }
  return snapshot;
}
export function ticketLinks(workspaceId: string, workspace: Workspace) {
  const tokens: Record<string, string> = {};
  for (const kind of ["ticket", "guest"] as const) for (const item of kind === "ticket" ? workspace.tickets : workspace.guests) {
    tokens[item.id] = signTicket({ workspace: workspaceId, kind, id: item.id, exp: item.createdAt + 7 * 86400000 }, ticketSecret());
  }
  return tokens;
}
