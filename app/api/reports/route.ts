import {cairoDate} from "../../../lib/cairo-time";
import {branchId} from "../../../lib/branches";
import {z} from '../../../lib/validation';
import {query,pageParameter} from '../../../lib/http-security';
import {context,json,failure,HttpError,body,readWorkspace} from '../../../lib/server';
import {readBusinessPlan} from '../../../lib/business-plan';
import {rateLimit} from '../../../lib/rate-limit';
import {monthlyReport,reportSettings,reportVisits} from '../../../lib/report-server';
import {canReadReports,reportMonth,periodKind,periodRange,periodTotals,previousPeriod,summarize,validPeriod,performanceCsv,visitsCsv,employeesCsv} from '../../../lib/reports';
export const dynamic='force-dynamic';
const period=z.string().refine(validPeriod);
async function access(request:Request, branch?:string){const ctx=await context(request,branch);if(ctx.role!=='owner')throw new HttpError(403,'Reports are owner-only. التقارير لصاحب النشاط بس.');if(!canReadReports(ctx.role,(await readBusinessPlan(ctx.workspaceId)).selected_plan))throw new HttpError(403,'Upgrade to Business for monthly reports. رقّي لباقة الأعمال علشان تفتح التقارير.');return ctx;}
export async function GET(request:Request){let workspaceId:string|undefined;try{
 const p=query(request,z.strictObject({branch:branchId.optional(),period:period.default(reportMonth()),format:z.enum(['json','performance','visits','employees']).default('json'),page:pageParameter}));const ctx=await access(request,p.branch);workspaceId=ctx.workspaceId;if(periodRange(p.period).first>cairoDate(Date.now()))throw new HttpError(400,'Choose today or an earlier date. اختار النهارده أو تاريخ قبله.');
 await rateLimit(request,'reports',ctx.workspaceId,30);
 const [settings,visits]=await Promise.all([reportSettings(ctx.workspaceId),reportVisits(ctx.workspaceId,p.period)]);
 // Finished months keep their saved snapshot; days and quarters are always read from the ledger.
 const report=periodKind(p.period)==='month'?await monthlyReport(ctx.workspaceId,p.period):{summary:summarize(visits,p.period),generatedAt:new Date().toISOString(),snapshot:false};
 if(p.format!=='json'){
 const content=p.format==='performance'?performanceCsv(report.summary):p.format==='employees'?employeesCsv(report.summary):visitsCsv(visits);
 const branchName = (await readWorkspace(ctx.workspaceId)).workspace.business.branch;
 const branchFileName = branchName.replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "branch";
 const name = `ranna-${branchFileName}-${p.format}-${p.period}.csv`;
 return new Response(content,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ranna-${p.format}-${p.period}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});}
 const [previous,{data:delivery,error}]=await Promise.all([reportVisits(ctx.workspaceId,previousPeriod(p.period)),ctx.db.from('ranna_report_mail').select('status,sent_at,attempts').eq('workspace_id',ctx.workspaceId).eq('month',p.period).maybeSingle()]);if(error)throw error;
 return json({...report,totals:periodTotals(visits,p.period),previousCars:periodTotals(previous,previousPeriod(p.period)).cars,settings,emailConfigured:Boolean(process.env.REPORT_EMAIL_API_KEY&&process.env.REPORT_EMAIL_FROM&&process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://')),delivery,visits:visits.slice((p.page-1)*20,p.page*20),page:p.page,pages:Math.max(1,Math.ceil(visits.length/20)),count:visits.length,partial:periodRange(p.period).first<=cairoDate(Date.parse(settings.captured_since))});
 }catch(e){return failure(e,{workspaceId,route:'/api/reports'});}}
export async function POST(request:Request){let workspaceId:string|undefined;try{const ctx=await access(request);workspaceId=ctx.workspaceId;query(request,z.strictObject({}));const input=z.strictObject({emailEnabled:z.boolean()}).parse(await body(request));if(input.emailEnabled&&(!process.env.REPORT_EMAIL_API_KEY||!process.env.REPORT_EMAIL_FROM||!process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://')))throw new HttpError(503,'Email delivery needs setup. Downloads are available. إرسال الإيميل محتاج إعداد؛ تقدر تنزّل الملفات دلوقتي.');const {error}=await ctx.db.from('ranna_report_settings').update({email_enabled:input.emailEnabled}).eq('workspace_id',ctx.workspaceId);if(error)throw error;return json({saved:true});}catch(e){return failure(e,{workspaceId,route:'/api/reports'});}}
