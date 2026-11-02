import "server-only";
import {readBusinessPlan} from "./business-plan";
import {premiumAction,rosterForPlan} from "./entitlements";
import { admin } from "./supabase";
import { readWorkspace, HttpError } from "./server";
import { applyCommand, type Command } from "./model";
import { after } from "next/server";
import { statusChanges } from "./push";
import { notifyClosed } from "./delivery";

export async function mutate(wid: string, command: Command, requestId: string, actor: string, customerId?:string) {
  const db = admin();
  for (let attempt=0; attempt<8; attempt++) {
    const snapshot = await readWorkspace(wid);
    const { data: duplicate, error } = await db.from("ranna_commands").select("request_id,actor,action").eq("workspace_id",wid).eq("request_id",requestId).maybeSingle();
    if (error) throw error;
    if (duplicate) { if (duplicate.actor !== actor || duplicate.action !== command.action) throw new HttpError(409,"Request identifier already used."); return snapshot; }
    const premium=(await readBusinessPlan(wid)).selected_plan!=="starter";
    if (premiumAction(command) && !premium) throw new HttpError(403,"Upgrade to Growth to use this feature. رقّي لباقة النمو لاستخدام الميزة.");
    let next;
    try { const source=!premium?rosterForPlan({...snapshot.workspace,business:{...snapshot.workspace.business,loyalty:false}},false):snapshot.workspace;
      next = applyCommand(source,command,requestId,Date.now(),customerId);
      if(["guest.reorder","employee.assign","employee.status","guest.start","guest.keysReceived"].includes(command.action)&&next.activities[0]?.id!==snapshot.workspace.activities[0]?.id)next.activities[0].actor=actor;
      if(command.action==="guest.keysReceived")next.guests.find(g=>g.id===command.id)!.keysReceivedBy=actor;
      // Loyalty records keep the verified staff member who handed over, redeemed or voided.
      if(command.action==="ticket.status"&&command.status==="collected"){const award=next.tickets.find(t=>t.id===command.id)?.loyaltyAward;if(award&&!snapshot.workspace.tickets.find(t=>t.id===command.id)?.loyaltyAward)award.by=actor;}
      if(command.action==="visit.redeem")next.tickets.find(t=>t.id===command.id)!.loyaltyRedeem!.by=actor;
      if(command.action==="loyalty.void")next.tickets.find(t=>t.id===command.id)!.loyaltyAward!.voidedBy=actor;
      if(!premium)next.employees=snapshot.workspace.employees;
      if(!premium && command.action!=="business.update" && !(command.action==="module.toggle"&&command.module==="loyalty") && !(command.action==="feature.toggle"&&command.feature==="loyalty"))next.business.loyalty=snapshot.workspace.business.loyalty; }
    catch (error) { throw new HttpError(409,error instanceof Error ? error.message : "Order has changed."); }
    const {events,closed} = statusChanges(snapshot.workspace,next,actor);
    const event = events.length ? events : null;
    // Saving a closed entry deletes its alert devices, so read them first and notify after the commit.
    const closing = closed.length ? (await db.from("ranna_subscriptions").select("kind,target_id,subscription,language,token").eq("workspace_id",wid).in("target_id",closed.map(c=>c.id)).gt("expires_at",new Date().toISOString())).data || [] : [];
    const { data: saved, error: saveError } = await db.rpc("ranna_commit", { wid, expected_version:snapshot.version,next_data:next,rid:requestId,actor_id:actor,action_name:command.action,event });
    if (saveError) {
      if(saveError.message.includes("Business access disabled"))throw new HttpError(403,"This place is deactivated. Contact Ranna. المكان متوقف حاليًا. تواصل مع رنّة.");
      if(saveError.message.includes("Monthly ticket limit"))throw new HttpError(403,"Monthly ticket limit reached. Upgrade your package to accept new visits. وصلت لحد التذاكر الشهري. رقّي الباقة لاستقبال زيارات جديدة.");
      if(saveError.message.includes("Plan feature unavailable"))throw new HttpError(403,"Upgrade to Growth to use this feature. رقّي لباقة النمو لاستخدام الميزة.");
      if(saveError.message.includes("Business trial expired"))throw new HttpError(403,"Your 7-day trial has ended. New check-ins are paused; existing tickets can still be completed. انتهت تجربة الـ7 أيام. التسجيلات الجديدة واقفة؛ تقدر تكمّل التذاكر الحالية.");
      if(saveError.message.includes("Link request"))throw new HttpError(409,"طلب الربط اتغيّر. حدّث الصفحة وراجع حالة الكارت.");
      if (saveError.message.includes("Check-in rate limit")) throw new HttpError(429,"Check-in is busy. Please wait a minute or ask reception. التسجيل مشغول؛ استنى دقيقة أو اسأل الاستقبال.");
      if (saveError.message.includes("Online check-in unavailable")) throw new HttpError(404,"This entrance QR is no longer available. Please ask reception.");
      if (saveError.message.includes("Employee busy or unavailable")) throw new HttpError(409,"That employee is no longer free. Refresh and choose another. الموظف ده مبقاش فاضي. حدّث الصفحة واختار غيره.");
      if (saveError.message.includes("Follow queue order")) throw new HttpError(409,"The queue changed. Refresh and serve the first car in line. الدور اتغيّر. حدّث الصفحة وخدّم أول عربية.");
      if (saveError.message.includes("Membership revoked")) throw new HttpError(403,"Your access has changed. Please sign in again.");
      throw saveError;
    }
    if (saved) {
      if (closing.length) after(() => notifyClosed(wid, closed, closing));
      return { workspace:next,version:snapshot.version+1 };
    }
  }
  throw new HttpError(409,"Another device is updating this order. Please retry.");
}
