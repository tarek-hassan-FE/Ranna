# Dedicated partner page — 5 November 2026

## Behavior and design

The user approved a dedicated `/partners` route, a customer-focused homepage with one partner teaser, and direct signup as the network-joining action. This refines the earlier two-audience landing work.

- `/partners` has independent public marketing rendering and route-specific metadata. It does not mount `Caller`, initialize a workspace, or fetch application data. Language uses the existing `ranna-language-v2` preference, defaults to Arabic, and updates document language/direction on switching.
- New `app/ui/partner-landing.tsx` and `partners.css` implement “The connected wash”: an animated code-native connection between discovery, an illustrative service board and returning visits, followed by benefit cards, the existing dashboard explorer, wash demo, plan-labeled features/retention tools, existing pricing, onboarding and partner FAQs.
- `app/ui/partner-wash-demo.tsx` moves the existing five-stage local simulation without changing readiness/acknowledgement/handover semantics. No visits or notifications are produced. Product data is explicitly illustrative; no customer/network growth figures or testimonials are invented.
- Homepage retains customer benefits, an on-arrival three-step journey, customer FAQs and a short partner invitation. Its owner action and partner navigation now open `/partners`. Detailed operational previews and pricing live only on the partner page.
- Shared footer links point partner features/dashboard/plans to `/partners` sections, retain customer discovery/how-it-works links, and use a partner signup action on the partner page. `/partners` is included in the existing CSP/nonce security proxy matcher.
- Network signup uses `/auth?signup=1&plan=growth`, with invitation-based owner access and contact email explained. No lead form, new APIs, database/provider changes, price changes or trial changes. Existing 7-day trial/current prices remain. Online booking is explicitly paused pending online payment; discovery and on-arrival check-in remain the offered behavior.

## Verification

- Read installed Next.js client directive, metadata and proxy documentation. Applied the React skill checklist: semantic controls, accessible names, focus/skip navigation, functional local demo state, reduced-motion handling, bounded state and no new dependencies or application-data effects.
- `npm run typecheck` passed; production webpack build including TypeScript passed in an isolated checkout based on fetched develop `5c8abfc` (includes PRs #60 and #61).
- All 12 focused browser scenarios passed across Arabic Chromium phone, English Chromium phone/desktop and Arabic 320px WebKit. Coverage: home-to-partner routing, direct public route, metadata/CSP/referrer headers, no workspace reads or API mutations, dashboard views, complete wash sequence/reset, monthly/annual prices and signup URLs, saved language preference/direction, keyboard skip navigation and no horizontal overflow.
- Initial WebKit plain-Tab expectation was corrected to macOS Option-Tab for link navigation; the scenario passed when rerun. The other 11 scenarios passed in the initial run. Final focused screenshot runs collect homepage and full network illustration evidence on desktop and WebKit small phone. Test runner config/server use isolated ports 3040/3041; these local helpers are excluded from the commit.
- Visually reviewed English partner hero, Arabic small-phone dashboard, and customer homepage/network evidence. Synthetic browser fixtures only; no hosted auth, email, billing, payment or physical-device notification acceptance claimed.

## Delivery

- Checkout: `/tmp/ranna-partners-page`. Branch: `codex/dedicated-partner-page`, targeting `develop` through the standard PR workflow.
- Shared workspace has pre-existing uncommitted earlier landing/tooling files; none were overwritten. Only this isolated feature is committed. No merge or production deployment.
