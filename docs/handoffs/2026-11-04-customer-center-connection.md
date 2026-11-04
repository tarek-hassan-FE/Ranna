# Customer–center connection positioning — 4 November 2026

The user refined the car wash marketing direction: sell Ranna as the connection between guests/drivers and car wash centers, smoothing visits and helping centers become visible to more people. This supersedes the operations-first emphasis of the earlier car wash landing handoff. No application features, access rules or prices changed.

- Rewrote both Arabic and English hero, benefits, feature framing, pricing introduction, trial evaluation, final CTA, root SEO metadata and shared footer around the guest–center relationship.
- Replaced the hero workload counts with a three-part guest connection illustration: check in, follow the wash, ready for collection.
- Moved the owner dashboard below the guest journey and visibility/retention section as supporting operational proof.
- Visibility copy uses existing shareable center check-in links/QR, service selection, ticket offers and loyalty. The FAQ distinguishes future broader discovery from current capabilities: no public center directory or paid promotion is available, and no acquisition figures are promised. Existing plan requirements and onboarding/trial disclosures remain.
- Preserved the interactive wash demo and readiness/acknowledgement/handover separation.

## Verification

- Read the installed Next.js client directive and metadata documentation before editing.
- `npm run typecheck` passed.
- `npm run build` passed, including TypeScript.
- `npx playwright test tests/e2e/landing-car-wash.spec.ts`: all eight focused scenarios passed across Arabic Chromium phone, English Chromium phone/desktop and Arabic WebKit at 320px. Covers new positioning, guest-first section order, dashboard controls, demo cycle, pricing links, no overflow and no API mutations. Synthetic fixtures only.
- Visually reviewed English desktop and Arabic small-phone hero screenshots under ignored `artifacts/e2e/results/`.
- Applied the React checklist: semantic unchanged interactions, existing local state/functional updates, icon accessibility, no new dependencies or effects.

## Delivery

Feature branch `codex/customer-center-connection`, based on freshly fetched `origin/develop` (`565a886`). PR targets `develop`; no merge or production deployment. Existing user edits to AGENTS.md and untracked tooling/handoffs were preserved and excluded.
