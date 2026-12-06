# 3 Dec 2026: staff tickets lead with the car

Branch `codex/staff-ticket-car-first`, PR into `develop`.

- Behaviour: every car ticket staff see reads in one order: make, model and plate; then the customer's mobile with a
  48px call button (`tel:` link); then the ticket number, small. No mobile shows "No mobile" and no link.
- `app/ui/car-identity.tsx` holds that order. Used by My shift cards, the needs-attention lists (My shift and the
  overview), the Stations screens, paired worker phones, the check-in tracking card, the recent QR check-ins and the
  visit log. Toasts and undo labels on the Stations screens name the car by its plate.
- `telHref` in `lib/vehicle.ts` returns a link only for a dialable number.
- Privacy unchanged: paired worker phones have no account, so `phoneWorkspace` still sends them a masked mobile
  (last three digits). They show it without a call button.
- The signed-in Stations screen and the QR check-in list now show the full mobile. My shift already did.
- Not changed: customer tickets, the public display, reports, loyalty activity, the team strip, and the older counter
  screens that car washes cannot open.
- Visit log: older days come from the archive with the plate only, so those rows have no model or mobile.
