import { z } from "../../../../../lib/validation";
import { creatorContext } from "../../../../../lib/creator";
import { body, failure, HttpError, json } from "../../../../../lib/server";
import { rateLimit } from "../../../../../lib/rate-limit";
export async function POST(request: Request) {
  try {
    const { db, user } = await creatorContext();
    const input = z.strictObject({ workspace: z.string().uuid(), id: z.string().uuid(), decision: z.enum(["approved", "rejected"]) }).parse(await body(request));
    await rateLimit(request, "creator-plan-review", user.id, 30);
    const { data, error } = await db.rpc("ranna_review_plan_change", { request_id: input.id, wid: input.workspace, actor: user.id, decision: input.decision });
    if (error) {
      if (error.message.includes("Plan request changed")) throw new HttpError(409, "طلب الباقة اتغيّر أو اتراجع بالفعل. حدّث القائمة وراجعه تاني.");
      throw error;
    }
    return json({ request: data });
  } catch (error) { return failure(error, { route: "/api/creator/places/plan" }); }
}
