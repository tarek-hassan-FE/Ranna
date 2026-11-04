import { plans, hasPlanFeature, type PlanId, type PlanFeature } from "./plans.ts";
import type { Command, Workspace } from "./model.ts";
export type PlanAccess = { selected_plan: PlanId; used: number; limit: number; staffLimit: number; period: string; resetsAt: string; premium: boolean }; // Legacy RPC field; authorization uses selected_plan + hasPlanFeature.
export function commandFeature(command: Command): PlanFeature | undefined {
  if (command.action === "feature.toggle" && command.enabled && ["assignment", "loyalty", "promotions", "services"].includes(command.feature)) return command.feature as PlanFeature;
  if (/^(employee|shift|rotation)\./.test(command.action) || (command.action === "guest.start" && command.employeeId)) return "assignment";
  if (command.action.startsWith("member.") || ["visit.redeem", "loyalty.void", "loyalty.configure"].includes(command.action) || (command.action === "module.toggle" && command.module === "loyalty" && command.enabled)) return "loyalty";
  if (command.action === "services.configure") return "services";
  if (command.action === "promotions.configure") return "promotions";
}
export const planAllows = (access: Pick<PlanAccess, "selected_plan"> | undefined, feature: PlanFeature) => hasPlanFeature(access?.selected_plan, feature);
// Runtime view only: a downgrade pauses premium features without deleting settings, balances or history.
export function workspaceForPlan(workspace: Workspace, plan: unknown): Workspace {
  const assignment = hasPlanFeature(plan, "assignment"), loyalty = hasPlanFeature(plan, "loyalty"), promotions = hasPlanFeature(plan, "promotions");
  return {...workspace, employees: assignment ? workspace.employees : [], shifts: assignment ? workspace.shifts : [],
    business: {...workspace.business, servicesEnabled:hasPlanFeature(plan,"services") && workspace.business.servicesEnabled, services:hasPlanFeature(plan,"services") ? workspace.business.services : undefined, assignmentEnabled: assignment ? workspace.business.assignmentEnabled : false,
      loyalty: loyalty && workspace.business.loyalty,
      loyaltyEnrollmentEnabled: loyalty ? workspace.business.loyaltyEnrollmentEnabled : false,
      promotions: promotions ? workspace.business.promotions : undefined,
      promotionsEnabled: promotions ? workspace.business.promotionsEnabled : false}};
}
// Persist the saved premium configuration after running core operations through the runtime view.
export function preservePlanData(next: Workspace, saved: Workspace, plan: unknown, command: Command): Workspace {
  if (!hasPlanFeature(plan, "assignment")) {
    next.employees = saved.employees; next.shifts = saved.shifts;
    if (!(command.action === "feature.toggle" && command.feature === "assignment")) next.business.assignmentEnabled = saved.business.assignmentEnabled;
  }
  if (!hasPlanFeature(plan, "loyalty")) {
    next.business.loyaltyEnrollmentEnabled = saved.business.loyaltyEnrollmentEnabled;
    if (!(command.action === "feature.toggle" && command.feature === "loyalty") && !(command.action === "module.toggle" && command.module === "loyalty")) next.business.loyalty = saved.business.loyalty;
  }
  if (!hasPlanFeature(plan, "promotions")) {
    next.business.promotions = saved.business.promotions;
    next.business.promotionsEnabled = command.action === "feature.toggle" && command.feature === "promotions"
      ? false : saved.business.promotionsEnabled;
  }
  if (!hasPlanFeature(plan,"services")) {
    next.business.services=saved.business.services;
    if (!(command.action==="feature.toggle" && command.feature==="services")) next.business.servicesEnabled=saved.business.servicesEnabled;
  }
  return next;
}
export const allowance = (id: PlanId) => plans.find(p => p.id === id)!;
export const usageWarning = (access: PlanAccess) => access.used >= access.limit ? "limit" : access.used >= Math.ceil(access.limit * .8) ? "near" : null;
