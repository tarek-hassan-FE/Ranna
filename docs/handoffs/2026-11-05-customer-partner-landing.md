# Customer and partner landing — 5 November 2026

## Direction and behavior

The user requested a landing page for customers and car wash partners, using Talabat Egypt as a model. They explicitly confirmed: **show discovery now and booking coming later**. This supersedes older marketing copy describing online queue bookings as currently available. Latest develop already disables online booking through `lib/guest-booking.ts`; no booking/API behavior is changed in this landing PR.

- Arabic/English customer-first hero points to `/guest`; a second action leads to `#partners`. Visible mobile navigation gives both audiences an entry point, plus partner plans and My visits.
- Customer section explains center discovery, services/prices, completed-visit reviews, estimated waits, on-arrival check-in and private wash tracking. It discloses the online booking pause, direct payment to the center, optional notifications and device-local visit history.
- Partner section explains discovery and on-site operations, with a contact/invitation action and existing plan comparison. Preserved center features, owner dashboard, illustrative wash demo, loyalty/offers and current 7-day trial/access disclosures. No invented partners, ratings, customer totals or acquisition promises.
- Root SEO metadata and shared marketing footer now serve both audiences. Private view/access metadata still denies indexing.
- `docs/partner-pricing-proposal.md` records sources, current prices and a proposed launch experiment: Standard EGP 799 with today's Growth features; Pro EGP 1,499 with Business reporting; 30-day founding pilot; no initial booking commission. These are recommendations only. Current plans, entitlement guards, database, billing and prices remain unchanged.
- Talabat pattern adopted: customer action first, separate partner path. Egypt merchant terms make fees contract-specific; no unsupported public commission percentage is presented as fact.

## Validation and delivery

- Installed Next.js client-component and metadata guides read before edits; React checklist applied (semantic navigation, visible focus, functional demo state update, existing reduced-motion behavior, no new dependencies/effects/data access).
- Production webpack build, including TypeScript, passed on the shared working tree. Other guest/review edits appeared concurrently and are excluded from this feature's commit.
- Isolated production build including TypeScript passed against latest develop plus only this feature. All 8 focused browser scenarios passed across Arabic Chromium phone, English Chromium phone/desktop and Arabic WebKit at 320px. Tests cover audience navigation, booking-pause disclosure, no horizontal overflow, owner dashboard, wash demo readiness/acknowledgement/handover, annual pricing links and no API mutations. Synthetic API fixtures only. Separate test ports required an isolated fixture-origin adjustment, excluded from the commit.
- Visually reviewed English desktop and Arabic 320px phone hero screenshots. Evidence lives under `/tmp/ranna-landing-qa-nov5/artifacts/e2e/results/`. No hosted authentication, payment, physical-device notification or production rollout is claimed.
- Delivery checkout: `/tmp/ranna-landing-qa-nov5`; created from the fetched base after another task switched the shared workspace branch. Only the five landing/metadata/footer/browser-test files and these two documentation files are included.
- Branch `codex/customer-partner-landing`, based on freshly fetched `origin/develop` (`410fef3`). PR targets develop; no merge or production deployment.
