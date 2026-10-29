<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Ranna — generic production migration handoff

Last updated: **30 October 2026**. This is a local implementation handoff, not a production-release certification.

## Start here: user intent and authorization

The user wants Ranna ready for a first client on **Vercel + Supabase**, with one generic product/landing page for businesses that need queues or pickups. They corrected the initial café-only direction. Cafés, takeaway, vehicle services, retail pickup and service desks are examples of the same solution; this is not a request to merge every specialist car-wash feature.

On **30 October 2026**, the user authorized pushing this folder to **https://github.com/tarek-hassan-FE/Ranna.git**, superseding the earlier instruction to keep repository work local. Local Git initialization, committing this source and pushing to that specified repository are authorized. Cloud provisioning and deployment still require new authorization. The user switched the CLI to `tarek-hassan-FE`; access was verified and the target repository was empty before the initial push. This folder is initialized on `main` with `origin` set to the URL above. Verify remote state before subsequent pushes; never force-push over existing work.

The earlier handoff instruction was: **“You don't have to test everything, just make sure Agents.md file has enough context so another AI agent can pickup the work.”** Work is being handed off at that boundary. Do not launch another exhaustive testing exercise. Read this file, inspect the relevant current code, and continue the user's next concrete request. A small targeted build or regression check is appropriate when required by a change.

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
- Owner setup/settings/team controls, restricted navigation, read-only display projection. Loyalty is an optional staff-managed name-based stamp ledger, not a production customer wallet.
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
| `supabase/migrations/202610290001_ranna.sql` | New-project schema, permissions and transactional RPCs. Not applied to a hosted project. |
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
- API mutations require a same-origin Origin header and bounded JSON body. Secrets must stay out of client bundles and logs. Ticket URLs are bearer capabilities; keep them private, no analytics of full URLs, no-referrer responses.
- Tickets have a fixed seven-day lifetime from creation; rotating the signing key invalidates outstanding links. Individual token rotation is not implemented.
- Operational snapshot caps: 100 active pickup, 100 active waiting, 100 loyalty members; recent history 200 closed tickets/100 closed waiting entries. Terminal records are additionally archived. These are pilot limits, not proven high-volume capacity.
- Delivery is at-least-once around process failure; accepted-cycle tracking and notification tags limit repeat notifications. No universal locked-phone delivery/vibration claims.

## Commands and environment

Node 24 recommended; minimum 22.13. `npm ci`, `npm run secrets:local`, fill ignored `.env.local`, apply migration to a new Supabase project, `npm run check:env`, `npm run dev` (127.0.0.1:3000).

`npm run typecheck`, `npm test`, `npm run build`. Build/dev use webpack because a local Turbopack build stalled; the webpack build succeeded. Do not reuse the prototype's Vinext/Wrangler commands.

See `.env.example` for exact names. No real Supabase env is configured in this folder. `scripts/local-secrets.mjs` was authored but not used to introduce deployment secrets. `NEXT_PUBLIC_SITE_URL` must match the deployment; application server key and ticket/VAPID/cron secrets are server-only. `.env.local` is ignored. Deploy scripts are not run automatically.

The app's hosted setup requires email templates/SMTP, URL allowlists, approved owner emails, production keys and an authenticated scheduler calling `/api/jobs` every minute. **No scheduler is configured by `vercel.json`.** See deployment.md; do not silently enable a paid plan.

## Verification actually performed

- Typecheck passed; **26 tests passed**, including seven SQL subtests in PGlite. Coverage includes forged/expired tokens, privacy projection, role restrictions, cross-business actor rejection, anonymous table/function denial, CAS/concurrent numbering, durable request dedupe, revoked staff, atomic outbox, job leases, device cap, terminal archive/cleanup, acknowledgement semantics and encrypted push.
- `npm run build -- --webpack` succeeded before the final incremental auth-confirm route, customer archive helper, waiting-list QR and language-persistence edits. **The very latest source has not had a final clean production build.** Typecheck/tests passed subsequently before the last language effect edit; browser compilation and checks exercised that edit.
- The final browser script passed 13 checks: English landing 390px; waiting-list demo four steps; Arabic RTL landing 320px; English landing 1440px; sign-in 390px; Arabic signup 390px; owner settings/team UI 390px; drawer Escape; Arabic owner settings 320px; restricted Arabic check-in 320px; hidden owner settings for cashier; customer acknowledgement 320px; capability retained and acknowledgement separate from collection.
- **Staff and customer browser responses were explicit UI fixtures**. These checks are not proof of live Supabase login, emails, cross-device sync or hosted RLS. SQL tests use embedded PostgreSQL, not a hosted Supabase instance.
- Browser testing found and fixed a dev Strict Mode language preference overwrite: `initialized` now prevents writing the default language before storage hydration. Final rerun passed.
- Evidence is in ignored `artifacts/browser/report.json` and screenshots. `failure.png` is from the earlier language failure; do not present it as the final result.
- The in-app browser viewer timed out. Testing succeeded using bundled Playwright and an isolated headless installed Chrome. Script accepts `PLAYWRIGHT_MODULE`, `BROWSER_EXECUTABLE`, and `BROWSER_TEST_URL`; no user browser profile was touched.
- No end-to-end live Supabase/project test, actual phone scan, locked-phone delivery, production load test or exhaustive accessibility audit was done.

## Targeted next steps, subject to the next user request

1. Review latest changed files and run one final clean build when resuming implementation; do not repeat every earlier test without cause.
2. When the user is ready to configure providers, use their separate dev Supabase project and validate actual signup/confirmation/recovery/cookie refresh, owner provisioning, staff assignment/revocation, second-tenant isolation, and anonymous QR end-to-end. Do not claim “first-client ready” before this succeeds.
3. Review remaining operational details: subscription registration during simultaneous terminal transitions; retry job updates during concurrent enrollment; display-role read privacy; staff add/revoke race handling. These are review targets, not known verified failures.
4. Consider improving signed-in staff landing routing (currently a restricted “Open my screen” page), waiting-list action visibility and long-name/keyboard layouts only if relevant to the next task. Current API permissions enforce restrictions even when a button is disabled.
5. Agree and implement data retention/cleanup, backup/restore and monitoring for sustained use; request ledger/archive/completed jobs are currently unbounded. Add platform rate limits appropriate to traffic. Do not silently purge audit data.
6. Real-device acceptance and optional scheduler setup happen on an authorized HTTPS deployment later. No provider resources or deployment are currently authorized; GitHub publication to the repository above is authorized.

The Vercel and Supabase plugin catalog returned “disabled by admin” during this session. GitHub repository work was subsequently authorized as recorded above. Do not treat that authorization as permission to provision providers or deploy.
