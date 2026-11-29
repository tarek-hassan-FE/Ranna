import { vehiclePickupInstruction } from "./business.ts";
import type { Workspace } from "./model.ts";
import { z } from "./validation.ts";

export const branchHeader = "x-ranna-branch";
export const branchId = z.string().uuid();

export type Branch = { id: string; name: string };

export function memberBranches(businessId: string, role: string, assigned: string[] | null) {
  return role === "owner" ? null : assigned ?? [businessId];
}

export function branchSetupDefaults(business: Workspace["business"]) {
  return {
    pickup: vehiclePickupInstruction,
    menuEnabled: Boolean(business.servicesEnabled && business.services?.items.some(item => item.active)),
    policyPublished: Boolean(business.placePolicy),
  };
}
