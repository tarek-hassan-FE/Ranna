# 4 December 2026: plate-first car registration

Branch `codex/plate-first-registration`, PR into `develop`.

## What changed

- Reception registration (`app/ui/quick-register.tsx`, used by My shift and the Stations screens) now asks for the car first, then services, then the customer:
  1. **Car** — plate and make/model, both required. The returning-car offer by plate still appears here, and the plate field keeps focus on arrival.
  2. **Services** — at least one service is required when the center has a menu. A center without a menu still sees the screen and can continue without a quote.
  3. **Customer mobile and name** — both optional. Check-in is submitted from this last screen.
- When more than one section is configured, the existing section screen stays between the car and the services. The default MVP setup has one section, so it is exactly the three screens above.
- The mobile lookup moved to the last screen. It now only reports returning / new / already-in-queue and fills an empty name; it never clears the car or services already chosen. The returning-guest confirmation modal and the “Skip, no mobile” button were removed.
- A changed price list is reviewed on the Services screen: choosing “Review updated quote” jumps back there, and Check in stays disabled until the quote is current.
- The compact car line on Services no longer prints “No mobile” before the customer screen has been reached.

## Verified

- `npm run typecheck`: passed.
- `npm test`: 266 passed.
- `npm run build`: passed.
- Playwright, four projects, targeted specs (`quick-register`, `plate-field`, `my-shift`, `service-packages`, `station-mode`): 156 passed.
- Playwright, full suite, four projects: 700 passed (8.0m).

## Not verified

- Hosted Supabase/Vercel behaviour and real-phone input. These were synthetic browser fixtures only.

## Before release

- No migration or environment change.

## Follow-up, 5 December 2026

- Removed the "One tap" service chips from the Services step. They were the center's most used combinations over 30 days, not one customer's history; the step now starts empty and suggests nothing from earlier visits. `popularBundles` and the unused `serviceIds` on `lastVisit` went with them.
- Removed the on-screen Arabic letter keys from the plate field; both boxes now use the device keyboard (reception registration and wash-pass sale). Letters move on after the third, numbers move to an empty car model after the fourth, the keyboard's Next/Enter moves sooner, and Backspace at the start of the numbers returns to the letters. Latin letters show a "switch to Arabic" hint and nothing is blocked.
- Needs a real-phone check: iOS/Android keyboard opening on focus, staff phones having an Arabic keyboard, and Android predictive keyboards with the letters box adding spaces while typing.

