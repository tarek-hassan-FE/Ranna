# 6 Dec 2026: station car cards

Branch `codex/reception-car-cards`, PR into `develop`. Design:
`docs/superpowers/specs/2026-12-06-reception-car-cards-design.md`.

- Station cards: ticket number in the status row; the phone number is the call link on all staff car cards.
- Pickup cards break the total down by selected service. Paired pickup phones now get those prices
  (`phoneWorkspace`); reception phones still do not.
- Paired pickup phones with a signed-in worker now show the full mobile as a call link (requested 6 Dec);
  reception phones and signed-out phones stay masked.
- Tracking QR icon on **reception** cards only (`app/ui/tracking-dialog.tsx`). Paired reception phones use the
  new `/api/station` action `link`, limited by `phoneTrackingGuest`. Pickup cards have no QR button.
- Reception cards have a divider under the status row; call icon leads the number; no dark outline on ready cards.
- Reception cards list the selected services with prices and total, plus guest instructions and staff notes.
  Signed-in paired reception phones now receive those for waiting cars.
- No migration.
- Open: a car whose wash already started is listed only on Pickup, so its QR cannot be reopened from a
  station screen (My Shift still has it under More). Not tested on a physical phone or against hosted Supabase.
