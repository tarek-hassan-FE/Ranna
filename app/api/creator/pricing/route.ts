import { creatorContext } from '../../../../lib/creator';
import { body, failure, HttpError, json } from '../../../../lib/server';
import { emptyQuery, query } from '../../../../lib/http-security';
import { pricingUpdateSchema } from '../../../../lib/plan-pricing';
import { rateLimit } from '../../../../lib/rate-limit';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const { db } = await creatorContext();
    query(request, emptyQuery);
    const [current, history] = await Promise.all([
      db.from('ranna_plan_pricing').select('version,starter_price,growth_price,business_price,starter_discount,growth_discount,business_discount,annual_discount').eq('id', true).single(),
      db.from('ranna_plan_pricing_history').select('version,values,changed_at,changed_by').order('version', { ascending: false }).limit(10),
    ]);
    if (current.error) throw current.error;
    if (history.error) throw history.error;
    return json({ pricing: pricingUpdateSchema.parse(current.data), history: history.data });
  } catch (error) { return failure(error, { route: '/api/creator/pricing' }); }
}
export async function POST(request: Request) {
  try {
    const { db, user } = await creatorContext();
    const { version, ...values } = pricingUpdateSchema.parse(await body(request));
    await rateLimit(request, 'creator-pricing', user.id, 30);
    const { data, error } = await db.rpc('ranna_update_plan_pricing', { expected_version: version, new_values: values, actor: user.id });
    if (error) {
      if (error.message.includes('Pricing state changed')) throw new HttpError(409, 'الأسعار اتغيّرت من صفحة تانية. حدّث البيانات وراجعها قبل الحفظ.');
      throw error;
    }
    return json({ pricing: pricingUpdateSchema.parse(data.pricing), change: data.change });
  } catch (error) { return failure(error, { route: '/api/creator/pricing' }); }
}
