import { z } from "./validation.ts";

// Owner-provided guidance only: Ranna never handles amounts, card data or payment confirmation.
const httpsLink = z.string().trim().max(500).refine(v => { if (!v) return true; try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; } }, "Use a valid HTTPS link.");
export const paymentSchema = z.strictObject({ enabled: z.boolean(), instructions: z.string().trim().max(400), url: httpsLink })
  .refine(p => !p.enabled || Boolean(p.instructions || p.url), "Add payment instructions or an InstaPay link before showing them.");
export type PaymentInstructions = z.infer<typeof paymentSchema>;

// Instructions appear only once the work is finished: ready for pickup or handed over.
export const paymentStatuses = ["ready", "collected", "completed"] as const;
export const paymentVisible = (status: string) => (paymentStatuses as readonly string[]).includes(status);
export function activePayment(payment: PaymentInstructions | undefined, status: string) {
  return payment?.enabled && (payment.instructions || payment.url) && paymentVisible(status) ? payment : undefined;
}
export function isInstapayLink(url: string) {
  try { const host = new URL(url).hostname.toLowerCase(); return host === "ipn.eg" || host.endsWith(".ipn.eg") || host.includes("instapay"); } catch { return false; }
}
