import {branchId} from "../../../lib/branches";
import {settleQueue} from "../../../lib/queue-server";
import {cairoDate} from "../../../lib/cairo-time";
import {closeLanes} from "../../../lib/daily-close";
import {pageParameter,query} from "../../../lib/http-security";
import {rateLimit} from "../../../lib/rate-limit";
import {context,failure,HttpError,json} from "../../../lib/server";
import {z} from "../../../lib/validation";

const day = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value+"T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value;
});

export async function GET(request:Request) {
  let workspaceId:string|undefined;
  try {
    const current = cairoDate(Date.now());
    const input = query(request,z.union([
      z.strictObject({visit:branchId}),
      z.strictObject({day:day.default(current),lane:z.enum(closeLanes).default("all"),page:pageParameter}),
    ]));
    const ctx = await context(request);
    workspaceId = ctx.workspaceId;
    if (ctx.role!=="owner" && ctx.role!=="admin") throw new HttpError(403,"Ask a branch manager or owner to open Daily close. اطلب من مدير الفرع أو صاحب المركز يفتح إغلاق اليوم.");
    await rateLimit(request,"daily-close",ctx.user.id,60);
    if ("visit" in input) {
      const {data,error} = await ctx.db.from("ranna_ticket_archive").select("kind,data")
        .eq("workspace_id",ctx.workspaceId).eq("id",input.visit).maybeSingle();
      if(error) throw error;
      if(!data) throw new HttpError(404,"Visit not found. الزيارة مش موجودة.");
      const record = data.data;
      return json({kind:data.kind,number:record.number,plate:record.plate,status:record.status,
        services:record.services ? {...record.services,note:""} : undefined});
    }
    if (input.day>current) throw new HttpError(400,"Choose today or an earlier date. اختار النهارده أو تاريخ أقدم.");
    if (input.day===current) await settleQueue(ctx.workspaceId);
    const {data,error} = await ctx.db.rpc("ranna_daily_close",{
      wid:ctx.workspaceId,actor:ctx.user.id,report_day:input.day,lane:input.lane,page_number:input.page,
    });
    if (error?.message.includes("Branch close access required")) throw new HttpError(403,"Branch close access required. صلاحية إغلاق الفرع مطلوبة.");
    if (error?.message.includes("Vehicle branch required")) throw new HttpError(400,"Daily close is available for vehicle branches. إغلاق اليوم متاح لفروع خدمة العربيات.");
    if (error) throw error;
    return json(data);
  } catch (error) { return failure(error,{workspaceId,route:"/api/daily-close"}); }
}
