// Managers create station QR codes and worker PINs. Codes and PINs are hashed here, so the
// plain values exist only in this response and never in the workspace snapshot.
import { z } from "../../../lib/validation.ts";
import { body, context, failure, json, readWorkspace, HttpError } from "../../../lib/server";
import { rateLimit } from "../../../lib/rate-limit";
import { mutate } from "../../../lib/mutations";
import { staffWorkspace } from "../../../lib/access";
import { allStations, stationName } from "../../../lib/stations";
import { pairingEnd } from "../../../lib/station-phone";
import { codeHash, newCode, openPassword, passwordHash, pinHash, sealPassword } from "../../../lib/station-phone-server";
export const dynamic = "force-dynamic";

const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), station: z.string().max(40), kind: z.enum(["phone", "wall"]), until: z.enum(["shift", "7", "30"]), label: z.string().trim().max(40).optional() }),
  z.strictObject({ action: z.literal("reveal") }),
  z.strictObject({ action: z.literal("password"), station: z.string().max(40), password: z.string().min(6).max(64) }),
  z.strictObject({ action: z.literal("pin"), employee: z.string().max(80), pin: z.string().regex(/^\d{4}$/).nullable() }),
]);

export async function POST(request: Request) {
  let monitoringWorkspace: string | undefined;
  try {
    const data = input.parse(await body(request));
    const ctx = await context(request); monitoringWorkspace = ctx.workspaceId;
    if (ctx.role !== "owner" && ctx.role !== "admin") throw new HttpError(403, "Only managers can pair station phones. ربط موبايلات المحطات للمدير بس.");
    await rateLimit(request, "station-qr", ctx.user.id, 30);
    if (data.action === "reveal") {
      const s = (await readWorkspace(ctx.workspaceId)).workspace;
      return json({ passwords: Object.fromEntries(Object.keys(s.stationPasswords ?? {}).flatMap(id => { const p = openPassword(id, s.stationSealed?.[id]); return p ? [[id, p]] : []; })) });
    }
    if (data.action === "password") {
      const saved = await mutate(ctx.workspaceId, { action: "station.password", station: data.station, passwordHash: passwordHash(data.station, data.password), sealed: sealPassword(data.station, data.password) }, crypto.randomUUID(), ctx.user.id);
      return json({ workspace: staffWorkspace(saved.workspace, ctx.role), version: saved.version });
    }
    if (data.action === "pin") {
      const saved = await mutate(ctx.workspaceId, { action: "employee.pin", id: data.employee, pinHash: data.pin ? pinHash(data.employee, data.pin) : null }, crypto.randomUUID(), ctx.user.id);
      return json({ workspace: staffWorkspace(saved.workspace, ctx.role), version: saved.version });
    }
    const s = (await readWorkspace(ctx.workspaceId)).workspace;
    if (!allStations(s).some(x => x.id === data.station)) throw new HttpError(404, "Station not found. المحطة مش موجودة.");
    const stationHash = s.stationPasswords?.[data.station];
    if (!stationHash) throw new HttpError(400, "Set this station's password first. اكتب كلمة سر المحطة الأول.");
    const id = crypto.randomUUID(), code = newCode(), now = Date.now(), expiresAt = pairingEnd(s, data.until, now);
    const label = data.label || stationName(s, data.station, "ar") + (data.kind === "wall" ? " · مطبوع" : "");
    const saved = await mutate(ctx.workspaceId, {
      action: "device.create", id, station: data.station, label, kind: data.kind, expiresAt, codeHash: codeHash(id, code), codeExpiresAt: expiresAt, passwordHash: stationHash,
    }, crypto.randomUUID(), ctx.user.id);
    const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
    return json({ url: `${origin}/station#pair=${ctx.workspaceId}.${id}.${code}`, id, workspace: staffWorkspace(saved.workspace, ctx.role), version: saved.version });
  } catch (e) { return failure(e, { workspaceId: monitoringWorkspace, route: "/api/station-qr" }); }
}
