import { z } from "./validation.ts";
import { phoneSchema } from "./vehicle.ts";

const date = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
});

export const washPassSale = z.strictObject({
  action: z.literal("sell"), id: z.string().uuid(), phone: phoneSchema,
  plate: z.string().trim().min(1).max(24).refine(value => /[^\s-]/.test(value)),
  serviceId: z.string().uuid(), quantity: z.number().int().min(1).max(100),
  paid: z.number().int().min(1).max(10000000), start: date, through: date,
  renewedFrom: z.string().uuid().optional(),
});
export const washPassAdjustment = z.strictObject({
  action: z.literal("adjust"), id: z.string().uuid(), period: z.string().uuid(),
  delta: z.number().int().min(-100).max(100).refine(value => value !== 0),
  reason: z.string().trim().min(1).max(160),
});
export type WashPassSummary = {
  title:string; remaining:number; endsAt:string;
  state:"reserved"|"redeemed"|"released"; serviceId:string; coveredPrice:number;
};
export type WashPeriod = {
  id:string; phone:string; plate:string; service_id:string; service_title:string;
  remaining:number; quantity:number; price_piasters:number; starts_at:string; expires_at:string;
  uses?:{ workspace_id:string; ticket_id:string; guest_id:string; visit_number:number; branch?:string; staff?:string; closed_staff?:string; staff_actor:string; state:WashPassSummary["state"]; reserved_at:string; closed_at?:string; closed_by?:string }[];
  adjustments?:{ id:string; delta:number; reason:string; staff?:string; created_at:string; workspace_id:string; staff_actor:string }[];
};

export type WashPassReceipt = Pick<WashPeriod,"id"|"plate"|"service_title"|"quantity"|"price_piasters"|"starts_at"|"expires_at">;

export type VisitCoverage = Pick<WashPassSummary, "coveredPrice" | "state">;

/**
 * What the customer pays at handover, in piastres: the quoted services minus what a wash pass covers.
 * undefined = nothing to collect (no quote, or fully covered). null = a loyalty reward was used, or a pass
 * whose coverage could not be read, so staff must check before collecting.
 */
export function amountDue(visit: { washPassId?: string; loyaltyRedeem?: unknown; services?: { items: unknown[]; total: number } }, coverage?: VisitCoverage): number | null | undefined {
  if (!visit.services?.items.length || visit.services.total <= 0) return undefined;
  if (visit.loyaltyRedeem || visit.washPassId && !coverage) return null;
  return Math.max(0, visit.services.total - (coverage && coverage.state !== "released" ? coverage.coveredPrice : 0)) || undefined;
}

