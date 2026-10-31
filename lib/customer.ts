import "server-only";
import {publicPlanWorkspace} from "./business-plan";
import {authClient,admin} from "./supabase";
import {publicContext,readCustomerSnapshot,HttpError} from "./server";
export async function customerVisit(request:Request){const {claims}=await publicContext(request);const snapshot=await readCustomerSnapshot(claims);snapshot.workspace=await publicPlanWorkspace(claims.workspace,snapshot.workspace);const entry=claims.kind==="ticket"?snapshot.workspace.tickets.find(t=>t.id===claims.id):snapshot.workspace.guests.find(g=>g.id===claims.id);if(!entry)throw new HttpError(404,"الزيارة غير متاحة.");return {claims,snapshot,entry};}
export async function customerAccount(){const auth=await authClient();const {data:{user}}=await auth.auth.getUser();if(!user?.email_confirmed_at||!user.email)return null;const {data,error}=await admin().from("ranna_customer_accounts").select("*").eq("id",user.id).maybeSingle();if(error)throw error;return {user,profile:data};}
