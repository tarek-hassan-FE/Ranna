# Car make picker with logos: design (approved 5 Dec 2026)

**Intent:** make picking a car in registration faster to scan (guest intake and staff quick-register share `GuestCarModel`).

**Behaviour**
- Suggestions are grouped by make: a heading (logo, make name) with its models always shown under it.
- A make search ("toyota", "تويوتا") shows every model of that make. A model search shows the make with only the matching models. Arabic works the same.
- Only models are selectable. Free text still works. The stored value stays "Toyota Corolla" (no data change).
- The old 8-row limit goes; the list scrolls and is capped at 40 models for very broad queries.

**Logos**
- Self-hosted 64px WebP in `public/car-logos/`, converted once from car-logos-dataset v2.8.0 (code MIT; logos are their owners' trademarks, used only to identify a car). No hotlinking.
- Speranza has no logo and shows a letter badge.

**Approaches considered:** SVG sets (no good coverage, about 46 of 57 at best, mixed styles); Simple Icons only (32, single colour); letter badges only. Picked: small WebP, full coverage bar one.

**Non-goals:** side flyout menu, logos elsewhere in the app, the loyalty card's plain "Car type" field.

## Plan
1. `lib/vehicle-catalog.ts`: add `groupVehicleSearch(value)` and make logo slugs, tests first in `tests/guest-vehicle.test.ts`. Existing exports unchanged.
2. `public/car-logos/*.webp` plus a source notice; a test that every make's slug has a file.
3. `app/ui/guest-car-model.tsx` and `guest-fields.css`: grouped listbox; option names stay "make model"; arrow keys skip headings. Browser test in `tests/e2e/guest-validation.spec.ts`.
