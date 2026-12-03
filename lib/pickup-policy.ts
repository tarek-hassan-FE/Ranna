import { z } from "./validation.ts";

// Optional plain text the owner or a manager writes for collecting the car (for example "cars left
// after closing are kept until the next morning"). Guests only read it; there is nothing to accept.
// It is separate from the center policy (placePolicy), which guests accept at check-in.
export const pickupPolicySchema = z.strictObject({
  ar: z.string().trim().max(500),
  en: z.string().trim().max(500).default(""),
});
export type PickupPolicy = z.infer<typeof pickupPolicySchema>;
/** The saved policy, or undefined when both texts are empty (nothing is shown). */
export const savedPickupPolicy = (p: PickupPolicy): PickupPolicy | undefined => p.ar || p.en ? { ar: p.ar, en: p.en } : undefined;
/** Text for the guest's language; English falls back to Arabic. */
export const pickupPolicyText = (p: PickupPolicy | undefined, ar: boolean) => p ? (ar ? p.ar || p.en : p.en || p.ar) : "";
