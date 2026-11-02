import { plans, type PlanId } from "./plans.ts";
import type { Command } from "./model.ts";
export type PlanAccess = { selected_plan: PlanId; used: number; limit: number; staffLimit: number; period: string; resetsAt: string; premium: boolean };
export function premiumAction(command: Command) {
  return (command.action==="feature.toggle" && command.enabled && ["assignment","loyalty","promotions"].includes(command.feature)) || command.action.startsWith("employee.") || command.action.startsWith("shift.") || command.action.startsWith("rotation.") || command.action.startsWith("member.") || command.action === "guest.member" || (command.action === "ticket.create" && Boolean(command.memberId)) || command.action === "loyalty.configure" || command.action === "promotion.configure" || (command.action === "module.toggle" && command.module === "loyalty" && command.enabled);
}
// Starter keeps a saved roster for upgrades, but service must not depend on it.
export const rosterForPlan = <T extends {employees?: unknown[]}>(workspace: T, premium: boolean): T => premium || !workspace.employees?.length ? workspace : {...workspace, employees: []};
export const allowance = (id: PlanId) => plans.find(p => p.id === id)!;
export const usageWarning = (access: PlanAccess) => access.used >= access.limit ? "limit" : access.used >= Math.ceil(access.limit * .8) ? "near" : null;
