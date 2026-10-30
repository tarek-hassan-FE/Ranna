import "server-only";
import { admin } from "./supabase";
import { readWorkspace, HttpError } from "./server";
import { applyCommand, type Command } from "./model";
import { readyEvent } from "./push";

export async function mutate(wid: string, command: Command, requestId: string, actor: string, customerId?:string) {
  const db = admin();
  for (let attempt=0; attempt<8; attempt++) {
    const snapshot = await readWorkspace(wid);
    const { data: duplicate, error } = await db.from("ranna_commands").select("request_id,actor,action").eq("workspace_id",wid).eq("request_id",requestId).maybeSingle();
    if (error) throw error;
    if (duplicate) { if (duplicate.actor !== actor || duplicate.action !== command.action) throw new HttpError(409,"Request identifier already used."); return snapshot; }
    let next;
    try { next = applyCommand(snapshot.workspace,command,requestId,Date.now(),customerId); }
    catch (error) { throw new HttpError(409,error instanceof Error ? error.message : "Order has changed."); }
    const kind = command.action==="ticket.status" ? "ticket" : command.action==="guest.status" ? "guest" : null;
    const events = [];
    if (kind && "id" in command) {
      const event = readyEvent(next,kind,command.id); if(event) events.push(event);
      if(kind === "ticket") { const guest = next.guests.find(g => g.ticketId === command.id); const linked = guest && readyEvent(next,"guest",guest.id); if(linked) events.push(linked); }
    }
    const event = events.length ? events : null;
    const { data: saved, error: saveError } = await db.rpc("ranna_commit", { wid, expected_version:snapshot.version,next_data:next,rid:requestId,actor_id:actor,action_name:command.action,event });
    if (saveError) {
      if(saveError.message.includes("Business trial expired"))throw new HttpError(403,"Your 7-day trial has ended. New check-ins are paused; existing tickets can still be completed. انتهت تجربة الـ٧ أيام. التسجيلات الجديدة متوقفة؛ تقدر تكمّل التذاكر الحالية.");
      if(saveError.message.includes("Link request"))throw new HttpError(409,"طلب الربط اتغيّر. حدّث الصفحة وراجع حالة الكارت.");
      if (saveError.message.includes("Check-in rate limit")) throw new HttpError(429,"Check-in is busy. Please wait a minute or ask reception. التسجيل مشغول؛ استنى دقيقة أو اسأل الاستقبال.");
      if (saveError.message.includes("Online check-in unavailable")) throw new HttpError(404,"This entrance QR is no longer available. Please ask reception.");
      if (saveError.message.includes("Membership revoked")) throw new HttpError(403,"Your access has changed. Please sign in again.");
      throw saveError;
    }
    if (saved) return { workspace:next,version:snapshot.version+1 };
  }
  throw new HttpError(409,"Another device is updating this order. Please retry.");
}
