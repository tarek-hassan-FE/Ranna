import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "./validation.ts";
import { ticketSecret, HttpError } from "./server";
import type { PhoneSession } from "./station-phone";

// Station phones hold one signed, httpOnly cookie scoped to /api/station.
export const phoneCookie = "ranna_station";
const sessionSchema = z.strictObject({ workspace: z.string().uuid(), device: z.string().uuid(), exp: z.number().int(), worker: z.string().max(80).optional(), workerExp: z.number().int().optional() });
const mac = (scope: string, value: string) => createHmac("sha256", ticketSecret()).update(scope + "\0" + value).digest();

export function signSession(session: PhoneSession) {
  const payload = Buffer.from(JSON.stringify(sessionSchema.parse(session))).toString("base64url");
  return payload + "." + mac("ranna-station-v1", payload).toString("base64url");
}
export function verifySession(token: string | undefined, now = Date.now()): PhoneSession | null {
  try {
    if (!token || token.length > 1024) return null;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const expected = mac("ranna-station-v1", payload), actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const session = sessionSchema.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
    if (session.exp <= now) return null;
    if (session.workerExp !== undefined && session.workerExp <= now) { delete session.worker; delete session.workerExp; }
    return session;
  } catch { return null; }
}
/** Pairing codes and worker PINs are stored only as keyed hashes (43 base64url characters). */
export const codeHash = (device: string, code: string) => mac("ranna-station-pair", device + ":" + code).toString("base64url");
export const pinHash = (employee: string, pin: string) => mac("ranna-station-pin", employee + ":" + pin).toString("base64url");
export const passwordHash = (device: string, password: string) => mac("ranna-station-password", device + ":" + password).toString("base64url");
/** Managers may view a station password, so it is also kept encrypted (AES-GCM, server key). Never sent to browsers except by the manager-only reveal route. */
const sealKey = () => mac("ranna-station-seal-key", "v1");
export function sealPassword(station: string, password: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", sealKey(), iv);
  cipher.setAAD(Buffer.from(station));
  const data = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}
export function openPassword(station: string, sealed: string | undefined) {
  try {
    if (!sealed) return undefined;
    const raw = Buffer.from(sealed, "base64url"), decipher = createDecipheriv("aes-256-gcm", sealKey(), raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(station)); decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch { return undefined; }
}
export const sameHash = (a: string | undefined, b: string) => Boolean(a) && a!.length === b.length && timingSafeEqual(Buffer.from(a!), Buffer.from(b));
export const newCode = () => randomBytes(18).toString("base64url");

export async function readSession() {
  return verifySession((await cookies()).get(phoneCookie)?.value);
}
export async function writeSession(session: PhoneSession | null) {
  const jar = await cookies(), site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!session) { jar.delete({ name: phoneCookie, path: "/api/station" }); return; }
  jar.set(phoneCookie, signSession(session), {
    httpOnly: true, secure: !site || new URL(site).protocol === "https:", sameSite: "strict", path: "/api/station",
    maxAge: Math.max(60, Math.floor((session.exp - Date.now()) / 1000)),
  });
}
// QR value: <workspace>.<phone pairing>.<code>
export const pairParam = z.string().regex(/^[0-9a-f-]{36}\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{24}$/);
export function splitPair(value: string) {
  const [workspace, device, code] = pairParam.parse(value).split(".");
  if (!z.string().uuid().safeParse(workspace).success || !z.string().uuid().safeParse(device).success) throw new HttpError(400, "Invalid QR code. الكود مش صحيح.");
  return { workspace, device, code };
}
