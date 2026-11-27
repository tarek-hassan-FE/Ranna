import { z } from "./validation.ts";

export const policyInput = z.strictObject({
  ar: z.string().trim().min(1).max(4000),
  en: z.string().trim().max(4000),
  assisted: z.boolean(),
});
export const policyAcceptance = z.strictObject({ version: z.string().uuid(), language: z.enum(["ar", "en"]) });
export type PlacePolicy = z.infer<typeof policyInput> & { version: string };
export type PolicyAcceptance = z.infer<typeof policyAcceptance>;
export type PolicyReceipt = PolicyAcceptance & { at: number; source: "guest" | "staff"; by?: string };
export type PolicyVisit = { policyRequired?: boolean; policyReceipt?: PolicyReceipt };

export function acceptPolicy(policy: PlacePolicy | undefined, choice: PolicyAcceptance | undefined, now: number, source: PolicyReceipt["source"]): PolicyReceipt | undefined {
  if (!policy) return;
  if (choice?.version !== policy.version || (choice.language === "en" && !policy.en))
    throw new Error("Read and acknowledge the current center policy. اقرأ وأكّد اطلاعك على سياسة المركز الحالية.");
  if (source === "staff" && !policy.assisted)
    throw new Error("The guest must acknowledge the center policy from their ticket. العميل لازم يأكّد اطلاعه من التذكرة.");
  return { ...choice, at: now, source };
}
