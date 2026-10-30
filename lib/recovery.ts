import "server-only";
import { cookies } from "next/headers";
import { ticketSecret, HttpError } from "./server";
import { recoveryProof, validRecoveryProof, recoverySessionId } from "./recovery-proof";
import type { authClient } from "./supabase";
const name="ranna-recovery";
export async function grantRecovery(userId: string, accessToken: string) {
  const sessionId=recoverySessionId(accessToken);
  if(!sessionId)throw new HttpError(401,"Request a new recovery link.");
  (await cookies()).set(name,recoveryProof(userId,sessionId,ticketSecret()),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:900});
}
export async function requireRecovery(auth: Awaited<ReturnType<typeof authClient>>) {
  const {data:{user},error}=await auth.auth.getUser();
  if(error||!user?.email_confirmed_at)throw new HttpError(401,"Request a new recovery link.");
  const {data:{session}}=await auth.auth.getSession();
  const sessionId=recoverySessionId(session?.access_token||"");
  if(!sessionId||!validRecoveryProof((await cookies()).get(name)?.value||"",user.id,sessionId,ticketSecret()))
    throw new HttpError(403,"Recovery expired. Request a new recovery link. اطلب رابط استرجاع جديد.");
}
export async function clearRecovery(){(await cookies()).delete(name);}
