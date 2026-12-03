import { z } from "../../../../lib/validation.ts";
import { query } from "../../../../lib/http-security";
import { phoneSchema } from "../../../../lib/vehicle";
import { plateSearchable } from "../../../../lib/plate";
import { canCommand } from "../../../../lib/access";
import { guestLookup, plateLookup } from "../../../../lib/guest-lookup";
import { rateLimit } from "../../../../lib/rate-limit";
import { context, json, failure, HttpError } from "../../../../lib/server";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let monitoringWorkspace: string | undefined;
  try {
    const ctx = await context(request); monitoringWorkspace = ctx.workspaceId;
    const probe = { action: "guest.create", name: "", size: 1, phone: "", carModel: "", plate: "", note: "", reference: "" } as const;
    if (!canCommand(ctx.role, probe, ctx.permissions, true)) throw new HttpError(403, "Check-in access required. محتاج صلاحية تسجيل العملاء.");
    const search = query(request, z.union([z.strictObject({ phone: z.string().max(40) }), z.strictObject({ plate: z.string().max(24) })]));
    if ("plate" in search) {
      if (!plateSearchable(search.plate)) return json({ car: null });
      await rateLimit(request, "plate-lookup", ctx.user.id, 60);
      return json({ car: await plateLookup(ctx.workspaceId, search.plate) });
    }
    const parsed = phoneSchema.safeParse(search.phone);
    if (!parsed.success) throw new HttpError(400, "Enter a full mobile number. اكتب رقم الموبايل كامل.");
    await rateLimit(request, "guest-lookup", ctx.user.id, 60);
    return json(await guestLookup(ctx.workspaceId, parsed.data));
  } catch (error) { return failure(error, { workspaceId: monitoringWorkspace, route: "/api/guests/lookup" }); }
}
