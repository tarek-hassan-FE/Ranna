# Talabat-inspired guest and center discovery — 5 November 2026

## Direction and behaviour

The user asked to review Talabat's home experience and use it as inspiration for Ranna's guest/customer screen and car wash centers page. Adapted the broad discovery pattern—prominent search, quick routes, offer highlights, merchant cards, and a clear detail page—using Ranna's own identity and existing public center data.

- `/guest` discovery now opens with a bilingual search-led hero, native CSS car illustration, browse/check-in message, and shortcut links to centers, offers, ratings, and wait guidance. The offer strip appears only when real active offers are present among the currently loaded centers.
- Center cards show current branch, actual guest rating (or unrated state), current estimated wait, up to two real services, and a real current offer when available. No center photos, popularity ranks, nearby/location claims, or fabricated ratings were added.
- Center detail now has a branded dark hero with the center's real name, branch, rating, and existing phone/map actions. Current offers, live wait estimate, service prices and verified guest reviews remain available. Existing booking pause and its on-arrival check-in disclosure remain unchanged.
- Existing Previous visits, local history, authentication, review eligibility and APIs are unchanged. No new dependencies or data access were added.

## Verification

- Read the installed Next.js client-component and CSS guides before editing.
- `npm run typecheck`: passed.
- `npm run build`: passed with Next.js 16.4.3 webpack.
- Product-design review at 320×667 and 390×844 covered Arabic RTL and English LTR. A local synthetic center/offer fixture was used only for the visual preview and removed afterward; no hosted business data was accessed. The review found and fixed a clipped/nested search field, compressed shortcut tiles, narrow center-card metadata, vertical card-art captions, raw English API errors in Arabic, a premature zero-centers count, and the fixed navigation overlapping the short empty-state footer.
- Updated the phone layout: the hero takes less vertical space, the search field is a single clean control with no fake submit badge, shortcuts scroll horizontally at readable sizes, cards stack at 320px, art captions stay horizontal, loading/error states respect the selected language, and the legal footer clears fixed navigation.
- `npm run build`: passed after the mobile fixes. `git diff --check`: passed. No end-to-end test suite was run.
- No production deployment, hosted acceptance or production data changes.

## Delivery

Feature branch `codex/talabat-inspired-guest-experience`, based on freshly fetched `origin/develop` (`229c6c7`). The existing shared checkout's uncommitted landing-page work was kept in place and excluded. PR targets `develop`; no merge or production release.
