import { z } from "../../../../lib/validation.ts";
import { query } from "../../../../lib/http-security";
import { phoneSchema } from "../../../../lib/vehicle";
import { canCommand } from "../../../../lib/access";
import { readGarage } from "../../../../lib/garage";
import { rateLimit } from "../../../../lib/rate-limit";
import { context, json, failure, HttpError } from "../../../../lib/server";
export const dynamic = "force-dynamic";

// Reception types a full mobile number; this returns that one returning guest at this
// branch (name, last car, garage cars) so the form can be prefilled. Exact match only:
// it is not a way to browse the guest list.
export async function GET(request: Request) {
  let monitoringWorkspace: string | undefined;
  try {
    const ctx = await context(request); monitoringWorkspace = ctx.workspaceId;
    const probe = { action: "guest.create", name: "", size: 1, phone: "", carModel: "", plate: "", note: "", reference: "" } as const;
    if (!canCommand(ctx.role, probe, ctx.permissions, true)) throw new HttpError(403, "Check-in access required. محتاج صلاحية تسجيل العملاء.");
    const parsed = phoneSchema.safeParse(query(request, z.strictObject({ phone: z.string().max(40) })).phone);
    if (!parsed.success) throw new HttpError(400, "Enter a full mobile number. اكتب رقم الموبايل كامل.");
    await rateLimit(request, "guest-lookup", ctx.user.id, 60);
    const { data, error } = await ctx.db.from("ranna_guest_profiles").select("name,car_model,plate,visits,customer_id")
      .eq("workspace_id", ctx.workspaceId).eq("phone", parsed.data).maybeSingle();
    if (error) throw error;
    if (!data) return json({ guest: null });
    let cars: { carModel: string; plate: string }[] = [];
    if (data.customer_id) {
      const { data: account, error: accountError } = await ctx.db.from("ranna_customer_accounts").select("vehicles").eq("id", data.customer_id).maybeSingle();
      if (accountError) throw accountError;
      cars = readGarage(account?.vehicles).map(({ carModel, plate }) => ({ carModel, plate }));
    }
    const last = { carModel: data.car_model || "", plate: data.plate || "" };
    if ((last.carModel || last.plate) && !cars.some(c => c.plate && c.plate === last.plate)) cars = [last, ...cars];
    return json({ guest: { name: data.name || "", visits: data.visits as number, cars: cars.slice(0, 6) } });
  } catch (error) { return failure(error, { workspaceId: monitoringWorkspace, route: "/api/guests/lookup" }); }
}
