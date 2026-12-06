# Station car cards: layout, price breakdown, tracking QR

**Why:** staff cards gave the call button the most weight, hid the ticket number at the bottom and had no way to
show a customer their tracking QR again.

## Design
- Top row: status at the start, ticket number at the end.
- The mobile number itself is the call link (the pattern already on Reception cards), on every staff car card.
- Pickup cards list the selected services with prices, the wash pass cover if any, and the amount to collect.
  When the amount is unknown (reward used, pass coverage unavailable) the services show without prices.
- Reception cards: a divider under the status row; a QR icon button beside the main button (9:3) opens a dialog
  with the QR and "Copy link". Pickup cards have no QR button (revised 6 Dec after review).
- The call link has its phone icon at the start, like the car icon. Ready cards have no dark outline.

## Privacy change
Paired **pickup** phones, once a worker is signed in, now receive full mobile numbers (shown as the call link) and
the prices of the services chosen for cars they show. They still get no price list, costs, names or notes.
Paired reception phones keep masked numbers. For cars waiting to start, a signed-in reception phone gets the
selected services with prices and the staff note and guest instructions, which its cards now show.
Only a paired reception phone can request a tracking link (`/api/station` `link`), for a car it can see.

## Approaches considered (QR)
Icon beside Call (easy to mis-tap), a "More" menu with one item (extra tap), a text link (first pick, replaced
after review by the icon button beside the main button).

## Not in scope
My Shift keeps its ticket number position and its existing QR under "More". No forest and citron migration.
