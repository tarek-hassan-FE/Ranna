import "server-only";
import { readWorkspace } from "./server";
import { dueQueue } from "./vehicle";
import { mutate } from "./mutations";

export async function settleQueue(workspaceId: string) {
  const snapshot = await readWorkspace(workspaceId);
  if (!dueQueue(snapshot.workspace)) return snapshot;
  return mutate(workspaceId, {action:"queue.expire"}, crypto.randomUUID(), "system:queue");
}
