import type { Workspace } from "./model.ts";

// Pure helpers behind reception's quick registration. They read only the
// workspace snapshot the staff member already has; nothing here is sent anywhere.

export type PastVisit = { name: string; carModel: string; plate: string; serviceIds: string[]; sectionId?: string; at: number };

/** The newest visit in this snapshot for a phone, so reception can repeat it in one tap. */
export function lastVisit(s: Workspace, phone: string): PastVisit | undefined {
  if (!phone) return;
  const visits = [
    ...s.guests.filter(g => g.phone === phone).map(g => ({ v: g, services: g.services, at: g.createdAt })),
    ...s.tickets.filter(t => t.phone === phone && !t.guestId).map(t => ({ v: t, services: t.services, at: t.createdAt })),
  ].sort((a, b) => b.at - a.at);
  const latest = visits[0];
  if (!latest) return;
  const v = latest.v;
  const name = "guestName" in v && v.guestName ? v.guestName : v.name === "Customer" ? "" : v.name;
  return { name: name || "", carModel: v.carModel || "", plate: v.plate || "", serviceIds: latest.services?.items.map(i => i.id) ?? [],
    sectionId: v.sectionId, at: latest.at };
}

/**
 * The service combinations reception used most in the last 30 days, most common first.
 * Only combinations whose services are all still on the menu, and used at least twice.
 */
export function popularBundles(s: Workspace, menuIds: readonly string[], now = Date.now(), limit = 3): string[][] {
  const since = now - 30 * 86_400_000, menu = new Set(menuIds), counts = new Map<string, { ids: string[]; count: number; last: number }>();
  const visits = [...s.guests, ...s.tickets.filter(t => !t.guestId)];
  for (const v of visits) {
    if (v.createdAt < since || !v.services?.items.length) continue;
    const ids = [...new Set(v.services.items.map(i => i.id))].sort();
    if (!ids.every(id => menu.has(id))) continue;
    const key = ids.join(",");
    const entry = counts.get(key) ?? { ids, count: 0, last: 0 };
    entry.count++; entry.last = Math.max(entry.last, v.createdAt);
    counts.set(key, entry);
  }
  return [...counts.values()].filter(e => e.count >= 2).sort((a, b) => b.count - a.count || b.last - a.last).slice(0, limit).map(e => e.ids);
}
