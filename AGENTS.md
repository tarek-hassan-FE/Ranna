<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Ranna — production project guide

Standalone Next.js 16 + React 19 app for business queues, service check-in
and pickups, deployed on Vercel with Supabase (PostgreSQL + Auth). Arabic-first,
mobile-first, bilingual. This folder is the production app; sibling prototype
folders are earlier products and live read-only.

Last updated: **4 November 2026**. Dated work records live in
[`docs/handoffs/`](docs/handoffs/); read the newest one before continuing work.

## How this file is organised

This file holds only rules that stay true: authorization, folder boundaries,
access model, invariants, source map and commands. Every line here is sent
with every request, so dated work records do not belong in it.

- Recent work, verification numbers and past decisions: [`docs/handoffs/`](docs/handoffs/).
- Record new work with the `/handoff` command, which writes to `docs/handoffs/`.
- Update `AGENTS.md` directly only when an invariant, command, source-map entry
  or the current provider state changes.

---

## Start here: user intent and authorization

The user wants Ranna ready for a first client on **Vercel + Supabase**, with one generic product/landing page for businesses that need queues or pickups. They corrected the initial café-only direction. Cafés, takeaway, vehicle services, retail pickup and service desks are examples of the same solution; this is not a request to merge every specialist car-wash feature.

The repository is **https://github.com/tarek-hassan-FE/Ranna.git**, with `origin` pointing there and `main` as the default/production branch. The user explicitly replaced the stale separate-push-approval rule on **30 October 2026** with the branch-and-PR workflow below. This is the current delivery instruction and supersedes historical local-only/direct-deployment notes elsewhere in this handoff.

### Current GitHub and deployment workflow

- For requested code changes, fetch the latest remote state and create a descriptive feature branch (prefer `codex/…`) from the latest `develop`; preserve existing user work and run checks appropriate to the change.
- Commit and push the feature branch to `origin`, then create a pull request targeting `develop` and share its URL. The user's implementation request is standing authorization for these steps; do not ask separately for permission to push the branch or open the PR.
- Integrate reviewed feature PRs into `develop`. When a set of changes is ready for production, create a separate pull request from `develop` to `main`; do not push directly to `main`, force-push over others' work, or merge the production PR unless the user explicitly requests that action. Leave PRs ready for review.
- Vercel's GitHub integration must connect this repository to `dodger23s-projects/ranna`, with **`main` as its production branch**. Only `develop` should create Vercel Preview deployments; all other feature branches should have Git deployments disabled. Only updates merged to `main` should create Production deployments. Do not change Vercel's production branch to `develop`.
- Use Git-driven releases for routine work. Do not manually deploy/promote production from an unmerged working tree unless the user explicitly requests an exceptional release. Never create a second deployment workflow that duplicates Vercel's existing Git integration.
- Keep env files, credentials, private demo artifacts and build output excluded from Git and deployment uploads. Do not silently upgrade plans or modify unrelated provider projects.

The earlier handoff instruction was: **“You don't have to test everything, just make sure Agents.md file has enough context so another AI agent can pickup the work.”** Work is being handed off at that boundary. Do not launch another exhaustive testing exercise. Read this file, inspect the relevant current code, and continue the user's next concrete request. A small targeted build or regression check is appropriate when required by a change.

## Provider provisioning authorization (30 October 2026)

The user subsequently requested: **“Apply the migration, and actually create the project on supabase and vercel and connect everything and deploy on vercel.”** This supersedes earlier restrictions against provider provisioning/deployment for this task. Creating the Ranna Supabase and Vercel projects, configuring environment/auth, applying both migrations, connecting the GitHub source and deploying the current application are authorized. Do not silently upgrade plans or configure unrelated resources.

Current provider state:

- Free preview environment (4 November 2026): Supabase `Ranna Preview`, ref `brjynlhrzvowjyobuwhx`, Frankfurt, separate empty database/Auth with all 28 current migrations applied. Vercel Preview values are scoped to Git branch `develop`, with independent signing/VAPID/scheduler secrets and preview auth callback URLs. Production remains `fkcdjwahrgwnxhuslzbo`. HouseMates was explicitly paused by the user to free the second Free project slot. No paid branching or plan upgrade. Preview has no scheduled jobs/custom SMTP; see `docs/handoffs/2026-11-04-preview-environment.md`.

- Live app: **https://ranna-ashy.vercel.app**. Vercel project `dodger23s-projects/ranna`, ID `prj_xAznXxCjdC183fSIH8x7T2hzTuNg`; team `team_yvOv5yH0qOxHg1lkFlWRoZxQ`. GitHub `main` is the production branch (latest production deployment source ref verified as `main`); `vercel.json` allows Git deployments only on `develop` and `main`. Node 24, Next.js, Frankfurt functions. Vehicle source `b819430` and hosting config `58cd7fe` pushed.
- Supabase `Ranna`, ref `fkcdjwahrgwnxhuslzbo`, Frankfurt `eu-central-1`, active/healthy, org `dbbxdjihdthdsrfzjnzy`. Both migration versions are applied. Six app tables have RLS and no anon/authenticated SELECT grants; five application RPCs deny anon/authenticated execution. Hosted security advisors report no issues.
- Ten production environment values are configured in Vercel. The user explicitly approved storing Supabase keys, ticket/VAPID/scheduler secrets in this Ranna project after an initial automatic approval review rejection. Private keys use Vercel Secret type; never print or commit them. Real values also live in ignored `.env.local`, mode 0600.
- Owner allowlist: `tarekhassan3874@gmail.com`. No password was chosen or account created on the real owner's behalf. Signup is at `/auth`; choose the business type and confirm the email. Auth site URL/callback allowlist match the stable alias; minimum password 12, email confirmation enabled, anonymous sign-in disabled.
- Custom SMTP is **not configured**. Supabase's default provider rejected template customization on this free setup. Optional templates/config are saved locally for custom SMTP. Real email confirmation/recovery delivery and cookie refresh still require acceptance; verified disposable test users do not prove email delivery.
- Supabase Cron + pg_net job `ranna-jobs-every-minute` calls `/api/jobs` every minute. Its bearer credential is encrypted in Supabase Vault as `ranna_cron_secret`; cron SQL reads it at execution, rather than embedding it in the job command. Scheduled execution and HTTP 200 were verified. Keep Vault and Vercel `CRON_SECRET` synchronized when rotating it. No Vercel cron or paid plan was enabled.
- Vercel Hobby is for non-commercial use. This deployment supports testing; commercial first-client use requires choosing an appropriate plan. Supabase remains free. Never silently upgrade either account.
- Vercel get-started guide was fetched and followed: global CLI 65.8.0 authenticated as `dodger23`; installed/enabled global plugin retained; user-wide MCP `vercel` configured at `https://mcp.vercel.com` and OAuth succeeded. This existing chat has not refreshed the new MCP tool inventory, so actual MCP tools remain unverified here. Supabase CLI 2.122.0 authenticated. CLI fallback completed provisioning; unrelated provider projects were not changed.

## Folder boundaries

- This folder: standalone Next.js 16.3.4 + React 19, PostgreSQL/Supabase Auth, intended Vercel runtime. Independent `node_modules`, package lock, no shared symlink.
- `../prototype/`: existing owner-private Sites/Vinext/Cloudflare D1 café app and its existing Git repository. It was not migrated in place or redeployed. Its AGENTS.md had a pre-existing local modification; do not overwrite it.
- `../carwash-prototype/`: separate local-only variant. Its bays, vehicle states, timed turns and enhanced loyalty were not merged into this generic app.
- `../output/`: social/brand artifacts, not application source.
- No old database, local secrets, `.dev.vars`, Sites project identity, deployment credentials or customer data was copied here.

## What is implemented locally

- Generic Arabic/English landing, business examples, FAQ, and interactive pickup/waiting-list demos. Uses the Offset ink identity (forest ink, citron, pale lilac, warm paper; faceless doodle bell and offset-fill doodles in `app/ui/doodles.tsx`), Figtree/Cairo.
- Email/password authentication screens: sign-in, invite-gated signup, email confirmation (PKCE and token-hash), password recovery/update, sign-out.
- Operator-approved owners via `OWNER_EMAILS`; an empty workspace is created on first verified access. No production sample customers or reset UI.
- Current membership resolution for every authenticated request, with owner/check-in/service/display roles and server-side mutation checks. Owners add an email/role, share `/auth` manually and can revoke access. Adding a membership **does not send invitation email**.
- Individual signed customer links, no customer login. Tokens bind workspace UUID, entry UUID, kind and expiry; seven-day lifetime, HMAC signing, constant-time verification. Customer projections omit other tickets, names, notes, receipt refs, members, activities and request IDs. Waiting-list customers get an ahead count.
- Pickup and waiting-list QR generation; acknowledgement is separate from collection; customer can cancel only their own waiting entry.
- Supabase/PostgreSQL storage with bounded JSON workspace snapshots, version CAS, durable request deduplication, terminal-ticket archive, memberships, push subscriptions and outbox jobs.
- Push registration through signed ticket capability, five-device limit under a database lock, 24-hour subscription expiry, cycle-aware outbox, retry endpoint and per-subscription accepted-cycle tracking. Service worker and install manifest retain ticket access token.
- Owner setup/settings/team controls, restricted navigation, read-only display projection. Vehicle loyalty is staff-confirmed and phone-linked; generic legacy cards remain name-based. Neither is a self-service customer account/recovery system.
- Environment template, local-secret generator, environment checker, Vercel config, local CI definition and setup docs.

## Product UI

Use [the product design language](docs/product-design-language.md) for operational screens, owner setup and guest check-in. It defines spacing ownership, element choice, state feedback and bilingual layout.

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
- Owner emails are explicitly allowlisted; staff signup alone grants nothing. Each membership email belongs to one business. The primary workspace holds the plan and roles. Owners can access all branches of their business, while staff are limited to explicitly assigned branches, with the primary branch as the legacy default. Branch queues, visits, capabilities and employee rosters remain separate.
- CAS, durable request ledger, archive write, wash-pass reservations or redemptions, and outbox enqueue are one database transaction. Policy acknowledgements retain the published version with the visit. Do not reintroduce last-write-wins updates or rely only on the snapshot's 100-request memory.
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

## Verification gates

Run these; do not trust counts quoted in older handoff files.

| Gate | Command | Proves |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | Types only |
| Unit + embedded PostgreSQL | `npm test` | Domain rules and real SQL against PGlite (not hosted Supabase) |
| Build | `npm run build` | Production bundle, includes typecheck |
| Browser | `npm run test:e2e` | Shipped UI in Chromium and WebKit against synthetic API fixtures |
| Secrets | `npm run security:scan` | No configured secret pattern in source or built client assets |

A green browser suite is not hosted auth, RLS, email, push delivery or a
physical phone. Say which gate actually ran.

## Detailed history

See [`docs/handoffs/README.md`](docs/handoffs/README.md) for the dated index.
