import "server-only";
import type { User } from "@supabase/supabase-js";
import { admin } from "./supabase";
import { ownerAllowed } from "./server";
import { requestTrial } from "./trial-requests";

export type AccessStatus = "pending" | "rejected" | "unverified" | "unavailable";
/** Where a signed-in account belongs: its center's workspace, the guest home, or an access status page. */
export type AccessRoute = { to: "workspace" } | { to: "guest" } | { to: "status"; status: AccessStatus };

export const workspacePath = "/?view=overview";
export const guestPath = "/guest";

/**
 * Decides from the verified account's email whether it is registered with a center.
 * Team members, approved owners and allowlisted owners go to the workspace.
 * Owner registrations without approval see their request status.
 * Every other confirmed account is a guest and stays on the guest home.
 * `request` files a pending owner trial request, as the /access page always has.
 */
export async function accessRoute(user: User, { request = false } = {}): Promise<AccessRoute> {
  if (!user.email) return { to: "status", status: "unavailable" };
  if (!user.email_confirmed_at) return { to: "status", status: "unverified" };
  const email = user.email.toLowerCase();
  const { data: member, error: memberError } = await admin().from("ranna_members").select("user_id,role").eq("email", email).is("revoked_at", null).maybeSingle();
  if (memberError) throw memberError;
  if (member && (!member.user_id || member.user_id === user.id) && member.role !== "display") return { to: "workspace" };
  if (ownerAllowed(email)) return { to: "workspace" };
  // Display screens and owner registrations keep the existing status flow; never send them to the guest home.
  if (!member && user.user_metadata?.registration_kind !== "owner") return { to: "guest" };
  if (request) await requestTrial(user);
  const { data: trial, error: trialError } = await admin().from("ranna_trial_requests").select("status").eq("user_id", user.id).eq("email", email).maybeSingle();
  if (trialError) throw trialError;
  if (trial?.status === "approved") return { to: "workspace" };
  return { to: "status", status: trial?.status === "pending" ? "pending" : trial?.status === "rejected" ? "rejected" : "unavailable" };
}
