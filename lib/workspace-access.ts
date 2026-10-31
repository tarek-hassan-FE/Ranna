import "server-only";
import { admin } from "./supabase";
import { HttpError } from "./http-security";

// No process cache: existing sessions and signed links must observe suspension.
export async function workspaceEnabled(workspaceId: string) {
  const { data, error } = await admin().from("ranna_business_plans").select("access_enabled").eq("workspace_id", workspaceId).single();
  if (error || !data) throw new Error("BUSINESS_ACCESS_UNAVAILABLE");
  return data.access_enabled === true;
}
export async function requireWorkspaceEnabled(workspaceId: string) {
  if (!await workspaceEnabled(workspaceId)) throw new HttpError(403, "This place is deactivated. Contact Ranna. المكان متوقف حاليًا. تواصل مع رنّة.");
}
