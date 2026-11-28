import { z } from "./validation.ts";

export const setupQuestion = z.enum([
  "pricing", "service-name", "service-price", "team", "staff-email", "policy", "policy-text", "review",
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
