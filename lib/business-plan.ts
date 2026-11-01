import "server-only";
import { admin } from "./supabase";
import type { BusinessPlan } from "./plans";

export async function readBusinessPlan(workspaceId: string): Promise<BusinessPlan> {
  const { data, error } = await admin().from("ranna_business_plans")
    .select("selected_plan,billing_cycle,access_mode,trial_started_at,trial_ends_at")
    .eq("workspace_id", workspaceId).single();
  if (error || !data) throw new Error("BUSINESS_PLAN_UNAVAILABLE");
  return data as BusinessPlan;
}

export async function readPlanAccess(workspaceId: string) {
  const { data, error } = await admin().rpc("ranna_plan_usage", { wid: workspaceId });
  if (error || !data) throw new Error("BUSINESS_PLAN_UNAVAILABLE");
  return data as import("./entitlements").PlanAccess;
}

export async function publicPlanWorkspace(workspaceId:string, workspace:import("./model").Workspace) {
  const plan=await readBusinessPlan(workspaceId);
  return plan.selected_plan==="starter"?{...workspace,employees:[],business:{...workspace.business,loyalty:false,loyaltyEnrollmentEnabled:false,promotion:undefined}}:workspace;
}
