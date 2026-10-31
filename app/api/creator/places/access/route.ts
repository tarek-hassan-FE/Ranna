import { z } from "../../../../../lib/validation.ts";
import { creatorContext } from "../../../../../lib/creator";
import { body, failure, HttpError, json } from "../../../../../lib/server";
import { rateLimit } from "../../../../../lib/rate-limit";
export async function POST(request: Request) {
  try {
    const { db, user } = await creatorContext();
    const input = z.strictObject({ workspace: z.string().uuid(), enabled: z.boolean(), version: z.number().int().min(0).max(2147483646) }).parse(await body(request));
    await rateLimit(request, "creator-place-access", user.id, 30);
    const { data, error } = await db.rpc("ranna_set_place_access", { wid: input.workspace, actor: user.id, enabled: input.enabled, expected_version: input.version });
    if (error) {
      if (error.message.includes("Access state changed")) throw new HttpError(409, "حالة المكان اتغيّرت. حدّث القائمة قبل المحاولة تاني.");
      throw error;
    }
    return json(data);
  } catch (error) { return failure(error, { route: "/api/creator/places/access" }); }
}
