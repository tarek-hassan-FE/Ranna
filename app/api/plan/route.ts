import { z } from "../../../lib/validation";
import { body, context, failure, HttpError, json } from "../../../lib/server";
import { emptyQuery, query } from "../../../lib/http-security";
import { rateLimit } from "../../../lib/rate-limit";
import { readBusinessPlan } from "../../../lib/business-plan";
export const dynamic = "force-dynamic";

async function ownerPlan(db: Awaited<ReturnType<typeof context>>["db"], workspaceId: string) {
  const [plan, latest] = await Promise.all([
    readBusinessPlan(workspaceId),
    db.from("ranna_plan_requests").select("id,selected_plan,billing_cycle,status,requested_at").eq("workspace_id", workspaceId).order("requested_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (latest.error) throw latest.error;
  return { ...plan, change_request: latest.data };
}

export async function GET(request: Request) {
  try {
    query(request, emptyQuery);
    const ctx = await context(request);
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    return json({ plan: await ownerPlan(ctx.db, ctx.businessId) });
  } catch (error) { return failure(error, { route: "/api/plan" }); }
}

export async function POST(request: Request) {
  try {
    const input = z.strictObject({ id: z.string().uuid(), selected_plan: z.enum(["starter", "growth", "business"]), billing_cycle: z.enum(["monthly", "annual"]) }).parse(await body(request));
    const ctx = await context(request);
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    await rateLimit(request, "plan-preference", ctx.user.id, 20);
    const { error } = await ctx.db.rpc("ranna_request_plan_change", {
      request_id: input.id, wid: ctx.businessId, actor: ctx.user.id, plan_id: input.selected_plan, cycle: input.billing_cycle,
    });
    if (error) {
      if (/Plan (request|already)/.test(error.message)) throw new HttpError(409, "Plan request changed or already pending. Refresh your plan before trying again. / حدّث الباقة وراجع الطلب الحالي قبل المحاولة تاني.");
      if (error.message.includes("Owner access required")) throw new HttpError(403, "Owner access required.");
      throw error;
    }
    return json({ plan: await ownerPlan(ctx.db, ctx.businessId) });
  } catch (error) { return failure(error, { route: "/api/plan" }); }
}
