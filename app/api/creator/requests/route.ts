import { z } from "../../../../lib/validation.ts";
import { query, pageParameter } from "../../../../lib/http-security";
import { creatorContext } from "../../../../lib/creator";
import { body, failure, HttpError, json } from "../../../../lib/server";
import { rateLimit } from "../../../../lib/rate-limit";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const { db } = await creatorContext();
    const p = query(request,z.strictObject({status:z.enum(["all","pending","approved","rejected"]).default("pending"),page:pageParameter,search:z.string().max(80).default("")}));
    const { data,error } = await db.rpc("ranna_list_trial_requests",{state_filter:p.status,page_number:p.page,search_text:p.search.trim()});
    if(error)throw error;
    return json(data);
  } catch(e) { return failure(e,{route:"/api/creator/requests"}); }
}
export async function POST(request: Request) {
  try {
    const {db,user} = await creatorContext();
    const input = z.strictObject({id:z.string().uuid(),decision:z.enum(["approved","rejected"])}).parse(await body(request));
    await rateLimit(request,"creator-trial-review",user.id,30);
    const {data,error}=await db.rpc("ranna_review_trial",{request_id:input.id,reviewer:user.id,decision:input.decision});
    if(error){if(error.message.includes("Confirm email"))throw new HttpError(409,"صاحب الطلب لازم يأكد إيميله الأول.");if(error.message.includes("already has membership"))throw new HttpError(409,"الإيميل مرتبط بنشاط بالفعل. راجع حسابه قبل الموافقة.");throw error;}
    if(!data)throw new HttpError(409,"الطلب اتراجع بالفعل. حدّث الصفحة عشان تشوف آخر حالة.");
    return json({ok:true});
  } catch(e) { return failure(e,{route:"/api/creator/requests"}); }
}
