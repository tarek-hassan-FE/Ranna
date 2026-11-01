import "server-only";
import {requireWorkspaceEnabled} from "./workspace-access";
import {recordIncident} from "./monitoring";
import { z } from "./validation.ts";
import { admin, authClient } from "./supabase";
import { emptyWorkspace, signTicket, verifyTicket, type Role } from "./access";
import type { Workspace } from "./model";
import { validPlan } from "./plans";
import { HttpError, validateMutationHeaders, query, accessQuery, securityEvent, emptyQuery } from "./http-security";
export { HttpError } from "./http-security";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie", "Referrer-Policy": "no-referrer" } });
export async function failure(error: unknown, monitoring?:{workspaceId?:string;route?:string}) {
  if(!(error instanceof z.ZodError)&&!(error instanceof SyntaxError)&&(!(error instanceof HttpError)||error.status>=500))await recordIncident(monitoring?.workspaceId,"api_unavailable",monitoring?.route||"api");
  if (error instanceof HttpError) {
    if ([401,403].includes(error.status)) securityEvent("access_denied", monitoring?.route || "/api", error.status);
    const response=json({ error: error.message }, error.status);
    if(error.retryAfter)response.headers.set("Retry-After",String(error.retryAfter));
    return response;
  }
  if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Please check your input. راجع البيانات اللي كتبتها." }, 400);
  return json({ error: "Service unavailable. Please retry. الخدمة مش متاحة مؤقتًا." }, 503);
}
export async function body(request: Request, maxBytes = 8192) {
  validateMutationHeaders(request);
  if(!["/api/ticket","/api/alerts","/api/join","/api/customer/loyalty"].includes(new URL(request.url).pathname))query(request,emptyQuery);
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
    const { error } = await db.rpc("ranna_provision_owner", { actor: user.id, actor_email: email, initial_data: { ...emptyWorkspace(user.user_metadata?.business_type), registrationPlan: validPlan(user.user_metadata?.plan), registrationCycle: user.user_metadata?.billing_cycle === "annual" ? "annual" : "monthly" } });
    if (error) throw error;
  }
  let { data: membership, error: membershipError } = await db.from("ranna_members").select("*").eq("email", email).is("revoked_at", null).maybeSingle();
  if (!membership && !membershipError && !ownerAllowed(email)) {
    const { requestTrial } = await import("./trial-requests");
    await requestTrial(user);
    const { data: trial, error: trialError } = await db.from("ranna_trial_requests").select("business_type,status").eq("user_id",user.id).eq("email",email).maybeSingle();
    if (trialError) throw trialError;
    if (trial?.status === "approved") {
      const {error: provisionError}=await db.rpc("ranna_provision_trial_owner",{actor:user.id,actor_email:email,initial_data:emptyWorkspace(trial.business_type)});
      if(provisionError)throw provisionError;
      ({data:membership,error:membershipError}=await db.from("ranna_members").select("*").eq("email",email).is("revoked_at",null).maybeSingle());
    } else if (trial) throw new HttpError(403,"راجع حالة طلب التجربة من صفحة /access. Your trial request is awaiting review or was declined.");
  }
  if (membershipError || !membership || membership.role === "display" || (membership.user_id && membership.user_id !== user.id)) throw new HttpError(403, "Ask the business owner for access. اطلب صلاحية من صاحب النشاط.");
  await requireWorkspaceEnabled(membership.workspace_id);
  if (!membership.user_id) {
    const { error } = await db.from("ranna_members").update({ user_id: user.id }).eq("id", membership.id).is("user_id", null);
    if (error) throw error;
  }
  let permissions:string[]|undefined;
  if(membership.role_ids?.length){
    const {data:roles,error:rolesError}=await db.from("ranna_roles").select("permissions").eq("workspace_id",membership.workspace_id).in("id",membership.role_ids);
    if(rolesError)throw rolesError;
    permissions=[...new Set((roles??[]).flatMap(r=>r.permissions as string[]))];
  }
  return { db, user, role: membership.role as Role, permissions, workspaceId: membership.workspace_id as string, memberId: membership.id as string };
}
export function ticketSecret() { const key = process.env.TICKET_SIGNING_SECRET; if (!key || key.length < 32) throw new Error("CONFIGURATION"); return key; }
export async function publicContext(request: Request) {
  const {access:token} = query(request, accessQuery);
  const claims = verifyTicket(token, ticketSecret());
  if (!claims) throw new HttpError(404, "This ticket link is invalid or expired. رابط التذكرة غير صالح أو منتهي.");
  const {rateLimit}=await import("./rate-limit");
  await rateLimit(request,request.method==="GET"?"ticket-read":"ticket-write",claims.workspace+":"+claims.kind+":"+claims.id,request.method==="GET"?600:60);
  await requireWorkspaceEnabled(claims.workspace);
  return { db: admin(), claims, token };
}
export async function readWorkspace(workspaceId: string) {
  await requireWorkspaceEnabled(workspaceId);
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
    if(!data)throw new HttpError(404,"This ticket is unavailable. التذكرة مش متاحة.");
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
