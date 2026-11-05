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
- Browser screenshots and end-to-end scenarios were not run for this visual pass. The full browser checks are synthetic fixture coverage and are recorded in the guest discovery/review handoffs; this change has not had a new browser run.
- No production deployment, hosted acceptance or production data changes.

## Delivery

Feature branch `codex/talabat-inspired-guest-experience`, based on freshly fetched `origin/develop` (`229c6c7`). The existing shared checkout's uncommitted landing-page work was kept in place and excluded. PR targets `develop`; no merge or production release.
