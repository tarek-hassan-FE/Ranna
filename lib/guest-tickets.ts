// Device-local memory of the guest's own ticket links, so leaving the ticket page
// (logo, landing, Home Screen launch) never strands the guest. Links are bearer
// capabilities that already live in this browser's URL history and Home Screen app.
export type TicketKind = "ticket" | "guest";
export type RememberedTicket = { kind: TicketKind; id: string; access: string; number: string; savedAt: number; closed?: boolean };

const KEY = "ranna-guest-tickets-v1";
const LIMIT = 5;
const LIFETIME = 7 * 24 * 60 * 60 * 1000;
const ticketId = /^[A-Za-z0-9-]{1,100}$/;

export function ticketPath(ticket: Pick<RememberedTicket, "kind" | "id" | "access">) {
  return `/?view=${ticket.kind}&id=${encodeURIComponent(ticket.id)}&access=${encodeURIComponent(ticket.access)}`;
}

function valid(value: unknown, now: number): value is RememberedTicket {
  const t = value as RememberedTicket;
  return Boolean(t) && (t.kind === "ticket" || t.kind === "guest") && typeof t.id === "string" && ticketId.test(t.id)
    && typeof t.access === "string" && t.access.length > 0 && t.access.length <= 1024 && typeof t.number === "string" && t.number.length <= 20
    && typeof t.savedAt === "number" && now - t.savedAt < LIFETIME;
}

export function rememberedTickets(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage, now = Date.now()): RememberedTicket[] {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter(t => valid(t, now)).slice(0, LIMIT) : [];
  } catch { return []; }
}

export function rememberTicket(ticket: Omit<RememberedTicket, "savedAt">, storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage, now = Date.now()) {
  try {
    const list = rememberedTickets(storage, now);
    const previous = list.find(t => t.kind === ticket.kind && t.id === ticket.id);
    if (previous && previous.access === ticket.access && previous.number === ticket.number && Boolean(previous.closed) === Boolean(ticket.closed)) return;
    const entry: RememberedTicket = { ...ticket, savedAt: previous?.savedAt ?? now };
    storage?.setItem(KEY, JSON.stringify([entry, ...list.filter(t => t !== previous)].slice(0, LIMIT)));
  } catch { /* Private browsing or full storage: the ticket link itself still works. */ }
}

/** The ticket a guest most likely wants to return to: newest still-active one. */
export function activeTicket(storage?: Pick<Storage, "getItem">, now?: number) {
  return rememberedTickets(storage, now).find(t => !t.closed);
}

/** Accepts only Ranna guest links on this origin: entrance check-in or a private ticket. */
export function guestLinkPath(text: string, origin: string) {
  try {
    const url = new URL(text.trim(), origin);
    if (url.origin !== origin || url.username || url.password) return null;
    const access = url.searchParams.get("access");
    if (!access || access.length > 1024) return null;
    if (url.pathname === "/join") return `/join?access=${encodeURIComponent(access)}`;
    const kind = url.searchParams.get("view"), id = url.searchParams.get("id");
    if (url.pathname === "/" && (kind === "ticket" || kind === "guest") && id && ticketId.test(id)) return ticketPath({ kind, id, access });
    return null;
  } catch { return null; }
}
