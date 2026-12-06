import type { Workspace } from "./model.ts";

// Pure helpers behind reception's quick registration. They read only the
// workspace snapshot the staff member already has; nothing here is sent anywhere.

export type PastVisit = { name: string; carModel: string; plate: string; sectionId?: string; at: number };

/** The newest visit in this snapshot for a phone, so reception can offer that car again. */
export function lastVisit(s: Workspace, phone: string): PastVisit | undefined {
  if (!phone) return;
  const visits = [
    ...s.guests.filter(g => g.phone === phone),
    ...s.tickets.filter(t => t.phone === phone && !t.guestId),
  ].sort((a, b) => b.createdAt - a.createdAt);
  const latest = visits[0];
  if (!latest) return;
  const v = latest;
  const name = "guestName" in v && v.guestName ? v.guestName : v.name === "Customer" ? "" : v.name;
  return { name: name || "", carModel: v.carModel || "", plate: v.plate || "", sectionId: v.sectionId, at: v.createdAt };
}
