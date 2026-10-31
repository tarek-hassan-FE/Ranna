import "server-only";
import type { User } from "@supabase/supabase-js";
import { admin } from "./supabase";
import { validPlan } from "./plans";
import { ownerBusinessTypeSchema } from "./business";

export async function requestTrial(user: User) {
  const type = ownerBusinessTypeSchema.safeParse(user.user_metadata?.business_type);
  if (!user.email || user.user_metadata?.registration_kind !== "owner" || !type.success) return;
  const { error } = await admin().rpc("ranna_request_trial", {
    actor: user.id, actor_email: user.email.toLowerCase(), business_type: type.data,
    selected_plan: validPlan(user.user_metadata?.plan),
    billing_cycle: user.user_metadata?.billing_cycle === "annual" ? "annual" : "monthly",
  });
  if (error) throw error;
}
