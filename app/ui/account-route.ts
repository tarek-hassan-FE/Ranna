"use client";
export type AccountRoute = { signedIn: false } | { signedIn: true; destination: string };

/** Asks the server where the signed-in account belongs. Any failure counts as signed out. */
export async function accountRoute(signal?: AbortSignal): Promise<AccountRoute> {
  try {
    const response = await fetch("/api/auth", { cache: "no-store", signal });
    if (!response.ok) return { signedIn: false };
    const data = await response.json() as { signedIn?: unknown; destination?: unknown };
    const destination = data.destination;
    // Same-origin paths only, so a bad response can never redirect off-site.
    if (data.signedIn === true && typeof destination === "string" && destination.startsWith("/") && !destination.startsWith("//")) return { signedIn: true, destination };
  } catch { /* Offline or aborted: offer sign-in. */ }
  return { signedIn: false };
}
