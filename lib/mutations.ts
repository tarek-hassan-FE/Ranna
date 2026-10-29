import "server-only";
import { admin } from "./supabase";
import { readWorkspace, HttpError } from "./server";
import { applyCommand, type Command } from "./model";
import { readyEvent } from "./push";

export async function mutate(wid: string, command: Command, requestId: string, actor: string) {
  const db = admin();
  for (let attempt=0; attempt<8; attempt++) {
    const snapshot = await readWorkspace(wid);
    const { data: duplicate, error } = await db.from("ranna_commands").select("request_id").eq("workspace_id",wid).eq("request_id",requestId).maybeSingle();
    if (error) throw error;
    if (duplicate) return snapshot;
    let next;
    try { next = applyCommand(snapshot.workspace,command,requestId); }
    catch (error) { throw new HttpError(409,error instanceof Error ? error.message : "Order has changed."); }
    const kind = command.action==="ticket.status" ? "ticket" : command.action==="guest.status" ? "guest" : null;
    const event = kind && "id" in command ? readyEvent(next,kind,command.id) : null;
    const { data: saved, error: saveError } = await db.rpc("ranna_commit", { wid, expected_version:snapshot.version,next_data:next,rid:requestId,actor_id:actor,action_name:command.action,event });
    if (saveError) throw saveError;
    if (saved) return { workspace:next,version:snapshot.version+1 };
  }
  throw new HttpError(409,"Another device is updating this order. Please retry.");
}
