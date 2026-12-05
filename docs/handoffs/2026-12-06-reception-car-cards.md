# 6 Dec 2026: station car cards

Branch `codex/reception-car-cards`, PR into `develop`. Design:
`docs/superpowers/specs/2026-12-06-reception-car-cards-design.md`.

- Station cards: ticket number in the status row; the phone number is the call link on all staff car cards.
- Pickup cards break the total down by selected service. Paired pickup phones now get those prices
  (`phoneWorkspace`); reception phones still do not.
- Paired pickup phones with a signed-in worker now show the full mobile as a call link (requested 6 Dec);
  reception phones and signed-out phones stay masked.
- "Show tracking QR" on station cards (`app/ui/tracking-dialog.tsx`). Paired phones use the new
  `/api/station` action `link`, limited by `phoneTrackingGuest`.
- No migration.
- Not done: a car whose wash already started appears only on Pickup, so a paired reception phone has no card
  for it. Not tested on a physical phone or against hosted Supabase.
