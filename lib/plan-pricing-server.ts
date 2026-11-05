import 'server-only';
import { admin } from './supabase';
import { defaultPricing, pricingUpdateSchema, type PlanPricing } from './plan-pricing';
export async function readPlanPricing(): Promise<PlanPricing> {
  const { data, error } = await admin().from('ranna_plan_pricing').select('version,starter_price,growth_price,business_price,starter_discount,growth_discount,business_discount,annual_discount').eq('id', true).single();
  // Rolling deployment only: the unchanged public defaults are safe until migration.
  if (error && ['42P01', 'PGRST205'].includes(error.code)) return defaultPricing;
  if (error || !data) throw new Error('PLAN_PRICING_UNAVAILABLE');
  return pricingUpdateSchema.parse(data);
}
