# Pickup: find a car for the customer at the counter

5 Dec 2026. Small change. Status: approved 5 Dec 2026.

## Why

A customer is at the counter and a non-technical employee must find their car fast.
Today the Pickup screen has no search, and its card shows `W-05` in small text while
the customer's phone shows `A-003` for the same visit.

## What changes (Pickup only: signed-in Stations tab and paired phones)

1. **One search box** above the list. Normal keyboard, large field, one-tap clear.
   Hint: «رقم التذكرة أو الموبايل أو العربية» / "Ticket, mobile or car".
2. It filters ready and washing cars as the employee types, keeping their order.
   It matches the customer's ticket number, mobile digits (3 or more; paired phones
   only have the last 3), plate letters or digits, and car make or model in Arabic or
   English (the app stores English names and shows Arabic ones, so both are checked).
   Customer name matches on the signed-in tab only; paired phones don't get names.
   Arabic digits work. No match: "No car matches" and a clear button. Header counts
   stay totals.
3. **Cards keep the 3 Dec order:** car, then mobile, then the ticket number, small.
   The small number becomes the one on the customer's phone (`A-003`). `W-` numbers
   are not shown or matched on Pickup.
4. **Order fix.** Ready cars stay in a group above cars in the wash. Both groups are
   ordered by the clock the card timer uses (`serviceSince`), oldest at the top.
   Undoing "Ready", or moving a car back from My Shift, no longer sends it to the bottom.

5. **Arabic button wording on the Pickup cards** (added after approval, on request):
   «جاهزة للتسليم» instead of «جاهزة للاستلام», and «تم التسليم» instead of «اتسلّمت».
   English, toasts and customer screens are unchanged.

## Approaches

- **A. Search box on Pickup (picked).** Smallest change, reuses My Shift matching,
  works when the customer's phone is dead.
- B. Full-screen keypad behind a "Find car" button. Bigger keys, one more screen to learn.
- C. Scan the customer's ticket. No typing, but needs a camera, a working customer
  phone and a new QR, and still needs A as a fallback.

## Not changing

Reception list, My Shift, customer ticket, public display, ticket numbering, database.
Card layout and number size.

## Calls made without asking

- The small card number changes from `W-05` to `A-003`.
- The search clears after "Handed off", ready for the next customer.
- Matching and ordering live in small pure functions with unit tests.

## Checks

Typecheck, unit tests (order after undo; matching by each number, plate and Arabic car name), build, and a look
at the screen in Arabic at 320 and 390px, then English.
