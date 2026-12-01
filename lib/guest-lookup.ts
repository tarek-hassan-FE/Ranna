import "server-only";
import { admin } from "./supabase";
import { readGarage } from "./garage";

/**
 * One returning guest at this branch by exact mobile (name, last car, garage cars) so reception
 * can prefill registration. Exact match only: it is not a way to browse the guest list.
 */
export async function guestLookup(workspaceId: string, phone: string) {
  const db = admin();
  const { data, error } = await db.from("ranna_guest_profiles").select("name,car_model,plate,visits,customer_id")
    .eq("workspace_id", workspaceId).eq("phone", phone).maybeSingle();
  if (error) throw error;
  if (!data) return { guest: null };
  let cars: { carModel: string; plate: string }[] = [];
  if (data.customer_id) {
    const { data: account, error: accountError } = await db.from("ranna_customer_accounts").select("vehicles").eq("id", data.customer_id).maybeSingle();
    if (accountError) throw accountError;
    cars = readGarage(account?.vehicles).map(({ carModel, plate }) => ({ carModel, plate }));
  }
  const last = { carModel: data.car_model || "", plate: data.plate || "" };
  if ((last.carModel || last.plate) && !cars.some(c => c.plate && c.plate === last.plate)) cars = [last, ...cars];
  return { guest: { name: data.name || "", visits: data.visits as number, cars: cars.slice(0, 6) } };
}
