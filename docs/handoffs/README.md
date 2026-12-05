# Handoff history

Dated work records, split out of the root `AGENTS.md` to keep per-request
context small. Each file covers one calendar day of work on this project.

**Read the newest file first** when picking up work. It is history, not a
contract: anything that must always be true belongs in `AGENTS.md` instead.

Add a new entry with `/handoff` rather than appending to `AGENTS.md`.

## Entry format

```md
## <what changed> — <date>

- Behaviour: what is different for a user or for the code.
- Verified: which gate ran and what it reported (command + result).
- Not verified: the gaps, stated plainly.
- Before release: any migration, env var or provider action that is pending.
```

One file per calendar day; append to today's file if it exists.

| Date | Contents |
| --- | --- |
| [5 December 2026](./2026-12-05-agents-compaction.md) | `AGENTS.md compaction` and archived project history; reception registration three-step polish |
| [5 December 2026](./2026-12-05-pickup-search.md) | `Pickup search, order and wording` |
| [6 December 2026](./2026-12-06-reception-car-cards.md) | `Station car cards: price breakdown and tracking QR` |
| [29 November 2026](./2026-11-29.md) | Optional branch setup card duplication |
| [27 November 2026](./2026-11-27.md) | Four-branch car wash pilot |
| [26 November 2026](./2026-11-26.md) | `Remove monthly visit limits` |
| [5 November 2026](./2026-11-05-offset-ink-brand.md) | `Offset ink brand rollout across landing, auth, guest, ticket and workspace` |
| [5 November 2026](./2026-11-05-creator-pricing.md) | `Creator plan prices, public discounts and annual saving` |
| [5 November 2026](./2026-11-05-talabat-inspired-guest-experience.md) | `Talabat-inspired guest and center discovery` |
| [4 November 2026](./2026-11-04.md) | `Service packages`, `Guest home and device visit history` |
| [3 November 2026](./2026-11-03.md) | `Guest intake clarity and validation`, `Stepped guest intake and optional PWA setup`, `Clean guest-form review`, `Premium guest confirmation and loyalty`, `Payment settings phone preview`, `Package feature review and enforcement` |
| [2 November 2026](./2026-11-02.md) | `Guest visit frequency and lapsed regulars`, `Business feature switches and guest key handover`, `Operational flow review fixes`, `Camera-first iPhone notification pairing`, `Plan change requests`, `Quieter owner package card`, `Account-only loyalty`, `Chronological operating-day simulation` |
| [1 November 2026](./2026-11-01.md) | `Full-screen owner onboarding`, `Local onboarding schema repair`, `Expanded owner setup`, `Roles design and onboarding presets`, `Hosted custom roles schema repair`, `Workspace event-driven invalidation`, `Hosted invalidation activation`, `PR13 WebKit navigation cleanup`, `Creator control centre`, `Auth email cooldowns`, `Check-in QR completion follow-up`, `Unified vehicle check-in and My shift`, `Entrance QR spam protection`, `Guest payment instructions`, `Staff and shift fixes`, `Staff and shift model`, `Entrance-QR auto-start`, `Shorter entrance QR links`, `Guest ticket persistence and iPhone Home Screen app` |
| [31 October 2026](./2026-10-31.md) | `Mobile operations, packages, roles and shifts`, `Focused settings pages and Egyptian Arabic`, `Shared UI design system`, `Monthly Business reports and mobile journeys`, `Registration steps`, `Creator trial approvals`, `Server-rendered session refresh fix`, `Hosted trial request Auth permissions correction`, `Owner-defined team roles`, `Team role crash and component browser regressions`, `Creator manual payments and client access` |
| [30 October 2026](./2026-10-30.md) | `Branded QR and regular Chrome follow-up`, `Pinned illustrated walkthrough refinement`, `Scroll motion, expanded footer and legal notices`, `Pricing and trial follow-up`, `Creator dashboard`, `Follow-up recommendations implemented`, `Guest accounts, remembered visits and test center`, `Arabic mobile and QR intake update`, `Latest vehicle-business implementation`, `Verification actually performed`, `Targeted next steps, subject to the next user request`, `Security hardening handoff`, `Authorized hosted security rollout` |
