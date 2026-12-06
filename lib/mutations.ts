import "server-only";
import {readBusinessPlan} from "./business-plan";
import {commandFeature,workspaceForPlan,preservePlanData} from "./entitlements";
import {hasPlanFeature} from "./plans";
import { admin } from "./supabase";
import { readWorkspace, HttpError } from "./server";
import { applyCommand, effectiveCommand, type Command } from "./model";
import { after } from "next/server";
import { statusChanges } from "./push";
import { notifyClosed } from "./delivery";

export async function mutate(wid: string, command: Command, requestId: string, actor: string, customerId?:string, bookQueue=false):Promise<{workspace:import("./model").Workspace;version:number;bookingGuestId?:string}> {
  const db = admin();
  for (let attempt=0; attempt<8; attempt++) {
    const snapshot = await readWorkspace(wid);
    const { data: duplicate, error } = await db.from("ranna_commands").select("request_id,actor,action").eq("workspace_id",wid).eq("request_id",requestId).maybeSingle();
    if (error) throw error;
    if (duplicate && bookQueue) {
      const {data:booking,error:bookingError}=await db.from("ranna_queue_bookings").select("guest_id").eq("workspace_id",wid).eq("guest_id",requestId).eq("customer_id",customerId!).maybeSingle();
      if(bookingError)throw bookingError;if(!booking)throw new HttpError(409,"Booking request already used. حاول بطلب جديد.");
      return {...snapshot,bookingGuestId:booking.guest_id as string};
    }
    if (duplicate) { if (duplicate.actor !== actor || (duplicate.action !== command.action && command.action !== "station.advance")) throw new HttpError(409,"Request identifier already used."); return snapshot; }
    if(bookQueue){
      const {data:bookings,error:bookingError}=await db.from("ranna_queue_bookings").select("guest_id").eq("workspace_id",wid).eq("customer_id",customerId!).order("created_at",{ascending:false}).limit(100);
      if(bookingError)throw bookingError;
      const active=bookings?.find(b=>snapshot.workspace.guests.some(g=>g.id===b.guest_id&&["waiting","called","in_service","ready"].includes(g.status)));
      if(active)return {...snapshot,bookingGuestId:active.guest_id as string};
    }
    const plan=(await readBusinessPlan(wid)).selected_plan;
    const feature=commandFeature(command);
    if (feature && !hasPlanFeature(plan,feature)) throw new HttpError(403,"Upgrade to Growth to use this feature. رقّي لباقة النمو لاستخدام الميزة.");
    let next, actionName:string=command.action;
    try { const source=workspaceForPlan(snapshot.workspace,plan);
      // A station tap that crosses a stage is checked by the database as that stage change.
      const effective=effectiveCommand(source,command);actionName=effective.action;
      next = applyCommand(source,command,requestId,Date.now(),customerId);
      if(["guest.reorder","employee.assign","employee.status","guest.start","guest.keysReceived"].includes(effective.action)&&next.activities[0]?.id!==snapshot.workspace.activities[0]?.id)next.activities[0].actor=actor;
      if(effective.action==="policy.acknowledge"&&effective.source==="staff"){
        const entry=(effective.kind==="guest"?next.guests:next.tickets).find(item=>item.id===effective.id);
        if(entry?.policyReceipt)entry.policyReceipt.by=actor;
      }
      if(effective.action==="guest.keysReceived")next.guests.find(g=>g.id===effective.id)!.keysReceivedBy=actor;
      // Loyalty records keep the verified staff member who handed over, redeemed or voided.
      if(effective.action==="ticket.status"&&effective.status==="collected"){const award=next.tickets.find(t=>t.id===effective.id)?.loyaltyAward;if(award&&!snapshot.workspace.tickets.find(t=>t.id===effective.id)?.loyaltyAward)award.by=actor;}
      if(effective.action==="visit.redeem")next.tickets.find(t=>t.id===effective.id)!.loyaltyRedeem!.by=actor;
      if(effective.action==="loyalty.void")next.tickets.find(t=>t.id===effective.id)!.loyaltyAward!.voidedBy=actor;
      preservePlanData(next,snapshot.workspace,plan,command); }
    catch (error) { throw new HttpError(409,error instanceof Error ? error.message : "Order has changed."); }
    const {events,closed} = statusChanges(snapshot.workspace,next,actor);
    const event = events.length ? events : null;
    // Saving a closed entry deletes its alert devices, so read them first and notify after the commit.
    const closing = closed.length ? (await db.from("ranna_subscriptions").select("kind,target_id,subscription,language,token").eq("workspace_id",wid).in("target_id",closed.map(c=>c.id)).gt("expires_at",new Date().toISOString())).data || [] : [];
    const { data: result, error: saveError } = await db.rpc(bookQueue ? "ranna_book_queue" : "ranna_commit", { wid, expected_version:snapshot.version,next_data:next,rid:requestId,actor_id:actor,action_name:actionName,event,...bookQueue?{booking_customer:customerId}:{} });
    const saved=bookQueue ? result?.saved : result;
    if(bookQueue&&result?.existing)return {...await readWorkspace(wid),bookingGuestId:result.guestId as string};
    if (saveError) {
      if(saveError.message.includes("Business access disabled"))throw new HttpError(403,"This place is deactivated. Contact Ranna. المكان متوقف حاليًا. تواصل مع رنّة.");
      if(saveError.message.includes("Plan feature unavailable"))throw new HttpError(403,"Upgrade to Growth to use this feature. رقّي لباقة النمو لاستخدام الميزة.");
      if(saveError.message.includes("Business paid access expired"))throw new HttpError(403,"Your paid period has ended. New check-ins are paused; existing tickets can still be completed. Contact Ranna to renew. الفترة المدفوعة خلصت. التسجيلات الجديدة واقفة؛ تقدر تكمّل التذاكر الحالية. كلّم رنّة عشان تجدّد.");
      if(saveError.message.includes("Business trial expired"))throw new HttpError(403,"Your 7-day trial has ended. New check-ins are paused; existing tickets can still be completed. انتهت تجربة الـ7 أيام. التسجيلات الجديدة واقفة؛ تقدر تكمّل التذاكر الحالية.");
      if(saveError.message.includes("Link request"))throw new HttpError(409,"طلب الربط اتغيّر. حدّث الصفحة وراجع حالة الكارت.");
      if (saveError.message.includes("Check-in rate limit")) throw new HttpError(429,"Check-in is busy. Please wait a minute or ask reception. التسجيل مشغول؛ استنى دقيقة أو اسأل الاستقبال.");
      if (saveError.message.includes("Online check-in unavailable")) throw new HttpError(404,"This entrance QR is no longer available. Please ask reception.");
      if (saveError.message.includes("Employee busy or unavailable")) throw new HttpError(409,"That employee is no longer free. Refresh and choose another. الموظف ده مبقاش فاضي. حدّث الصفحة واختار غيره.");
      if (saveError.message.includes("Follow queue order")) throw new HttpError(409,"The queue changed. Refresh and serve the first car in line. الدور اتغيّر. حدّث الصفحة وخدّم أول عربية.");
      if (/Wash pass|Wash service/.test(saveError.message))
        throw new HttpError(409,"This wash pass is no longer available for this visit. Refresh and check the balance. الاشتراك مش متاح للزيارة دي؛ حدّث الصفحة وراجع الرصيد.");
      if (/policy acknowledgement|policy requirement/i.test(saveError.message))
        throw new HttpError(409,"Read and acknowledge the current center policy. اقرأ وأكّد اطلاعك على سياسة المركز الحالية.");
      if (saveError.message.includes("Membership revoked")) throw new HttpError(403,"Your access has changed. Please sign in again.");
      throw saveError;
    }
    if (saved) {
      if (closing.length) after(() => notifyClosed(wid, closed, closing));
      return { workspace:next,version:snapshot.version+1,bookingGuestId:bookQueue?requestId:undefined };
    }
  }
  throw new HttpError(409,"Another device is updating this order. Please retry.");
}
