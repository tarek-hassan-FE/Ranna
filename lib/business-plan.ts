import "server-only";
import { businessWorkspace } from "./workspace-access";
import { admin } from "./supabase";
import type { BusinessPlan } from "./plans";
import { workspaceForPlan, type PlanAccess } from "./entitlements";

export async function readBusinessPlan(workspaceId: string): Promise<BusinessPlan> {
  const { data, error } = await admin().from("ranna_business_plans")
    .select("selected_plan,billing_cycle,access_mode,trial_started_at,trial_ends_at,paid_until")
    .eq("workspace_id", await businessWorkspace(workspaceId)).single();
  if (error || !data) throw new Error("BUSINESS_PLAN_UNAVAILABLE");
  return data as BusinessPlan;
}

export async function readPlanAccess(workspaceId: string): Promise<PlanAccess> {
  const { data, error } = await admin().rpc("ranna_plan_usage", { wid: workspaceId });
  if (error || !data) throw new Error("BUSINESS_PLAN_UNAVAILABLE");
  const { selected_plan, staffLimit } = data as PlanAccess;
  return { selected_plan, staffLimit };
}

export async function publicPlanWorkspace(workspaceId:string, workspace:import("./model").Workspace) {
  const plan=await readBusinessPlan(workspaceId);
  return workspaceForPlan(workspace, plan.selected_plan);
}
