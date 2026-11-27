import { readPlanAccess } from "../../../lib/business-plan";
import { workspaceForPlan } from "../../../lib/entitlements";
import { branchId, branchSetupDefaults } from "../../../lib/branches";
import { mapUrlSchema } from "../../../lib/vehicle";
import { z } from "../../../lib/validation";
import { body, context, failure, HttpError, json, readWorkspace } from "../../../lib/server";
import { rateLimit } from "../../../lib/rate-limit";
import { emptyQuery, query } from "../../../lib/http-security";

const branchInput = z.strictObject({
  id: branchId,
  name: z.string().trim().min(1).max(70),
  mapUrl: mapUrlSchema,
});

export async function GET(request: Request) {
  try {
    query(request, emptyQuery);
    const ctx = await context(request);
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    await rateLimit(request, "branches-read", ctx.user.id, 45);
    const [{workspace},plan] = await Promise.all([readWorkspace(ctx.businessId),readPlanAccess(ctx.businessId)]);
    return json(branchSetupDefaults(workspaceForPlan(workspace,plan.selected_plan).business));
  } catch (error) { return failure(error, { route: "/api/branches" }); }
}

export async function POST(request: Request) {
  try {
    const input = branchInput.parse(await body(request));
    const ctx = await context(request);
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    await rateLimit(request, "branches-write", ctx.user.id, 20);
    const { data, error } = await ctx.db.rpc("ranna_create_branch", {
      bid: ctx.businessId, wid: input.id, actor: ctx.user.id, location: input.name, map_url: input.mapUrl,
    });
    if (error) {
      if (error.message.includes("Branch already exists"))
        throw new HttpError(409, "A branch with this name already exists. فيه فرع بالاسم ده بالفعل.");
      if (error.message.includes("Set up a vehicle business"))
        throw new HttpError(409, "Finish setting up your car wash first. كمّل إعداد مركز الغسيل الأول.");
      if (/Owner access|Business access/.test(error.message)) throw new HttpError(403, "Owner access required.");
      throw error;
    }
    return json({ id: data });
  } catch (error) { return failure(error, { route: "/api/branches" }); }
}
