# 30 Nov 2026: station mode for phones

Branch `claude/project-thread-3f05ta`, PR into `develop`.

## What it does
- New **Stations** screen (`?view=stations`, `app/ui/station-mode.tsx`). A phone picks one station (Reception, the configured service stations, Pickup), an optional section filter and an optional "who is working here" worker. The choice is kept in `localStorage` on that phone. It lists only the cars at that station and a fixed bottom dock with one big button that moves the selected car on. Moves between service stations and to Pickup can be undone from the dock for 10 seconds.
- **Settings → Stations** (`settings-stations`, owner/admin): on/off, sections (default Normal, VIP), middle stations (default Interior, Exterior) and which stations each menu service needs.
- Owners/admins always see Stations (to turn it on). Service team (`counter`) and `operator` see it once it is on. Check-in (`cashier`) can change a car's section but cannot move cars, matching their existing permissions.

## Data model (no migration)
Stored in the existing workspace JSON snapshot.
- `business.stations?: { enabled, sections[], stations[], routes: {serviceId: stationId[]} }` (`lib/stations.ts`). Reception and Pickup are fixed ends with reserved ids.
- Guest/ticket `sectionId`; ticket `stationId`, `stations: {id,name,startedAt,endedAt?,by?}[]` (the shape owner insights in PR #129 reads), `receivedBy`, `handedOverBy`.
- Reception = waiting/called, Pickup = ready. `station.advance` reuses `guest.start` / `ticket.status` when it crosses a stage, so policy, vehicle details, loyalty and alerts rules are unchanged. `from` on every tap rejects stale double taps.
- With station mode on: each section keeps its own queue line, and no worker is reserved per car at start (workers are recorded per station instead). With it off, or absent, everything behaves as before.

## Not done / follow-ups
- Section on a phone is a view filter, not a permission. Per-supervisor section scoping needs membership changes.
- The `handover` role cannot use the Pickup station yet (it keeps using My shift).
- My shift cards do not show the current station (left alone to avoid conflicts with PR #128).
- Wash-pass redemption at start stays on My shift.
- The customer ticket does not show station progress.
- Owner insights need the reporting ledger (PR #129 migration) to copy `stations` and `sectionId` from tickets.
