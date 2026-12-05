# 5 Dec 2026: Pickup search, order and wording

Branch `codex/pickup-search`. Spec and plan in `docs/superpowers/`.

- Pickup (signed-in Stations tab and paired phones) has a search box: the customer's ticket number, mobile digits,
  plate, car make or model (Arabic or English), and name where the screen receives it. Reuses `searchVisits`.
- Paired phones hold only the last 3 mobile digits, so a whole mobile (10+ digits) matches cars by its last 3.
- Pickup cards show the customer's number (`A-003`), small, in the 3 Dec car-first order. `W-` is not matched there.
- Order: ready cars, then cars in the wash, each by `serviceSince`. Undoing "Ready" no longer moves a car to the end.
- Arabic buttons: «جاهزة للتسليم», «تم التسليم». Toasts, English and customer screens unchanged.
- Logic in `lib/pickup-list.ts`. No database or API change.

Gates run: typecheck, `npm test` (269 passed), build, Playwright `station-mode` and `staff-car-identity`
(60 passed, synthetic fixtures), security scan (no findings). Not run: the full browser suite, a real phone.
