import { z } from "../../../lib/validation";
import { body, context, failure, HttpError, json } from "../../../lib/server";
import { emptyQuery, query } from "../../../lib/http-security";
import { rateLimit } from "../../../lib/rate-limit";
import { readBusinessPlan } from "../../../lib/business-plan";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    query(request, emptyQuery);
    const ctx = await context();
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    return json({ plan: await readBusinessPlan(ctx.workspaceId) });
  } catch (error) { return failure(error, { route: "/api/plan" }); }
}

export async function POST(request: Request) {
  try {
    const input = z.strictObject({ selected_plan: z.enum(["starter", "growth", "business"]), billing_cycle: z.enum(["monthly", "annual"]) }).parse(await body(request));
    const ctx = await context();
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    await rateLimit(request, "plan-preference", ctx.user.id, 20);
    // Preference only: never accepts payment/access/trial dates from a browser.
    const { error } = await ctx.db.from("ranna_business_plans").update(input).eq("workspace_id", ctx.workspaceId);
    if (error) throw error;
    return json({ plan: await readBusinessPlan(ctx.workspaceId) });
  } catch (error) { return failure(error, { route: "/api/plan" }); }
}
