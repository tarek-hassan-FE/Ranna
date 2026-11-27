import { context, body, failure, HttpError, json } from "../../../lib/server";
import { policyInput } from "../../../lib/place-policy";
import { rateLimit } from "../../../lib/rate-limit";

export async function POST(request: Request) {
  try {
    const policy = policyInput.parse(await body(request, 24576));
    const ctx = await context(request);
    if (ctx.role !== "owner") throw new HttpError(403, "Owner access required.");
    await rateLimit(request, "place-policy-write", ctx.user.id, 20);
    const { data, error } = await ctx.db.rpc("ranna_publish_policy", {
      bid: ctx.businessId, actor: ctx.user.id, arabic: policy.ar, english: policy.en, assisted: policy.assisted,
    });
    if (error) {
      if (/Owner access|Business access/.test(error.message)) throw new HttpError(403, "Owner access required.");
      throw error;
    }
    return json({ policy: data });
  } catch (error) { return failure(error, { route: "/api/place-policy" }); }
}
