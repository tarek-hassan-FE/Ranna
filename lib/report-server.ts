import 'server-only';
import {hasPlanFeature} from './plans';
import {businessWorkspace,workspaceEnabled} from './workspace-access';
import {admin} from './supabase';
import {HttpError} from './server';
import {reportMonth,previousMonth,summarize,periodKind,periodRange,type Visit,type ReportSummary} from './reports';
export async function reportVisits(workspaceId:string,period:string){
 const {first,until}=periodRange(period);
 const rows:Visit[]=[];
 for(let offset=0;offset<=25000;offset+=1000){const {data,error}=await (periodKind(period)==='month'?admin().rpc('ranna_report_visits',{wid:workspaceId,period}):admin().rpc('ranna_report_range',{wid:workspaceId,first_day:first,until_day:until})).range(offset,offset+999);if(error)throw error;rows.push(...(data||[]).map((r:{data:Visit})=>r.data));if(rows.length>25000)throw new HttpError(422,'Report exceeds the export limit. Contact support. التقرير أكبر من حد التصدير؛ تواصل مع الدعم.');if(!data||data.length<1000)break;}
 return rows;
}
export async function reportSettings(workspaceId:string){const {data,error}=await admin().from('ranna_report_settings').select('captured_since,email_enabled').eq('workspace_id',workspaceId).single();if(error)throw error;return data as {captured_since:string;email_enabled:boolean};}
export async function monthlyReport(workspaceId:string,month:string){
 const db=admin();const {data:stored,error}=await db.from('ranna_monthly_reports').select('summary,generated_at').eq('workspace_id',workspaceId).eq('month',month).maybeSingle();if(error)throw error;
 if(stored)return {summary:stored.summary as ReportSummary,generatedAt:stored.generated_at as string,snapshot:true};
 const summary=summarize(await reportVisits(workspaceId,month),month);const generatedAt=new Date().toISOString();
 if(month<reportMonth()){const {error:save}=await db.from('ranna_monthly_reports').upsert({workspace_id:workspaceId,month,summary,generated_at:generatedAt},{onConflict:'workspace_id,month',ignoreDuplicates:true});if(save)throw save;
 // Read the winner of a concurrent close so every delivery uses the same snapshot.
 const {data:closed,error:read}=await db.from('ranna_monthly_reports').select('summary,generated_at').eq('workspace_id',workspaceId).eq('month',month).single();if(read)throw read;
 return {summary:closed.summary as ReportSummary,generatedAt:closed.generated_at as string,snapshot:true};}
 return {summary,generatedAt,snapshot:false};
}
export async function processMonthlyReports(){
 // Don't enqueue email when the provider isn't configured; downloads still work.
 const mailReady=Boolean(process.env.REPORT_EMAIL_API_KEY&&process.env.REPORT_EMAIL_FROM&&process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://'));
 const month=previousMonth(reportMonth());const db=admin();const {data:due,error}=await db.rpc('ranna_due_reports',{period:month,mail_ready:mailReady});if(error)throw error;
 let generated=0,sent=0,failed=0;
 for(const row of due||[]){const wid=row.workspace_id as string;try{
 if(!await workspaceEnabled(wid))continue;
 await monthlyReport(wid,month);generated++;
 const settings=await reportSettings(wid);if(!settings.email_enabled||!mailReady)continue;
 await db.from('ranna_report_mail').upsert({workspace_id:wid,month},{onConflict:'workspace_id,month',ignoreDuplicates:true}).throwOnError();
 const {data:claimed,error:claimError}=await db.rpc('ranna_claim_report_mail',{wid,period:month});if(claimError)throw claimError;if(!claimed)continue;
 try{
 const businessId=await businessWorkspace(wid);
 const {data:user,error:userError}=await db.auth.admin.getUserById(businessId);if(userError||!user.user?.email_confirmed_at||!user.user.email)throw new Error('Owner email unavailable');
 // Recheck entitlement and opt-in immediately before external delivery.
 const [{data:plan,error:planError},current]=await Promise.all([db.from('ranna_business_plans').select('selected_plan').eq('workspace_id',businessId).single(),reportSettings(wid)]);
 if(planError)throw planError;if(!await workspaceEnabled(wid))continue;if(!hasPlanFeature(plan?.selected_plan,'reports')||!current.email_enabled){await db.from('ranna_report_mail').update({status:'failed',lease_until:null,next_attempt_at:new Date(Date.now()+3600000).toISOString()}).eq('workspace_id',wid).eq('month',month).throwOnError();continue;}
 const link=new URL('/?view=reports',process.env.NEXT_PUBLIC_SITE_URL);link.searchParams.set('month',month);if(wid!==businessId)link.searchParams.set('branch',wid);
 const {performanceCsv}=await import('./reports');const report=await monthlyReport(wid,month);
 const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+process.env.REPORT_EMAIL_API_KEY,'Content-Type':'application/json','Idempotency-Key':`ranna-monthly-${wid}-${month}`},body:JSON.stringify({from:process.env.REPORT_EMAIL_FROM,to:[user.user.email],subject:`Ranna | تقرير نشاطك ${month}`,text:`تقرير الشهر جاهز. ملف الأداء مرفق. افتح رنّة وسجّل دخولك علشان تنزّل سجل الزيارات وتفاصيل العملاء: ${link}\nالأرقام في الملف حسب تاريخ إعداد التقرير.`,attachments:[{filename:`ranna-performance-${month}.csv`,content:Buffer.from(performanceCsv(report.summary)).toString('base64')}]})});
 if(!response.ok)throw new Error('Report delivery rejected');
 await db.from('ranna_report_mail').update({status:'sent',sent_at:new Date().toISOString(),lease_until:null}).eq('workspace_id',wid).eq('month',month).throwOnError();sent++;
 }catch{await db.from('ranna_report_mail').update({status:'failed',lease_until:null,next_attempt_at:new Date(Date.now()+15*60000).toISOString()}).eq('workspace_id',wid).eq('month',month).throwOnError();failed++;}
 }catch{failed++;}}
 return {generated,sent,failed,emailConfigured:mailReady};
}
