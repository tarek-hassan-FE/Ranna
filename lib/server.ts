import "server-only";
import {requireWorkspaceEnabled} from "./workspace-access";
import {recordIncident} from "./monitoring";
import { z } from "./validation.ts";
import { admin, authClient } from "./supabase";
import { emptyWorkspace, signTicket, verifyTicket, type Role } from "./access";
import type { Workspace } from "./model";
import { branchHeader, branchId, memberBranches, type Branch } from "./branches";
import { validPlan } from "./plans";
import type { VisitCoverage } from "./wash-passes";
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
  return JSON.parse((await readBodyBytes(request,maxBytes)).toString("utf8"));
}
export async function readBodyBytes(request:Request,maxBytes:number) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new HttpError(413, "Request too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing request body.");
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.length;
    if (length > maxBytes) { await reader.cancel(); throw new HttpError(413, "Request too large."); }
    chunks.push(value);
  }
  return Buffer.concat(chunks,length);
}
export function ownerAllowed(email: string) {
  return (process.env.OWNER_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).includes(email.toLowerCase());
}
export async function context(request?: Request, branchOverride?: string) {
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
  const businessId = membership.workspace_id as string;
  const scope = memberBranches(businessId, membership.role, membership.branch_ids);
  const branch = branchOverride ?? request?.headers.get(branchHeader);
  const workspaceId = branch == null ? (scope?.[0] ?? businessId) : branchId.parse(branch);
  if (scope && !scope.includes(workspaceId)) throw new HttpError(403, "You do not have access to this branch. الفرع ده مش ضمن صلاحياتك.");
  if (workspaceId !== businessId) {
    const { data: found, error: branchError } = await db.from("ranna_workspaces").select("id")
      .eq("id", workspaceId).eq("business_workspace_id", businessId).maybeSingle();
    if (branchError) throw branchError;
    if (!found) throw new HttpError(403, "You do not have access to this branch. الفرع ده مش ضمن صلاحياتك.");
  }
  await requireWorkspaceEnabled(workspaceId, businessId);
  if (!membership.user_id) {
    const { data: bound, error } = await db.rpc("ranna_update_branch_membership", {
      bid:businessId, mid:membership.id, actor:user.id, member_email:email,
    });
    if (error) throw error;
    if (!bound) throw new HttpError(403,"Your team access changed. Sign in again. صلاحيتك اتغيّرت؛ سجّل الدخول تاني.");
  }
  let permissions:string[]|undefined;
  if(membership.role_ids?.length){
    const {data:roles,error:rolesError}=await db.from("ranna_roles").select("permissions").eq("workspace_id",membership.workspace_id).in("id",membership.role_ids);
    if(rolesError)throw rolesError;
    permissions=[...new Set((roles??[]).flatMap(r=>r.permissions as string[]))];
  }
  return { db, user, role: membership.role as Role, permissions, workspaceId, businessId, branchScope: scope, memberId: membership.id as string };
}
export async function listBranches(ctx: Awaited<ReturnType<typeof context>>): Promise<Branch[]> {
  let branches = ctx.db.from("ranna_workspaces").select("id,name:data->business->>branch")
    .or(`id.eq.${ctx.businessId},business_workspace_id.eq.${ctx.businessId}`).order("created_at").order("id");
  if (ctx.branchScope) branches = branches.in("id", ctx.branchScope);
  const { data, error } = await branches;
  if (error) throw error;
  return (data ?? []).map(({ id, name }) => ({ id, name: name ?? "" }));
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
/** Wash-pass coverage of the active visits, by ticket id. */
export async function visitCoverage(workspaceId: string, workspace: Workspace): Promise<Record<string, VisitCoverage>> {
  const covered = workspace.tickets
    .filter(ticket => ticket.washPassId && (ticket.status === "preparing" || ticket.status === "ready"))
    .map(ticket => ticket.id);
  if (!covered.length) return {};
  const { data, error } = await admin().from("ranna_wash_uses")
    .select("ticket_id,covered_piasters,state")
    .eq("workspace_id", workspaceId)
    .in("ticket_id", covered);
  // Keep successful writes usable if the read fails. The staff view treats missing
  // coverage as unknown and never presents the full price as payable.
  if (error) return {};
  return Object.fromEntries(data.map(row => [row.ticket_id, { coveredPrice: row.covered_piasters, state: row.state }]));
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
