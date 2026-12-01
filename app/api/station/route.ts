// Paired station phones: no account. A signed httpOnly cookie names the workspace and the
// pairing; every request re-reads the pairing so an unpaired phone stops at once.
import { z } from "../../../lib/validation.ts";
import { body, failure, json, readWorkspace, HttpError } from "../../../lib/server";
import { rateLimit } from "../../../lib/rate-limit";
import { mutate } from "../../../lib/mutations";
import { commandSchema, type Workspace } from "../../../lib/model";
import { liveDevice, phoneCommand, phoneWorkers, phoneWorkspace, shiftEnd, type PhoneSession } from "../../../lib/station-phone";
import { codeHash, pinHash, readSession, sameHash, splitPair, writeSession } from "../../../lib/station-phone-server";
export const dynamic = "force-dynamic";

const pin = z.string().regex(/^\d{4}$/);
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("pair"), pair: z.string().max(120), worker: z.string().max(80).optional(), pin: pin.optional() }),
  z.strictObject({ action: z.literal("worker"), worker: z.string().max(80), pin: pin.optional() }),
  z.strictObject({ action: z.literal("signout") }),
  z.strictObject({ action: z.literal("unpair") }),
  z.strictObject({ action: z.literal("command"), command: commandSchema, requestId: z.string().uuid() }),
]);

function view(s: Workspace, session: PhoneSession) {
  const device = liveDevice(s, session.device);
  if (!device) throw new HttpError(401, "This phone is no longer paired. Ask the manager for a new QR. الموبايل اتفصل؛ اطلب كود جديد من المدير.");
  const worker = s.employees?.find(e => e.id === session.worker && !e.archivedAt);
  return {
    device: { station: device.station, label: device.label, kind: device.kind, expiresAt: device.expiresAt },
    worker: worker ? { id: worker.id, name: worker.name } : undefined,
    needsWorker: !worker && (device.kind === "wall" || phoneWorkers(s).length > 0),
    workspace: phoneWorkspace(s, device),
  };
}
async function signIn(request: Request, s: Workspace, session: PhoneSession, workerId: string, entered?: string, wall = false) {
  const employee = phoneWorkers(s).find(e => e.id === workerId);
  if (!employee) throw new HttpError(404, "Pick your name from the list. اختار اسمك من القائمة.");
  if (employee.pinHash || wall) {
    await rateLimit(request, "station-pin", session.device, 10);
    if (!entered || !sameHash(employee.pinHash, pinHash(employee.id, entered))) throw new HttpError(403, wall && !employee.pinHash ? "Ask the manager to set your PIN first. اطلب من المدير يعمل لك رقم سري." : "Wrong PIN. الرقم السري غلط.");
  }
  return { ...session, worker: employee.id, workerExp: Math.min(session.exp, shiftEnd(s)) };
}

export async function GET() {
  let monitoringWorkspace: string | undefined;
  try {
    const session = await readSession();
    if (!session) throw new HttpError(401, "Scan the station QR to pair this phone. امسح كود المحطة علشان توصّل الموبايل.");
    monitoringWorkspace = session.workspace;
    return json(view((await readWorkspace(session.workspace)).workspace, session));
  } catch (e) { return failure(e, { workspaceId: monitoringWorkspace, route: "/api/station" }); }
}

export async function POST(request: Request) {
  let monitoringWorkspace: string | undefined;
  try {
    const data = input.parse(await body(request));
    if (data.action === "pair") {
      const { workspace, device: id, code } = splitPair(data.pair);
      monitoringWorkspace = workspace;
      await rateLimit(request, "station-pair", id, 20);
      const s = (await readWorkspace(workspace)).workspace, device = liveDevice(s, id);
      if (!device || !sameHash(device.codeHash, codeHash(id, code)) || (device.codeExpiresAt !== undefined && device.codeExpiresAt <= Date.now()))
        throw new HttpError(410, "This QR has expired or was already used. Ask the manager for a new one. الكود انتهى أو اتستخدم؛ اطلب كود جديد.");
      let session: PhoneSession = { workspace, device: id, exp: device.expiresAt };
      // A printed QR hangs where customers can scan it too, so it pairs only with a worker PIN.
      if (device.kind === "wall") {
        if (!data.worker) return json({ needsPin: true, workers: phoneWorkers(s).filter(e => e.pinHash).map(e => ({ id: e.id, name: e.name })) }, 428);
        session = await signIn(request, s, session, data.worker, data.pin, true);
      }
      const saved = await mutate(workspace, { action: "device.pair", id }, crypto.randomUUID(), "device:" + id);
      await writeSession(session);
      return json(view(saved.workspace, session));
    }
    const session = await readSession();
    if (!session) throw new HttpError(401, "Scan the station QR to pair this phone. امسح كود المحطة علشان توصّل الموبايل.");
    monitoringWorkspace = session.workspace;
    await rateLimit(request, "station-write", session.device, 120);
    if (data.action === "unpair") { await writeSession(null); return json({ ok: true }); }
    const s = (await readWorkspace(session.workspace)).workspace;
    const device = liveDevice(s, session.device);
    if (!device) { await writeSession(null); throw new HttpError(401, "This phone is no longer paired. Ask the manager for a new QR. الموبايل اتفصل؛ اطلب كود جديد من المدير."); }
    if (data.action === "signout") { const next = { ...session, worker: undefined, workerExp: undefined }; await writeSession(next); return json(view(s, next)); }
    if (data.action === "worker") { const next = await signIn(request, s, session, data.worker, data.pin, device.kind === "wall"); await writeSession(next); return json(view(s, next)); }
    if (view(s, session).needsWorker) throw new HttpError(403, "Tap your name first. اضغط على اسمك الأول.");
    let command;
    try { command = phoneCommand(s, device, data.command, session.worker); }
    catch (error) { throw new HttpError(403, error instanceof Error ? error.message : "Not allowed."); }
    const saved = await mutate(session.workspace, command, data.requestId, "device:" + device.id);
    return json(view(saved.workspace, session));
  } catch (e) { return failure(e, { workspaceId: monitoringWorkspace, route: "/api/station" }); }
}
