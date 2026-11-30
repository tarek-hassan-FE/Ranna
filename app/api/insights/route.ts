import {branchId} from "../../../lib/branches";
import {z} from "../../../lib/validation";
import {query} from "../../../lib/http-security";
import {context,json,failure,HttpError,readWorkspace} from "../../../lib/server";
import {rateLimit} from "../../../lib/rate-limit";
import {reportSettings,reportVisits} from "../../../lib/report-server";
import {weekWindow,weeklyInsights,type InsightVisit,type SectionLabel} from "../../../lib/insights";
export const dynamic = "force-dynamic";

// Owner-only weekly summary. Returns computed figures only: no raw visit rows, and phones masked.
export async function GET(request:Request) {
  let workspaceId:string|undefined;
  try {
    const p = query(request,z.strictObject({branch:branchId.optional(),week:z.enum(["current","previous"]).default("current")}));
    const ctx = await context(request,p.branch);
    workspaceId = ctx.workspaceId;
    if (ctx.role!=="owner") throw new HttpError(403,"The weekly summary is owner-only. ملخص الأسبوع لصاحب المركز بس.");
    await rateLimit(request,"insights",ctx.workspaceId,30);
    const w = weekWindow(p.week);
    const [settings,{workspace},...months] = await Promise.all([reportSettings(ctx.workspaceId),readWorkspace(ctx.workspaceId),...w.months.map(m=>reportVisits(ctx.workspaceId,m))]);
    // Section labels come from station mode's config when the branch has one.
    const sections = (workspace.business as {stations?:{sections?:SectionLabel[]}}).stations?.sections;
    const insights = weeklyInsights(months.flat() as InsightVisit[],w,{sections,employees:workspace.employees});
    return json({...insights,partial:w.compareFrom<Date.parse(settings.captured_since),generatedAt:new Date().toISOString()});
  } catch(e) { return failure(e,{workspaceId,route:"/api/insights"}); }
}
