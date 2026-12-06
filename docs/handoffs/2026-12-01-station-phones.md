# 1 Dec 2026: QR pairing for station phones

Branch `claude/project-thread-3f05ta` (continued from develop after #130 merged), PR into `develop`.

## What it does
- **Settings → المحطات → وصّل موبايل بمحطة** (owner/admin): pick a station, a QR type and how long the phone stays paired, then show the QR.
  - *Show on my phone*: one use, valid 10 minutes.
  - *Print for the wall*: reusable until unpaired; pairing needs a worker PIN because customers can scan it too.
  - Paired until: end of the active shift (or end of the Cairo day if no shift is active), 7 days or 30 days.
- The worker scans with their own phone and opens `/station`. They confirm, tap their name (plus a 4-digit PIN if one is set), and see only that station's cars with the one big button. They need no account or app.
- Managers see paired phones with their expiry and can **Unpair** any one; it stops on the next request.
- Optional worker PINs are set in the same screen.

## How it works
- `lib/station-phone.ts` (pure, unit tested): `phoneWorkspace` projection (only cars at that station; no names, notes, prices, members; phones masked to the last 3 digits) and `phoneCommand` (only `station.advance` from its own station, undo back to it, and "car received" at reception; the server sets `by` to the signed-in worker).
- `lib/station-phone-server.ts`: an HMAC-signed httpOnly cookie `ranna_station` (path `/api/station`, SameSite=Strict) holds workspace, pairing id, expiry and worker. Pairing codes and PINs are stored only as keyed hashes. The QR carries the code in the URL fragment (`/station#pair=…`), so it is never in server logs.
- `app/api/station` (phone) and `app/api/station-qr` (manager). Pairings live in the workspace snapshot (`stationDevices`), so every request re-checks expiry and revocation.
- `staffWorkspace` strips `pinHash`/`codeHash` for every role; only owner/admin see `stationDevices`.

## Migration `20261201010000_station_phones.sql` (not applied anywhere yet)
- `ranna_commit`: service/check-in roles may run `station.advance`, `station.back` and `visit.section`. A `device:<id>` actor may only move cars while its pairing is live and station mode is on.
- `lib/mutations.ts` now passes the *effective* action name (for example `guest.start` or `ticket.status`) when a station tap crosses a stage, so the existing loyalty, queue and handover checks apply.
- `ranna_check_vehicle_transition`: one queue line per section when station mode is on.
- `ranna_capture_report_item`: the ledger keeps `stations`, `sectionId`, `receivedBy` and `handedOverBy` for owner insights.
- **Without this migration, #130's station moves by service-team logins are rejected by the hosted database.** The new `tests/station-database.test.ts` fails without it and passes with it.

## Defaults / limits
- Section on a phone is still a view filter only.
- A phone needs a worker name whenever the shift has workers; a printed QR always needs one with a PIN.
- PIN attempts are rate limited to 10 per minute per phone.
