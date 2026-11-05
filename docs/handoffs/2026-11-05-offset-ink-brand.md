# Offset ink brand rollout — 5 November 2026

## Direction

The user rejected the full generated identity board (chunky wordmark, bell with eyes) but liked its doodle illustrations and colours: "human but premium". The approved concept is a private design canvas (https://claude.ai/artifact/DkEjaQGjqGn5PHEWw4DZpk). The user asked to apply it across the whole product, not only the landing page.

- **Palette:** Forest Ink `#153C32`, Citron `#D8EE83`, Pale Lilac `#DCD5F2`, Warm Paper `#FAF7EF`, White. Muted text `#4F655C`, hairline `#E4DFD0`.
- **Doodles:** one forest line with a citron/lilac fill offset 3px (mirrored in RTL). No faces, no gradients, no full citron/lilac sections. Doodles are decorative (`aria-hidden`), never on QR codes or operational controls.
- **Type:** Figtree / Cairo unchanged.

## What changed

- `app/design-tokens.css`: neutral scale is now forest-tinted warm neutrals (950 = forest ink), yellow scale is citron, primary (blue, used for "acknowledged"/"in service") is violet-lilac. Shadows tinted forest. Every component reading these tokens or `--rn-*` picks up the new palette.
- `app/ranna-theme.css`: `--rn-ground` is warm paper; new `--rn-citron`, `--rn-lilac`, `--rn-lilac-ink`, `--rn-forest`, `--rn-doodle-offset`.
- Legacy hard-coded colours (`#030712`, `#f8ed52`, slate greys, blue) were mapped to the palette across all CSS. Guest/loyalty/onboarding gradients were flattened.
- `app/ui/doodles.tsx` + `doodles.css`: `Doodle` (bell, car, cup, bag, ticket, pin, sparkle), `BellMark` (logo) and `Swash` (citron brush behind one headline phrase).
- `RannaBrand` uses the doodle bell everywhere (landing, partners, auth, workspace, ticket, display).
- Landing: light hero with a phone visit ticket, lilac blob and car doodle; doodle icons for customer benefits; paper closing section with bell. Partners page: sparkle doodle in closing section, palette remap.
- Product: shared `Empty` state shows the ticket doodle; customer ticket shows a ringing bell doodle when ready (motion respects reduced-motion); auth card shows a bell; guest center cards show the car doodle.
- `favicon.svg`, `public/icons/ranna-*.png` (rendered from SVG via Playwright), manifest `theme_color`/`background_color`.
- QR codes are now forest on white (`lib/qr.ts`) for maximum scan contrast.

## Not done / follow-ups

- `public/icons/caller-*.png` (legacy) were not regenerated.
- Arabic copy in new landing strings ("اسمع الرنّة", timeline labels) needs native review.
- Display screen and owner dashboard received palette changes only, no doodles.
