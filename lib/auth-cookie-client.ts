import { createServerClient, type CookieOptions } from "@supabase/ssr";

type Cookie = { name: string; value: string; options?: CookieOptions };
type CookieStore = { getAll(): { name: string; value: string }[]; setAll(values: Cookie[]): void };

// Route handlers persist cookies. Server Components only read the session already
// refreshed by proxy; their cookie jar cannot be written during rendering.
export function cookieAuthClient(url: string, key: string, store: CookieStore, secure: boolean, readOnly = false, fetcher?: typeof fetch) {
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, secure, sameSite: "lax", path: "/" },
    ...(fetcher ? { global: { fetch: fetcher } } : {}),
    cookies: {
      getAll: () => store.getAll(),
      setAll: values => {
        if (readOnly) return;
        store.setAll(values.map(cookie => ({ ...cookie, options: { ...cookie.options, httpOnly: true, secure, sameSite: "lax", path: "/" } })));
      },
    },
  });
}
