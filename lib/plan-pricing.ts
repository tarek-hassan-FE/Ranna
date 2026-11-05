import { z } from './validation.ts';
import { type BillingCycle, type PlanId } from './plans.ts';
const price = z.number().int().min(1).max(1000000);
const discount = z.number().int().min(0).max(100);
export const pricingValuesSchema = z.strictObject({
  starter_price: price, growth_price: price, business_price: price,
  starter_discount: discount, growth_discount: discount, business_discount: discount,
  annual_discount: discount,
});
export const pricingUpdateSchema = pricingValuesSchema.extend({ version: z.number().int().nonnegative().max(2147483646) });
export type PricingValues = z.infer<typeof pricingValuesSchema>;
export type PlanPricing = PricingValues & { version: number };
export const defaultPricing: PlanPricing = {
  starter_price: 799, growth_price: 1499, business_price: 2499,
  starter_discount: 0, growth_discount: 0, business_discount: 0, annual_discount: 10, version: 0,
};
// One rounding step to whole EGP. Annual and public plan discounts compound.
export function planQuote(pricing: PlanPricing, plan: PlanId, cycle: BillingCycle) {
  const base = pricing[`${plan}_price`] * (cycle === 'annual' ? 12 : 1);
  const discount = pricing[`${plan}_discount`];
  const annual = cycle === 'annual' ? pricing.annual_discount : 0;
  return { base, amount: Math.round(base * (100 - discount) * (100 - annual) / 10000), discount, annual };
}
