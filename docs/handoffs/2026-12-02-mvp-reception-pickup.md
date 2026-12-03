# 2 Dec 2026: MVP stations (Reception + Pickup) and pickup policy

Branch `codex/mvp-reception-pickup`, PR into `develop`.

## What changed
- `lib/stations.ts` has `MVP_STATIONS` (on). While on, `allStations` is only Reception and Pickup and
  `routeOf` is `[WASH]`: one implicit "in the wash" step (`wash`, reserved id) between them. Saved middle
  stations, sections and routes stay in the config and are ignored. A car parked at an old middle station
  shows as in the wash. The schema now allows `stations: []`.
- Reception (`app/ui/station-mvp.tsx`, phone and in-app Stations view): registering runs `guest.create`
  then `station.advance` from reception (`guest.start`), so the wash starts at once. With a center policy
  (`placePolicy`), the guest accepts it first; the car waits in a short reception list with "Start the wash".
  QR check-ins that were not started also show there. Keys step is no longer sent by reception.
- Pickup: one list, ready cars first then cars in the wash, each a big card with one button:
  "جاهزة للاستلام" (`station.advance` from `wash` → ticket ready) and "اتسلّمت" (`station.advance` from
  `pickup` → collected, `handedOverBy` = worker). Undo for the ready tap for 10 s (`ticket.status` preparing).
  Customer acknowledgement shows as a label; it is not needed to hand off.
- `lib/station-phone.ts`: `stationsServedBy` lets the pickup phone act on `wash` and `pickup`. Reception
  sees its line plus the wash read only (for the tracking QR). Phones paired to hidden stations stop
  (`liveDevice` → undefined) and are not listed in Settings.
- Guest ticket: with station mode on, three plain states (being washed / ready, head to pickup / collected),
  no queue position, estimate or progress steps (`customerWorkspace` sends `stationMode` and no queue data).
- Pickup policy (separate from the center policy guests accept at check-in): `business.pickupPolicy {ar,en}`,
  `pickupPolicy.configure` (owner/admin), edited in Settings → Stations. Guests see it folded while washed and
  open when ready. Only the text is added to the guest projection; station phones never get it.

## No migration
PGlite tests run the existing `ranna_commit` for device actors (guest.create, guest.start, ticket.status)
and for owner/admin `pickupPolicy.configure` (counter rejected).

## Turning middle stations back on
Set `MVP_STATIONS = false` in `lib/stations.ts`. Settings shows the editor again and saved stations,
sections and routes come back. `setMvpStations` exists for tests only.

## Not done
- My shift's own registration (`StaffVehicleIntake`) still only queues the car; with station mode on it
  waits in the reception list with "Start the wash".
- Old unit tests for middle stations run with the flag off; e2e covers only the MVP flow.
