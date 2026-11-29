import "server-only";
import { admin } from "./supabase";
import { HttpError } from "./http-security";

// No process cache: existing sessions and signed links must observe suspension.
export async function businessWorkspace(workspaceId: string): Promise<string> {
  const { data, error } = await admin().rpc("ranna_business_workspace", { wid: workspaceId });
  if (error) throw error;
  if (!data) throw new HttpError(404, "Workspace not found.");
  return data as string;
}

export async function workspaceEnabled(workspaceId: string, businessId?: string) {
  const id = businessId ?? await businessWorkspace(workspaceId);
  const { data, error } = await admin().from("ranna_business_plans").select("access_enabled").eq("workspace_id", id).single();
  if (error || !data) throw new Error("BUSINESS_ACCESS_UNAVAILABLE");
  return data.access_enabled === true;
}
export async function requireWorkspaceEnabled(workspaceId: string, businessId?: string) {
  if (!await workspaceEnabled(workspaceId, businessId)) throw new HttpError(403, "This place is deactivated. Contact Ranna. المكان متوقف حاليًا. تواصل مع رنّة.");
}
