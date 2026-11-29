import { paymentSchema } from "./payment.ts";
import { z } from "./validation.ts";

export const setupQuestion = z.enum([
  "pricing", "service-name", "service-price", "team", "staff-email", "policy", "policy-text", "review", "pickup", "duration", "payment",
]);

export const setupAnswers = z.strictObject({
  pricing: z.enum(["ranna", "counter"]).optional(),
  serviceName: z.string().trim().min(1).max(80).optional(),
  servicePrice: z.number().int().min(1).max(10000000).optional(),
  serviceId: z.string().uuid().optional(),
  staffing: z.enum(["owner", "team"]).optional(),
  staffEmail: z.string().trim().email().max(254).transform(value => value.toLowerCase()).optional(),
  policyRequired: z.boolean().optional(),
  policyText: z.string().trim().min(1).max(4000).optional(),
});

export type SetupQuestion = z.infer<typeof setupQuestion>;
export type SetupAnswers = z.infer<typeof setupAnswers>;

const pickupChoice = z.enum(["reception", "service", "designated", "none"]);
const pickupPreference = z.strictObject({
  choice: pickupChoice,
  location: z.string().trim().max(100).optional(),
}).refine(value => value.choice !== "designated" || Boolean(value.location));

export const setupPreferences = z.strictObject({
  pickup: pickupPreference.optional(),
  operations: z.strictObject({
    serviceMinutes: z.number().int().min(1).max(240),
    stalledMinutes: z.number().int().min(5).max(480),
    pickupMinutes: z.number().int().min(5).max(240),
  }).optional(),
  payment: paymentSchema.refine(value => value.enabled && Boolean(value.instructions)).optional(),
});

export type SetupPreferences = z.infer<typeof setupPreferences>;
export type PickupChoice = z.infer<typeof pickupChoice>;

export function setupPickupInstruction(pickup: NonNullable<SetupPreferences["pickup"]>) {
  switch (pickup.choice) {
    case "reception": return "Collect at reception · الاستلام من الاستقبال";
    case "service": return "Collect at the service area · الاستلام من منطقة الخدمة";
    case "designated": return pickup.location!;
    case "none": return "Ask the team where to collect · اسأل الفريق هتستلم منين";
  }
}
