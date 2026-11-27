import { z } from "../../../lib/validation";
import { query } from "../../../lib/http-security";
import { context, body, failure, HttpError, json } from "../../../lib/server";
import { rateLimit } from "../../../lib/rate-limit";
import { phoneSchema } from "../../../lib/vehicle";
import { washPassSale, washPassAdjustment } from "../../../lib/wash-passes";
import { cairoBoundary } from "../../../lib/cairo-time";

const lookup = z.union([z.strictObject({ phone:phoneSchema }),z.strictObject({ visit:z.string().uuid() })]);
const command = z.discriminatedUnion("action",[washPassSale,washPassAdjustment]);

function passError(error: {message: string; code?: string}) {
  if (/(Membership revoked|Owner access|Business access disabled)/.test(error.message))
    return new HttpError(403,"You cannot manage this wash pass. صلاحية تعديل الاشتراك مش معاك.");
  if (error.code === "23505" || /Request identifier|Choose an available service|Pass cannot be renewed|Pass unavailable|Invalid wash balance/.test(error.message))
    return new HttpError(409,"Check the pass details, available services and remaining balance. راجع بيانات الاشتراك والخدمة والرصيد.");
  return error;
}

export async function GET(request: Request) {
  try {
    const input = query(request,lookup);
    const ctx = await context(request);
    if(ctx.role==="handover") throw new HttpError(403,"You cannot look up wash passes. صلاحية البحث عن الاشتراكات مش معاك.");
    await rateLimit(request,"wash-passes-read",ctx.user.id,150);
    const result = await ctx.db.rpc("ranna_read_wash_passes",{
      wid:ctx.workspaceId, actor:ctx.user.id, mobile:"phone" in input ? input.phone : null,
      visit:"visit" in input ? input.visit : null,
    });
    if (result.error) throw passError(result.error);
    return json({ passes:result.data });
  } catch (error) { return failure(error,{route:"/api/wash-passes"}); }
}

export async function POST(request: Request) {
  try {
    const input = command.parse(await body(request));
    const ctx = await context(request);
    await rateLimit(request,"wash-passes-write",ctx.user.id,60);
    if (input.action === "adjust") {
      const result = await ctx.db.rpc("ranna_adjust_wash_pass", {
        wid:ctx.workspaceId, actor:ctx.user.id, adjustment:input.id, pid:input.period, amount:input.delta, explanation:input.reason,
      });
      if (result.error) throw passError(result.error);
      return json({ saved:true });
    }
    if (input.through < input.start) throw new HttpError(400,"Check the pass dates. راجع تواريخ الاشتراك.");
    const result = await ctx.db.rpc("ranna_sell_wash_pass_receipt", {
      wid:ctx.workspaceId, actor:ctx.user.id, pid:input.id, mobile:input.phone, vehicle_plate:input.plate,
      service:input.serviceId, washes:input.quantity, paid:input.paid,
      start_time:new Date(cairoBoundary(input.start)).toISOString(),
      end_time:new Date(cairoBoundary(input.through,true)+1).toISOString(), previous_period:input.renewedFrom??null,
    });
    if (result.error) throw passError(result.error);
    return json({ id:result.data.id, receipt:result.data });
  } catch (error) { return failure(error,{route:"/api/wash-passes"}); }
}
