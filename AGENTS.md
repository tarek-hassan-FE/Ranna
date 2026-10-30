<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Ranna — generic production migration handoff

## Branded QR and regular Chrome follow-up — 30 October 2026

- Shared `app/ui/branded-qr.tsx` / `.css` now render pickup, generic waiting-list and vehicle entrance QRs in a rounded near-black/yellow Ranna card. `lib/qr.ts` keeps standard dark modules on yellow, four-module quiet zone, M correction and 720px source images; no overlay or illustration replaces the real QR. Labels/loading/errors are bilingual; links and signing are unchanged. Ticket card padding preserves code space on small screens. Temporary local preview route was removed.
- Regular installed Chrome (Work profile, through CUA, not the in-app browser) confirmed the QR card at 390px without horizontal overflow. Screenshot: ignored `artifacts/qr-branding/mobile.jpg`, synthetic public demo URL only. Independent jsQR decoded short/long source images and a production-shaped synthetic signed ticket at 236/278/720px. This is software decoding, not physical phone-camera acceptance.
- Walkthrough stage now spans full width on wide displays. Geometry remeasurement cancels stale anchor easing and preserves the current chapter/progress when switching pinned/natural layouts. Regular Chrome verified chapter 3 stays visible through 1512×828 → 390×600 resize. Viewport override restored.
- Typecheck and final production build passed. No new dependencies, database changes, environment variables or deployment. Follow-up updates the existing PR #3 on `codex/scroll-motion-legal`; merge remains a separate user action.

## Pinned illustrated walkthrough refinement — 30 October 2026

- This follow-up updates the still-open **PR #3** on `codex/scroll-motion-legal`, preserving its footer/legal work. Do not open a duplicate PR containing the same unmerged changes.
- Removed IntersectionObserver/WAAPI entry reveals: they could hide already-painted content and compete with hover transforms. Main copy and package cards now remain readable when they enter the viewport. Hero intro CSS remains finite; per-scroll motion has one rAF owner.
- `JourneyScenes` replaces the old story list with three illustrated full-viewport chapters: guest QR/details, employee assignment, ready/handover. `journey-scenes.css` supplies code-native decorative phone/QR/roster/ticket art, opaque chapter backgrounds and clipped edge-to-edge transitions. No external assets or animation dependency; all mock records are illustrations.
- The journey uses a tall native-scroll rail and a sticky stage. Cached geometry drives deterministic progress, holds each chapter while its illustration completes, and releases at the end; reverse scrolling retraces the same state. Chapter buttons and a skip link remain accessible. No wheel/touch locking. Inactive chapters are inert/aria-hidden only while pinned; short/oversized layouts, reduced motion and no-JS show all chapters normally.
- ResizeObserver, viewport/media changes and font readiness recalculate fit/geometry; first paint is synchronized before presenting a pinned stack. Avoid reintroducing timed opacity entry effects or crossfading text over other text. Role/business illustrations also enrich previously text-heavy sections.
- Focused coverage: `scripts/pinned-journey-browser-check.mjs` verifies stable pinning, transitions without text overlap, reverse/release, skip/chapter controls, mobile fit, reduced motion, language/resize and no-JS. The earlier landing/legal browser script now uses the new chapter selectors. Evidence: ignored `artifacts/pinned-journey/`. No business logic, database, environment or legal-policy changes in this refinement.

## Scroll motion, expanded footer and legal notices — 30 October 2026

- User confirmed Ranna is **not registered** and explicitly authorized publishing **tarekhassan3874@gmail.com** for support/privacy. `lib/legal.ts` contains only public operator-approved contact details and bilingual pilot notices. Do not invent a company, registered address, tax ID, DPO, compliance certification or completed transfer permit.
- `/privacy` and `/terms` are server-rendered, Arabic-first; `?lang=en` selects English. Notices describe actual visit/account/loyalty data, cookies/device storage/push, providers/Frankfurt hosting, retention limitations and trial/billing behavior. The larger shared `SiteFooter` links notices, storage/rights anchors and contact. Auth/join/loyalty/pickup views expose policy links in separate tabs with `noopener noreferrer`, preserving private ticket links and entered forms.
- These pages are not legal clearance. Read `docs/legal-launch-review.md`: legal operator/address, registration/licensing, business/provider DPAs and transfers, lawful bases/consent, retention/deletion and rights/breach processes still require assessment. There is no new general purge or acceptance/consent-version ledger. Existing loyalty consent remains unchanged.
- `app/ui/landing-motion.ts` owns landing-only scroll effects: one passive rAF update drives hero drift, progress and a sticky three-step narrative; eased same-page anchors preserve hash/focus and cancel on Escape, navigation keys, touch or wheel. Ordinary scrolling remains native. Reduced motion keeps all story copy visible and disables motion. All frames/listeners/observers are cleaned up. Styling is in `landing-scroll.css`, `site-footer.css` and `legal.css`; avoid collisions with inherited global styles.
- No database migration, new environment variable, cloud provisioning or payment integration is part of this follow-up. Use the usual branch/PR workflow; merge to `main` triggers Vercel. Browser checks live in `scripts/landing-legal-browser-check.mjs`; ignored evidence goes to `artifacts/landing-legal/`.
- The new legal routes are explicitly included in `proxy.ts` so nonce CSP/no-store protection applies. Browser regression checks include all four Arabic/English policy variants, fresh per-response nonces and no-store headers.

## Pricing and trial follow-up — 30 October 2026

- Packages are EGP 799 / 1,499 / 2,499 per location/month before applicable VAT; annual price is 10% lower, rounded to whole EGP. `lib/plans.ts` is the catalog. No SMS/WhatsApp package, checkout, card capture, charging or automatic renewal. Package selection saves a preference only; feature/usage limits await the paid-subscription implementation and capacity validation. Trials expose existing features and retain operational safety caps.
- Migration `20261030154738_pricing_trials.sql` is applied to hosted Ranna. New owner workspaces get one DB-timed 168-hour trial on first verified provisioning, not on unconfirmed signup. Existing workspaces retain `pilot` access. Invite/owner allowlist is unchanged; staff/loyalty signup creates no extra trial. Repeated provisioning never resets it. `registrationPlan`/`registrationCycle` are transient validated RPC preferences stripped before snapshot storage.
- Private `ranna_business_plans` has RLS and no browser grants. `/api/plan` verifies owner membership on each request; only validated package/cycle preferences are writable. The command-ledger trigger blocks new pickup/waiting/public-join intake after expiry atomically with CAS. Existing ticket completion, notifications and data access continue; selecting a plan cannot unlock access. No payment activation or automatic extension exists.
- Landing now includes bilingual ticket-shaped package cards, monthly/annual selection, signup deep links, native smooth anchors, sticky nav, finite hero animation, progressive scroll decoration and one-time reveal motion. Reduced-motion preferences disable motion. `BusinessPlan` shows the owner status and package preferences on overview/settings. Read `docs/pricing-and-trials.md` before changing this flow.
- 67 tests and production build passed; hosted trial verification used a rolled-back SQL probe. Targeted pricing browser checks cover Arabic 320px, English desktop, plan/cycle signup propagation, staff exclusion, reduced motion and expired-trial preference UI with explicit API fixtures. No new environment variables. Follow the branch/PR release workflow below.

Last updated: **30 October 2026**. This records the deployed testing environment and remaining first-client acceptance gates.

## Start here: user intent and authorization

The user wants Ranna ready for a first client on **Vercel + Supabase**, with one generic product/landing page for businesses that need queues or pickups. They corrected the initial café-only direction. Cafés, takeaway, vehicle services, retail pickup and service desks are examples of the same solution; this is not a request to merge every specialist car-wash feature.

The repository is **https://github.com/tarek-hassan-FE/Ranna.git**, with `origin` pointing there and `main` as the default/production branch. The user explicitly replaced the stale separate-push-approval rule on **30 October 2026** with the branch-and-PR workflow below. This is the current delivery instruction and supersedes historical local-only/direct-deployment notes elsewhere in this handoff.

### Current GitHub and deployment workflow

- For requested code changes, fetch the latest remote state, work on a descriptive feature branch (prefer `codex/…`), preserve existing user work, and run checks appropriate to the change.
- Commit and push the feature branch to `origin`, then create a pull request targeting `main` and share its URL. The user's implementation request is standing authorization for these steps; do not ask separately for permission to push the branch or open the PR.
- Do not push directly to `main`, force-push over others' work, or merge the PR unless the user explicitly requests that action. Leave the PR ready for review.
- Vercel's GitHub integration must connect this repository to `dodger23s-projects/ranna`, with **`main` as its production branch**. Merging a PR into `main` should automatically start a new production deployment. Feature branches may produce preview deployments.
- Use Git-driven releases for routine work. Do not manually deploy/promote production from an unmerged working tree unless the user explicitly requests an exceptional release. Never create a second deployment workflow that duplicates Vercel's existing Git integration.
- Keep env files, credentials, private demo artifacts and build output excluded from Git and deployment uploads. Do not silently upgrade plans or modify unrelated provider projects.

The earlier handoff instruction was: **“You don't have to test everything, just make sure Agents.md file has enough context so another AI agent can pickup the work.”** Work is being handed off at that boundary. Do not launch another exhaustive testing exercise. Read this file, inspect the relevant current code, and continue the user's next concrete request. A small targeted build or regression check is appropriate when required by a change.

## Provider provisioning authorization (30 October 2026)

The user subsequently requested: **“Apply the migration, and actually create the project on supabase and vercel and connect everything and deploy on vercel.”** This supersedes earlier restrictions against provider provisioning/deployment for this task. Creating the Ranna Supabase and Vercel projects, configuring environment/auth, applying both migrations, connecting the GitHub source and deploying the current application are authorized. Do not silently upgrade plans or configure unrelated resources.

Current provider state:

- Live app: **https://ranna-ashy.vercel.app**. Vercel project `dodger23s-projects/ranna`, ID `prj_xAznXxCjdC183fSIH8x7T2hzTuNg`; team `team_yvOv5yH0qOxHg1lkFlWRoZxQ`. Initial successful production deployment `dpl_6Ug4JDJpWUjJtir4vdVXpTTJpLxs`, source `58cd7fe`. Node 24, Next.js, Frankfurt functions. GitHub `main` connected; vehicle source `b819430` and hosting config `58cd7fe` pushed.
- Supabase `Ranna`, ref `fkcdjwahrgwnxhuslzbo`, Frankfurt `eu-central-1`, active/healthy, org `dbbxdjihdthdsrfzjnzy`. Both migration versions are applied. Six app tables have RLS and no anon/authenticated SELECT grants; five application RPCs deny anon/authenticated execution. Hosted security advisors report no issues.
- Ten production environment values are configured in Vercel. The user explicitly approved storing Supabase keys, ticket/VAPID/scheduler secrets in this Ranna project after an initial automatic approval review rejection. Private keys use Vercel Secret type; never print or commit them. Real values also live in ignored `.env.local`, mode 0600.
- Owner allowlist: `tarekhassan3874@gmail.com`. No password was chosen or account created on the real owner's behalf. Signup is at `/auth`; choose the business type and confirm the email. Auth site URL/callback allowlist match the stable alias; minimum password 12, email confirmation enabled, anonymous sign-in disabled.
- Custom SMTP is **not configured**. Supabase's default provider rejected template customization on this free setup. Optional templates/config are saved locally for custom SMTP. Real email confirmation/recovery delivery and cookie refresh still require acceptance; verified disposable test users do not prove email delivery.
- Supabase Cron + pg_net job `ranna-jobs-every-minute` calls `/api/jobs` every minute. Its bearer credential is encrypted in Supabase Vault as `ranna_cron_secret`; cron SQL reads it at execution, rather than embedding it in the job command. Scheduled execution and HTTP 200 were verified. Keep Vault and Vercel `CRON_SECRET` synchronized when rotating it. No Vercel cron or paid plan was enabled.
- Vercel Hobby is for non-commercial use. This deployment supports testing; commercial first-client use requires choosing an appropriate plan. Supabase remains free. Never silently upgrade either account.
- Vercel get-started guide was fetched and followed: global CLI 65.8.0 authenticated as `dodger23`; installed/enabled global plugin retained; user-wide MCP `vercel` configured at `https://mcp.vercel.com` and OAuth succeeded. This existing chat has not refreshed the new MCP tool inventory, so actual MCP tools remain unverified here. Supabase CLI 2.122.0 authenticated. CLI fallback completed provisioning; unrelated provider projects were not changed.

## Creator dashboard (30 October 2026)

- `/creator` is the product creator's private read-only dashboard; `/api/creator` independently verifies confirmed Supabase `getUser` email against the single server-only `CREATOR_EMAIL`. It never trusts tenant role, client flags, user metadata or `OWNER_EMAILS`. Empty config denies everyone. Production/local config is the user's verified address `tarekhassan3874@gmail.com`. No creator password or session was created/changed on their behalf.
- Anonymous page requests redirect to `/auth?next=creator`; sign-in returns there. Other verified users get a denied API and no dashboard page, even business owners. No tenant impersonation or destructive platform actions were added.
- Displays business counts, operationally active businesses (24h), setup/inactive state, registered verified loyalty accounts linked to the selected businesses, unique visitor phone counts/check-ins, unresolved failed push jobs, stalled service/pickup counts and grouped error events. Search/status filters and business/incident pagination; refresh every minute while visible. Counts are not paid subscription metrics.
- Private `ranna_internal_workspaces` explicitly marks only the pre-existing synthetic test center. Test data is excluded by default and can be included with a checkbox. Private `ranna_incidents` groups identical workspace/code/route events in five-minute buckets. The dashboard never returns workspace snapshots, notes, ticket capabilities, device endpoints, passwords or raw exception strings.
- Shared async `failure` records unexpected API/5xx incidents, with known workspace/route context. Validation/auth/permission errors are not application incidents. Queue settlement and push delivery failures also record events. Monitoring is best effort with a 1.5s timeout; provider-wide outages may still require provider logs. Error history begins at deployment; no claim of historical telemetry. No retention purge was silently added.
- Migration `20261030104020_creator_monitoring.sql` is applied. Both monitoring tables have RLS, no browser grants; aggregate/record RPCs are service-only. Focused access and PostgreSQL aggregate/deduplication tests pass, including demo exclusion and pagination. Build passes. Final live access checks are in ignored `artifacts/hosted/`.

## Follow-up recommendations implemented (30 October 2026)

- `lib/operations.ts` estimates waiting-list service starts from recent median service durations, current workload, called turns and available worker count. The owner supplies a fallback when history is insufficient. Estimates are ranges, never promises; no estimate is shown when all rostered workers are unavailable. Public responses expose only the current guest's estimate.
- Owner Settings now configure typical service duration and service/pickup follow-up thresholds. Persistent in-app alerts appear on owner/service screens and flag cards. They do not change status, repeat sound/toasts, or send background staff notifications.
- Customer enrollment against an unbound legacy phone card creates a private pending request. Reception/owner/combined staff review it on the reception screen, manually verify identity/card ownership, and record a note. `member.link` is blocked from the general workspace API and handled only by the scoped approval endpoint. Card balance, cycle, expiry and history are preserved; no retroactive stamps are added.
- New migration `20261030025212_operations_and_legacy_linking.sql`: private RLS-enabled `ranna_loyalty_link_requests`; approved request status, staff audit and card binding commit atomically under the workspace lock. Staff membership is rechecked by RPC. Pending requests paginate; customer sees a pending state until approval.
- Focused tests in `tests/operations.test.ts` cover estimates, flags, balance preservation, request races/deduplication, role checks and anonymous denial. Keep real SMTP/device acceptance gates from the earlier handoff.

## Guest accounts, remembered visits and test center (30 October 2026)

- Guest tickets have status-specific Arabic heroes and progress stages. Pickup stages exclude the waiting-list call step; cancellation/no-show remain distinct and acknowledgement still does not start service or complete handover.
- Push permission is browser/device based. A granted browser subscription automatically enrolls each new ticket without another permission prompt. Revoked/unsupported permission is handled; muting is per-ticket. Server enrollment still expires and is renewed per active ticket. This does not mean one permission works across different devices or iPhone install contexts.
- `lib/guest-memory.ts` remembers up to five normalized-phone profiles for 90 days on the device, with a clear action. Intake pre-fills and requires submission for every visit. Signed-in registered customers can restore their own profile across devices. No anonymous phone lookup exposes another customer's data.
- New private tables `ranna_guest_profiles` (workspace+phone, latest vehicle, check-in count) and `ranna_customer_accounts` (verified auth user, consent/account details). New migration `20261030020525_guest_profiles_and_loyalty_accounts.sql` is applied; retained snapshots/archive are backfilled without double-counting linked visits. Browser roles have no table grants. Reception/owner/combined staff use the paginated `/api/guests` directory.
- `/loyalty` and `/api/customer/loyalty` implement customer email/password signup, confirmation, sign-in, recovery, password update, consent and enrollment under the visit capability. Enrollment requires `getUser`, confirmed email and enabled business loyalty. Customer accounts do not grant staff permissions. New vehicle cards cannot be created through the staff workspace endpoint. Existing unbound phone cards are protected from automatic account takeover and require a future staff-approved migration/linking flow.
- `member.enroll` is server-only and transactional; its customer identity comes from verified auth, never request metadata. Repeated visits link an already-enrolled account only when the request has verified customer identity and its phone matches. Anonymous phone entry alone cannot claim a card. No retroactive stamps are added after collection.
- The Loyalty page starts with a real switch. Numeric fields use a shared positive-integer text input with Arabic digit normalization; server range checks remain. Reception history, service lanes, waiting lists, employee roster, team members and guest directory paginate.
- Demo identities/passwords are **only in ignored, mode-0600 `artifacts/demo/accounts.md` and `identities.json`**, never in Git. `seeded.json` identifies the isolated synthetic center. It has owner, reception, service, combined operator and registered guest accounts; synthetic examples cover each state. Never reset or delete any real center. Demo calls use manual expiry so samples persist; staff can extend an expired call before service. Demo timestamps are rebased to make the interactive sample usable; the simulation report retains its separate virtual clock.
- `scripts/day-simulation.mjs` ran a virtual 08:00–16:00 Cairo workday using all migrations and PostgreSQL CAS/role checks: 36 check-ins, 26 handovers, six repeated customer visits, one redemption, 248 commands. The harness supplies its own virtual clock to the SQL function only inside PGlite. The hosted function uses real time. Results/improvements: ignored `artifacts/demo/day-report.md`, `simulation.json`.
- Verification: 53 automated tests passed, plus targeted returning-account linkage tests; production build and 10 targeted customer browser checks passed. Browser notification/registration checks are explicit fixtures, not real phone delivery or SMTP. Final hosted checks are recorded in `artifacts/hosted/` and the final task response.
- Custom SMTP is still not configured. Real external signup/confirmation/recovery email delivery is a remaining provider dependency. Synthetic test accounts were admin-confirmed explicitly for testing and do not prove email delivery. Never disable confirmation or silently buy a provider/plan to work around it.

## Arabic mobile and QR intake update (30 October 2026)

- Registration now shows one combined car wash/detailing center category (`car_wash`); legacy `car_detailing` data remains supported. Arabic/RTL is the default document, landing, auth, join, customer and staff language; explicit English preference uses `ranna-language-v2`.
- Pickup reception creates a reserved ticket with optional staff name/notes/reference. Customer scans that ticket's QR and enters phone + model/plate. New `ticket.details` is capability-scoped, one-time, validates duplicates, preserves staff notes and exposes only an `intakePending` flag to the customer. Ready/handover is blocked until intake completes. No phone is added to public projections.
- Vehicle waiting list removes the staff data-entry form and displays the public entrance QR to owners/reception/combined operators. Customers fill `/join`; owner settings still enable/close/replace the entrance code. Disabled entrance codes are not displayed.
- New `operator` membership combines reception/service permissions with prominent mobile tabs and direct staff landing. Owner-only settings, loyalty configuration and worker assignment remain owner-only. API and transaction both enforce roles/revocation. Team access selector includes the combined role.
- Vehicle Loyalty page contains enable/disable, milestone notes, target, campaign dates and card validity; program configuration was moved from general settings. It no longer shows the new-card form.
- Owner overview now shows active waiting/called/service/ready counts, pending customer intake, overdue arrivals, longest wait, today's handovers/median service duration, an arrivals-versus-handovers chart and worker workload. Cairo calendar days, linked-visit deduplication and recent-history scope are explicit. It is not a full archive/financial reporting endpoint.
- New sources: `lib/dashboard.ts`, `app/ui/owner-dashboard.tsx`, `tests/intake.test.ts`, `scripts/intake-browser-check.mjs`. New migration `20261030012815_customer_intake_and_operator.sql` is applied to hosted Ranna. All three migrations must be applied in filename order for a new environment.
- Verification: existing 47 tests passed; 3 new intake/role/dashboard tests and the extended SQL suite passed; production build passed; 10 targeted browser checks passed at 320/390/768/1440px. Evidence is ignored `artifacts/intake-browser/`. Browser staff/customer API responses are domain-backed fixtures; see the final task result for the separate hosted QR check.

## Latest vehicle-business implementation (30 October 2026)

- Car wash / Car detailing owner signup is implemented. Metadata seeds only the initial validated preference after verified identity and owner allowlisting. Team signup uses the existing workspace. Existing snapshots remain compatible.
- The user approved the recommendations in the prior discussion, with employee rotation explicitly changed to **a dropdown in queue order, manager-selected assignment to a car/order, Ranna maintaining the queue**. These features are now deployed under the subsequent provider authorization above.
- `/join` and `/api/join` provide opt-in entrance QR intake: phone + model/plate, normalized digits/phone, scoped UUID retries, active-phone duplicate guard, and transactional per-workspace limits (20 successful joins/minute, 200/hour). Entrance capabilities are distinct from seven-day private tracking capabilities. Owners can close/replace the entrance QR; commit rechecks its current version/flags under the workspace lock.
- Vehicle waiting entries now progress `waiting → called → in_service → ready → completed`. Service start creates a linked numbered order; the original customer link continues working. Staff call/extend/skip/requeue separately from acknowledgement. Owners configure arrival grace and manual/automatic skip; called deadlines/mode are frozen. Live reads and `/api/jobs` settle due turns. The hosted Supabase minute scheduler is configured and verified.
- Owner-only employee dropdown shows sorted queue positions and busy/break/off-duty states. Assignment consumes the selected turn immediately and moves the worker to the back; out-of-order/reassignment needs a reason. Workers are released at ready, cancellation or skip. Mapping/history persist. A return to preparation cannot reclaim a worker already assigned elsewhere. Employee roster records are distinct from staff login memberships.
- Vehicle loyalty uses staff-confirmed phone-linked cards, configurable 1–30 visit milestones/staff notes, campaign dates and per-card validity. Credit occurs only on completed handover; rules/version are snapshotted for earned cycles. Expired cycles can be explicitly renewed with history retained (50-cycle cap). Completion stores the earned milestone on the archived order. Anonymous phone input never retrieves/redeems a card; customer projections show only linked progress/expiry.
- One owner-configured text promotion with optional HTTPS link/date window appears below customer status. No uploads/tracking network/payment or automatic upsell fulfillment was added.
- **Apply both migrations in filename order**: `202610290001_ranna.sql`, then `20261030001103_vehicle_workflows.sql`. The second extends the existing transaction, admission limits, role actions, linked push events, terminal archive, locked enrollment checks and due-queue discovery. Both migrations are applied to the hosted Ranna project.
- New sources: `lib/vehicle.ts`, `lib/cairo-time.ts`, `lib/queue-server.ts`, `app/ui/vehicle-workspace.tsx`, `app/ui/vehicle.css`, `app/join/`, `app/api/join/`. Full behavior/limits and acceptance steps: `docs/car-wash-roadmap.md`.
- Vehicle and hosting source are pushed to GitHub `main`. Keep `.env.local`, `artifacts/` and CLI-generated `supabase/.temp/` ignored.

## Folder boundaries

- This folder: standalone Next.js 16.3.4 + React 19, PostgreSQL/Supabase Auth, intended Vercel runtime. Independent `node_modules`, package lock, no shared symlink.
- `../prototype/`: existing owner-private Sites/Vinext/Cloudflare D1 café app and its existing Git repository. It was not migrated in place or redeployed. Its AGENTS.md had a pre-existing local modification; do not overwrite it.
- `../carwash-prototype/`: separate local-only variant. Its bays, vehicle states, timed turns and enhanced loyalty were not merged into this generic app.
- `../output/`: social/brand artifacts, not application source.
- No old database, local secrets, `.dev.vars`, Sites project identity, deployment credentials or customer data was copied here.

## What is implemented locally

- Generic Arabic/English landing, business examples, FAQ, and interactive pickup/waiting-list demos. Uses approved near-black/yellow identity, Figtree/Cairo, ticket motifs and code-native bell branding.
- Email/password authentication screens: sign-in, invite-gated signup, email confirmation (PKCE and token-hash), password recovery/update, sign-out.
- Operator-approved owners via `OWNER_EMAILS`; an empty workspace is created on first verified access. No production sample customers or reset UI.
- Current membership resolution for every authenticated request, with owner/check-in/service/display roles and server-side mutation checks. Owners add an email/role, share `/auth` manually and can revoke access. Adding a membership **does not send invitation email**.
- Individual signed customer links, no customer login. Tokens bind workspace UUID, entry UUID, kind and expiry; seven-day lifetime, HMAC signing, constant-time verification. Customer projections omit other tickets, names, notes, receipt refs, members, activities and request IDs. Waiting-list customers get an ahead count.
- Pickup and waiting-list QR generation; acknowledgement is separate from collection; customer can cancel only their own waiting entry.
- Supabase/PostgreSQL storage with bounded JSON workspace snapshots, version CAS, durable request deduplication, terminal-ticket archive, memberships, push subscriptions and outbox jobs.
- Push registration through signed ticket capability, five-device limit under a database lock, 24-hour subscription expiry, cycle-aware outbox, retry endpoint and per-subscription accepted-cycle tracking. Service worker and install manifest retain ticket access token.
- Owner setup/settings/team controls, restricted navigation, read-only display projection. Vehicle loyalty is staff-confirmed and phone-linked; generic legacy cards remain name-based. Neither is a self-service customer account/recovery system.
- Environment template, local-secret generator, environment checker, Vercel config, local CI definition and setup docs.

## Source map

| File | Responsibility |
| --- | --- |
| `app/ui/caller.tsx` | Operational UI, view routing, role-based navigation, polling, QR links, ticket/customer/queue/settings screens. Still a large inherited component; avoid sweeping unrelated refactors. |
| `app/ui/landing.tsx`, `app/ui/launch.css` | New generic bilingual landing and interactive local demos. Old landing-copy/legacy marketing CSS was removed only from this folder. |
| `app/ui/staff-settings.tsx` | Owner team access and revocation UI. |
| `app/auth/page.tsx`, `app/auth/auth.css` | Bilingual auth screens. |
| `app/api/auth/route.ts`, `app/auth/callback/route.ts`, `app/auth/confirm/route.ts` | Supabase auth and confirmation/recovery flows. |
| `lib/supabase.ts` | Server-only Supabase service client and SSR cookie client. No browser application-data client. |
| `lib/server.ts` | Verified identity, current membership, origin/body guards, error responses, signed/public context, snapshot/archive reads and token issuance. |
| `lib/access.ts` | Pure role checks, customer action whitelist, token signing/verification and privacy projections; empty production workspace. |
| `lib/model.ts` | Existing tested domain state transitions. Test/sample seed remains exported for tests; reset is denied by production APIs and absent in UI. |
| `lib/mutations.ts` | Optimistic retry loop and atomic PostgreSQL commit RPC. |
| `app/api/workspace/route.ts` | Authenticated role-scoped read/write API. |
| `app/api/ticket/route.ts` | Anonymous capability-scoped customer read/acknowledge/leave API. |
| `app/api/staff/route.ts` | Owner-only email membership assignment/revocation. |
| `lib/push.ts` | Safe endpoint validation, ready-event eligibility and encrypted Web Push helper; no D1 interface remains. |
| `lib/delivery.ts`, `app/api/jobs/route.ts` | Durable job claiming, delivery and authenticated scheduler endpoint. |
| `app/api/alerts/route.ts` | Customer subscription/config/current-event route. |
| `app/ui/customer-alerts.tsx`, `public/sw.js`, `app/api/manifest/route.ts` | Browser permission UI, live fallback/vibration, stale-event suppression and ticket-aware Home Screen link. |
| `supabase/migrations/*.sql` | Base schema and vehicle-workflow RPC changes; both applied to hosted Ranna in filename order. |
| `tests/*.test.ts` | Domain/access/push and embedded PostgreSQL migration/security/transaction tests. |
| `scripts/browser-check.mjs` | Playwright UI checks with explicit staff/customer API fixtures. Not hosted auth integration. |
| `README.md`, `docs/deployment.md`, `docs/launch-checklist.md` | Setup, architecture, limitations and remaining launch gates. |

## Invariants and access model

- Keep ready, customer acknowledgement, and collection separate. Acknowledgement must never award loyalty or collect. Return-to-preparation clears the prior alert cycle.
- `anon` and `authenticated` PostgreSQL roles have no application table/function grants; all tables have RLS enabled. Server routes use a server-only key after verifying user/capability and permissions. Do not add broad browser grants to “fix” access.
- Auth uses Supabase `getUser`; never trust incoming Sites headers or an unverified client user object. Only confirmed emails get workspace access.
- Owner emails are explicitly allowlisted; staff signup alone grants nothing. One membership email belongs to one workspace in this pilot design. No multi-branch switching, secondary owner role or self-service business provisioning.
- CAS, durable request ledger, archive write and outbox enqueue are one database transaction. Do not reintroduce last-write-wins updates or rely only on the snapshot's 100-request memory.
- Private notes/names never go to customer/display responses. Display gets no customer capabilities. Membership is rechecked during commit for staff writes.
- API mutations require a same-origin Origin header and bounded JSON body (24 KiB for workspace commands to accommodate 30 bilingual milestone notes; 8 KiB elsewhere). Secrets must stay out of client bundles and logs. Ticket URLs are bearer capabilities; keep them private, no analytics of full URLs, no-referrer responses.
- Tickets have a fixed seven-day lifetime from creation; rotating the signing key invalidates outstanding links. Individual token rotation is not implemented.
- Operational snapshot caps: 100 active pickup, 100 active waiting/vehicle entries (including in-service and ready), 100 loyalty members, 50 rotation employees; recent history 200 closed tickets/100 closed waiting entries. Terminal records are additionally archived. These are pilot limits, not proven high-volume capacity.
- Delivery is at-least-once around process failure; accepted-cycle tracking and notification tags limit repeat notifications. No universal locked-phone delivery/vibration claims.

## Commands and environment

Node 24 recommended; minimum 22.13. `npm ci`, `npm run secrets:local`, fill ignored `.env.local`, apply migration to a new Supabase project, `npm run check:env`, `npm run dev` (127.0.0.1:3000).

`npm run typecheck`, `npm test`, `npm run build`. Build/dev use webpack because a local Turbopack build stalled; the webpack build succeeded. Do not reuse the prototype's Vinext/Wrangler commands.

See `.env.example` for exact names. Real Supabase and generated app secrets are configured in ignored `.env.local`; never print it. `NEXT_PUBLIC_SITE_URL` must match the deployment; application server key and ticket/VAPID/cron secrets are server-only. `.env.local` is ignored. Deploy scripts are not run automatically.

The app's hosted setup requires email templates/SMTP, URL allowlists, approved owner emails, production keys and an authenticated scheduler calling `/api/jobs` every minute. **No scheduler is configured by `vercel.json`.** See deployment.md; do not silently enable a paid plan.

## Verification actually performed

- **Latest vehicle-workflow source:** clean `npm run build` passed, including TypeScript. All **47 tests** passed with both migrations applied in embedded PostgreSQL. The final browser run passed **28 checks** (16 existing + 12 vehicle). Reports: ignored `artifacts/browser/report.json` and `artifacts/vehicle-browser/report.json`. Vehicle UI mutation fixtures call the real domain model; hosted Supabase/auth and actual phone delivery remain unverified. Earlier verification details below are historical.
- Typecheck passed; **26 tests passed**, including seven SQL subtests in PGlite. Coverage includes forged/expired tokens, privacy projection, role restrictions, cross-business actor rejection, anonymous table/function denial, CAS/concurrent numbering, durable request dedupe, revoked staff, atomic outbox, job leases, device cap, terminal archive/cleanup, acknowledgement semantics and encrypted push.
- Before the vehicle-business change, the final incremental auth-confirm/customer/archive/QR/language edits had not had a clean production build. During the vehicle-business change, `npm run build` passed on the current source and 47 automated tests passed. See the final task report for browser verification and any subsequent edits.
- The browser script now passes **16 checks**, adding owner signup business-type payload, team signup omission and first-owner setup routing. Registration and workspace responses in these checks are explicit fixtures, not live Supabase integration. The earlier 13 checks covered: English landing 390px; waiting-list demo four steps; Arabic RTL landing 320px; English landing 1440px; sign-in 390px; Arabic signup 390px; owner settings/team UI 390px; drawer Escape; Arabic owner settings 320px; restricted Arabic check-in 320px; hidden owner settings for cashier; customer acknowledgement 320px; capability retained and acknowledgement separate from collection.
- **Staff and customer browser responses were explicit UI fixtures**. These checks are not proof of live Supabase login, emails, cross-device sync or hosted RLS. SQL tests use embedded PostgreSQL, not a hosted Supabase instance.
- Browser testing found and fixed a dev Strict Mode language preference overwrite: `initialized` now prevents writing the default language before storage hydration. Final rerun passed.
- Evidence is in ignored `artifacts/browser/report.json` and screenshots. `failure.png` is from the earlier language failure; do not present it as the final result.
- The in-app browser viewer timed out. Testing succeeded using bundled Playwright and an isolated headless installed Chrome. Script accepts `PLAYWRIGHT_MODULE`, `BROWSER_EXECUTABLE`, and `BROWSER_TEST_URL`; no user browser profile was touched.
- Hosted API checks now exercise real Supabase login/session cookies, QR join/deduplication, privacy, cross-workspace assignment rejection, employee rotation, acknowledgement, linked service start/ready/completion, one loyalty stamp at handover and the scheduler endpoint. Both disposable users and their records were removed. Evidence: ignored `artifacts/hosted/live-check-report.json`. Actual phone scans, locked-phone delivery, production load and exhaustive accessibility remain untested. The in-app browser timed out; local UI checks remain fixture based.

## Targeted next steps, subject to the next user request

1. Review the current local vehicle feature changes. The final clean build and targeted checks passed; rerun only as justified by subsequent changes. Do not repeat every earlier test without cause.
2. When the user is ready to configure providers, use their separate dev Supabase project and validate actual signup/confirmation/recovery/cookie refresh, owner provisioning, staff assignment/revocation, second-tenant isolation, and anonymous QR end-to-end. Do not claim “first-client ready” before this succeeds.
3. Review remaining operational details: subscription registration during simultaneous terminal transitions; retry job updates during concurrent enrollment; display-role read privacy; staff add/revoke race handling. These are review targets. The vehicle migration now checks subscription activity under the workspace lock, including in-service guests, and client requeue changes trigger re-enrollment of remembered subscriptions. Hosted notification acceptance is still pending.
4. Consider improving signed-in staff landing routing (currently a restricted “Open my screen” page), waiting-list action visibility and long-name/keyboard layouts only if relevant to the next task. Current API permissions enforce restrictions even when a button is disabled.
5. Agree and implement data retention/cleanup, backup/restore and monitoring for sustained use; request ledger/archive/completed jobs are currently unbounded. Add platform rate limits appropriate to traffic. Do not silently purge audit data.
6. Complete real-device acceptance on the authorized HTTPS deployment. The hosted scheduler is already active; verify the actual email flows after custom SMTP configuration. Provider authorization is recorded above.

Earlier plugin access restrictions were superseded by authenticated CLI access and the explicit provisioning authorization above. Never infer authorization to modify unrelated projects or billing.


## Security hardening handoff — 30 October 2026

The current security task changes **local source only**; no hosted migration, Auth setting, Git push, or deployment was performed. Read `docs/security-audit.md` for the complete file map and rollout requirements. Dependencies are now Next.js **16.4.3**, Zod **4.6.7**, with pinned Supabase SDK versions. `lib/validation.ts` sets Zod `jitless` before schema creation to avoid CSP eval probes; keep app/lib Zod imports through that module.

New migration `20261030110358_security_hardening.sql` adds private durable rate counters/RPC. **Apply it before deploying**: limited routes fail closed with 503 when the RPC is missing. `supabase/config.toml` sets email `otp_expiry=900`; this is not applied to hosted Auth and also shortens signup confirmation links. No new env vars. TICKET_SIGNING_SECRET is domain-separated for counters/recovery permissions. Do not rotate it casually: active ticket links would expire immediately.

Auth cookies are HttpOnly, production Secure and SameSite=Lax. Password changes require a verified Supabase recovery exchange plus a signed 15-minute permission bound to user and session; `reset=1` alone is insufficient. Supabase remains responsible for bcrypt hashing and one-use email tokens; cost >=12 is **not verified/configurable by this app**. Do not implement parallel password/token storage. Sign-out bypasses login budgets and surfaces provider failures.

`proxy.ts` enforces nonce CSP for all current page routes, root layout waits for a request, and HTML is private/no-store. This sacrifices static HTML caching. Script unsafe-eval is development-only; inline styles remain allowed for React/Base UI. APIs use restrictive CSP; existing no-referrer is intentionally retained for bearer ticket URLs. Strict body/query schemas reject unknown/duplicate input. Known legacy settings fields are validated/discarded so they cannot overwrite dedicated queue/loyalty configuration.

Secret scanners print metadata only. `npm run security:scan` scans source, reachable local refs and built client assets; `npm run security:history` requires official TruffleHog and disables live key verification. TruffleHog 3.99.7 found only the deliberate `user:pass` URL in tests/push.test.ts, commit32df1e03b7cb07b52edffd5973b4d864fd031895 line11. No real leak/mandatory key rotation was identified. Local ignored demo credentials remain synthetic test fixtures; retire/remove them after testing. An old broad browser script has a stale English settings assertion; use the focused security browser script for CSP/request-hardening verification. Do not claim hosted SMTP/recovery was tested by local fixtures.

Final security validation: typecheck, all **65 tests**, production build and **15 focused browser security checks** passed. Evidence: ignored `artifacts/security/browser.json`. Checks cover normal-page CSP/hydration at320px, blocked parser-injected script, malformed/oversized/cross-origin requests and anonymous creator/staff/jobs denial. Npm audit has zero known vulnerabilities; source/reachable-history/client scans have zero real-key findings (235 history blobs,48 client files,5 private env values). Loopback Origin handling reconciles Next's localhost normalization with actual127.0.0.1 Host on the same port only. Temporary test server was stopped; no hosted settings changed.


## Authorized hosted security rollout — 30 October 2026 (latest)

This section supersedes earlier local-only security notes. The user explicitly authorized applying the migration/Auth expiry and then answered **Yes, deploy the security changes**. Migration `20261030110358_security_hardening.sql` is now **applied** to Supabase project fkcdjwahrgwnxhuslzbo; do not apply its SQL manually again. Hosted transactional allow/block, RLS and service-only grants passed. Hosted Auth readback confirms `otp_expiry=900`, email confirmations enabled, and custom SMTP disabled. Undeclared Auth settings, MFA, scheduler Vault secrets and existing app env values were preserved. No new environment variables.

Vercel production deployment **dpl_HK4G7xuDUh8c84gEg8R6NmtUCnoC** is READY and promoted to https://ranna-ashy.vercel.app in dodger23s-projects/ranna. Source was deployed from the verified working tree, **not committed/pushed to GitHub**; do not let a future Git deployment omit these local security changes. `.vercelignore` explicitly excludes env files, private artifacts and build caches; upload inventory was checked. The current branch-and-PR workflow above authorizes publishing requested changes; do not push directly to main or merge without an explicit merge request.

Hosted checks passed: demo-owner password sign-in, secure HttpOnly SameSite=Lax cookies, owner workspace access, denial of creator access to a tenant owner, and rejection of password reset from an ordinary session. Only the testing session was revoked afterward. All **15 focused browser security checks** passed against the public production URL. The generated deployment URL is Vercel-protected; unauthenticated redirects there are not app failures. Use `vercel curl` for protected verification without disabling protection.

Email delivery is **not verified**: no SMTP host/provider is configured, and confirmation/resend plus recovery requests for a disposable unconfirmed synthetic user were rejected with HTTP400. The disposable user was removed. A pending async user question asks for the sending domain/provider (not credentials). Do not claim real signup/recovery email readiness or disable confirmation. Supabase's remaining advisor warning is `auth_leaked_password_protection`; do not silently upgrade plans. See docs/security-rollout.md and ignored artifacts/security/hosted-*.json.
