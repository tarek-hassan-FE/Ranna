# 3 Dec 2026: amount to collect on Pickup cards

Branch `codex/pickup-amount`, PR into `develop`. Builds on the MVP stations work (PR 145, merged).

- Behaviour: each Pickup card (in the wash and ready) shows "المطلوب تحصيله" / "To collect" with the amount in
  EGP, on the paired phone and on the in-app Stations screen. It is the quoted services minus wash-pass coverage
  (`amountDue` in `lib/wash-passes.ts`). No quote, a zero total or a fully covered wash shows nothing.
- When a pass is used but its coverage cannot be read, the card says to check with reception. It never shows the
  full price in that case.
- Privacy: `phoneWorkspace` still hides every price and total. The Pickup phone gets a separate `amounts` map
  (ticket id to piastres) from `phoneAmounts`; other stations get none.
- `visitCoverage` moved from the workspace route to `lib/server.ts` so both routes share it.
- A visit with a redeemed loyalty reward says to check the amount with reception, because the reward's value is not stored.
- `20261203110000_phone_pass_handoff.sql` lets a paired Pickup phone hand off a car paid with a wash pass. Before it, the
  database rejected the phone's `device:` id. Must be applied to each hosted database.
