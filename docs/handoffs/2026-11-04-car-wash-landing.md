# Car wash landing — 4 November 2026

The user explicitly changed the marketing direction: the landing page is now **only for car wash centers**. This supersedes the earlier generic-business landing instruction in AGENTS.md for marketing content. The application’s existing business types, access rules, pricing and operational features remain unchanged.

## Implementation

- Rewrote Arabic and English landing content around reception, vehicle assignment, washing, readiness, handover and repeat visits. Removed café, retail and service-desk positioning from the landing.
- Retained the approved near-black/yellow identity, Figtree/Cairo, mobile-first layouts and existing animated car journey. The hero now shows a sample car wash workload and service card.
- Added an interactive owner preview with daily operations, team workload and monthly performance views. KPIs match `lib/dashboard.ts`, `app/ui/owner-dashboard.tsx`, `lib/reports.ts` and plan entitlements. All sample numbers are explicitly illustrative, with recent-history and plan limitations disclosed.
- Replaced generic pickup/waitlist simulation with a five-stage wash demo. Readiness, customer acknowledgement and staff-confirmed handover remain distinct. No API writes or notifications occur.
- Connected features to practical owner decisions; explained service selection, employee turns, loyalty, ticket offers and browser-local return visits. No invented revenue, acquisition, growth statistics, reviews or customer results.
- Kept real plan prices and signup targets. Explained invitation-gated owner access, added a direct link to the contact section, and retained trial/billing disclosures. Root landing metadata and shared marketing footer now use car wash positioning. Private route noindex behavior is preserved.

## Owner/design review

The strongest reason to try the product is reducing reception coordination and seeing where cars are waiting, being washed or awaiting collection. Growth fits owners who also need assignment, service selection, rewards and ticket offers; Business adds historical reporting. The trial section gives owners three evaluation questions: fewer follow-ups, visible delays, and a clear reason for customers to return.

The page cannot establish willingness to pay on its own. A credible next sales asset is a permissioned pilot case study showing actual reception effort, service delays and repeat-visit behavior. The copy presents retention tools as support for an owner’s service, without claiming that Ranna runs advertising or generates new leads. Invitation-based onboarding and manual paid continuation are clearly explained.

## Verification and delivery

- `npm run typecheck` passed.
- `npm run build` passed, including TypeScript.
- Eight focused browser scenarios passed across Arabic Chromium phone, English Chromium phone/desktop and Arabic WebKit at 320px. They exercise dashboard views, wash sequence/reset, pricing preference and signup targets, no mutations, metadata and viewport overflow. Synthetic API fixtures only; no hosted customer data, email or push delivery tested.
- Visual evidence is ignored under `artifacts/e2e/results/landing-car-wash-*`.
- Applied React checklist: bounded local state, functional step updates, semantic controls with accessible names/pressed state, polite status announcements, keyboard-visible focus, existing reduced-motion support and no new dependencies or server data fetching.
- Feature branch: `codex/car-wash-landing`, based on fetched `origin/develop` (`6301ba0`). Normal PR to develop; no production deployment or merge.
- Existing user changes to AGENTS.md, .opencode, opencode.jsonc and other handoff files were preserved and excluded from this feature commit.
