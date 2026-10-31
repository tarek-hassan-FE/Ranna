import { z } from "../../../../lib/validation.ts";
import { query, pageParameter } from "../../../../lib/http-security";
import { creatorContext } from "../../../../lib/creator";
import { body, failure, HttpError, json } from "../../../../lib/server";
import { rateLimit } from "../../../../lib/rate-limit";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const { db } = await creatorContext();
    const p = query(request, z.strictObject({ search: z.string().max(80).default(""), page: pageParameter, demos: z.enum(["0", "1"]).default("0") }));
    const { data, error } = await db.rpc("ranna_creator_places", { search_text: p.search.trim(), page_number: p.page, include_demos: p.demos === "1" });
    if (error) throw error;
    return json(data);
  } catch (error) { return failure(error, { route: "/api/creator/places" }); }
}
export async function POST(request: Request) {
  try {
    const { db, user } = await creatorContext();
    const input = z.strictObject({
      id: z.string().uuid(), workspace: z.string().uuid(), selected_plan: z.enum(["starter", "growth", "business"]),
      billing_cycle: z.enum(["monthly", "annual"]), paid_on: z.iso.date().refine(value => value >= "2000-01-01"),
      previous_payment: z.string().uuid().nullable(), note: z.string().trim().max(300),
    }).parse(await body(request));
    await rateLimit(request, "creator-payment", user.id, 30);
    const { data, error } = await db.rpc("ranna_record_manual_payment", {
      payment_id: input.id, wid: input.workspace, actor: user.id, plan_id: input.selected_plan, cycle: input.billing_cycle,
      payment_date: input.paid_on, previous_payment: input.previous_payment, payment_note: input.note,
    });
    if (error) {
      if (/Payment (state changed|retry mismatch)/.test(error.message)) throw new HttpError(409, "بيانات الدفع أو الباقة اتغيّرت. حدّث القائمة وراجعها قبل تسجيل دفعة جديدة.");
      if (error.message.includes("Invalid payment date")) throw new HttpError(400, "اختار تاريخ دفع صحيح لحد النهارده بتوقيت القاهرة.");
      throw error;
    }
    return json({ payment: data });
  } catch (error) { return failure(error, { route: "/api/creator/places" }); }
}
