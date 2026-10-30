import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function configuration() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("CONFIGURATION");
  return { url, key };
}
export function admin() {
  const { url } = configuration();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("CONFIGURATION");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function authClient() {
  const { url, key } = configuration();
  const jar = await cookies();
  return createServerClient(url, key, { cookieOptions: { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", path:"/" }, cookies: {
    getAll: () => jar.getAll(),
    setAll: values => values.forEach(({ name, value, options }) => jar.set(name, value, { ...options, httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"lax", path:"/" })),
  } });
}
