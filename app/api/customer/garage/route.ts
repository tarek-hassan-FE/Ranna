import { query, emptyQuery } from "../../../../lib/http-security";
import { customerAccount } from "../../../../lib/customer";
import { admin } from "../../../../lib/supabase";
import { body, failure, HttpError, json } from "../../../../lib/server";
import { rateLimit } from "../../../../lib/rate-limit";
import { garageCommand, readGarage, updateGarage } from "../../../../lib/garage";
export const dynamic = "force-dynamic";

async function member() {
  const account = await customerAccount();
  if (!account) throw new HttpError(401, "Sign in to your Ranna account first. سجّل دخولك لحسابك على رنّة الأول.");
  if (!account.profile) throw new HttpError(409, "Join the loyalty program first. اشترك في برنامج الولاء الأول.");
  return account;
}

export async function GET(request: Request) {
  try {
    query(request, emptyQuery);
    const account = await member();
    return json({ vehicles: readGarage(account.profile.vehicles) });
  } catch (error) { return failure(error, { route: "/api/customer/garage" }); }
}

export async function POST(request: Request) {
  try {
    const parsed = garageCommand.safeParse(await body(request));
    if (!parsed.success) throw new HttpError(400, "Enter the car type and plate number. اكتب نوع العربية ورقم اللوحة.");
    const account = await member();
    await rateLimit(request, "customer-garage", account.user.id, 30);
    let vehicles;
    try { vehicles = updateGarage(readGarage(account.profile.vehicles), parsed.data); }
    catch (error) { throw new HttpError(409, error instanceof Error ? error.message : "Could not update your garage."); }
    const { error } = await admin().from("ranna_customer_accounts")
      .update({ vehicles, updated_at: new Date().toISOString() }).eq("id", account.user.id);
    if (error) throw error;
    return json({ vehicles });
  } catch (error) { return failure(error, { route: "/api/customer/garage" }); }
}
