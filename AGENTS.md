<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Ranna — production project guide

Standalone Next.js 16 + React 19 app for business queues, service check-in
and pickups, deployed on Vercel with Supabase (PostgreSQL + Auth). Arabic-first,
mobile-first, bilingual.

**This file is sent with every request.** Keep only standing rules and current
provider identifiers here. Dated work goes in [`docs/handoffs/`](docs/handoffs/)
(format in its README; read the newest before continuing work).

## Workflow and authorization

Repository: https://github.com/tarek-hassan-FE/Ranna.git (`origin`).

- For requested code changes: fetch, branch from the latest `develop` (prefer `codex/…`), preserve existing user work, run checks appropriate to the change, then commit, push and open a PR into `develop` and share its URL. A request to implement is standing authorization for this.
- Production releases are a separate `develop` → `main` PR. Never push to `main`, force-push over others' work, or merge the production PR unless explicitly asked.
- Vercel's Git integration deploys: `main` → Production, `develop` → Preview, other branches disabled. Keep `main` as the production branch. No manual production deploys unless explicitly requested, and no second deployment workflow.
- Keep env files, credentials, private demo artifacts and build output out of Git and uploads.
- Never silently upgrade a plan or touch unrelated provider projects.
- Targeted build/regression checks are enough; no exhaustive testing unless asked.

## Folder boundaries

This folder is the production app, with its own `node_modules` and lockfile.
Sibling folders are not part of it: treat `../prototype/` (older D1 café app,
with local modifications) and `../carwash-prototype/` as read-only; `../output/`
holds brand artifacts.

## Providers

| Item | Value |
| --- | --- |
| Live app | https://ranna-ashy.vercel.app |
| Vercel | `dodger23s-projects/ranna`, `prj_xAznXxCjdC183fSIH8x7T2hzTuNg`, team `team_yvOv5yH0qOxHg1lkFlWRoZxQ`, Hobby (non-commercial only) |
| Supabase production | `Ranna`, `fkcdjwahrgwnxhuslzbo`, `eu-central-1`, Free |
| Supabase preview | `Ranna Preview`, `brjynlhrzvowjyobuwhx`, separate data/Auth/secrets; Vercel values scoped to `develop`; no scheduled jobs or custom SMTP |
| Scheduler | Supabase Cron `ranna-jobs-every-minute` calls `/api/jobs`; bearer is Vault `ranna_cron_secret`, keep in sync with Vercel `CRON_SECRET`. `vercel.json` configures none |
| Email | Custom SMTP not configured; real confirmation/recovery delivery still needs acceptance |
| Owners | Allowlisted through `OWNER_EMAILS` |

## Invariants and access model

- Keep ready, customer acknowledgement, and collection separate. Acknowledgement must never award loyalty or collect. Return-to-preparation clears the prior alert cycle.
- `anon` and `authenticated` PostgreSQL roles have no application table/function grants; all tables have RLS enabled. Server routes use a server-only key after verifying user/capability and permissions. Do not add broad browser grants to “fix” access.
- Auth uses Supabase `getUser`; never trust incoming Sites headers or an unverified client user object. Only confirmed emails get workspace access.
- Owner emails are explicitly allowlisted; staff signup alone grants nothing. Each membership email belongs to one business. The primary workspace holds the plan and roles. Owners can access all branches of their business, while staff are limited to explicitly assigned branches, with the primary branch as the legacy default. Branch queues, visits, capabilities and employee rosters remain separate.
- CAS, durable request ledger, archive write, wash-pass reservations or redemptions, and outbox enqueue are one database transaction. Policy acknowledgements retain the published version with the visit. Do not reintroduce last-write-wins updates or rely only on the snapshot's 100-request memory.
- Private notes/names never go to customer/display responses. Display gets no customer capabilities. Membership is rechecked during commit for staff writes.
- Paired station phones get no names or price list. With a signed-in worker (or none required), a pickup phone gets full mobiles and the selected services' prices, and a reception phone gets the selected services' prices and notes for cars waiting to start; mobiles are masked everywhere else. Only a reception phone may request a guest tracking link, for a car it can see (`phoneTrackingGuest`).
- API mutations require a same-origin Origin header and bounded JSON body (24 KiB for workspace commands to accommodate 30 bilingual milestone notes; 8 KiB elsewhere). Secrets must stay out of client bundles and logs. Ticket URLs are bearer capabilities; keep them private, no analytics of full URLs, no-referrer responses.
- Tickets have a fixed seven-day lifetime from creation; rotating the signing key invalidates outstanding links. Individual token rotation is not implemented.
- Operational snapshot caps: 100 active pickup, 100 active waiting/vehicle entries (including in-service and ready), 100 loyalty members, 50 rotation employees; recent history 200 closed tickets/100 closed waiting entries. Terminal records are additionally archived. These are pilot limits, not proven high-volume capacity.
- Delivery is at-least-once around process failure; accepted-cycle tracking and notification tags limit repeat notifications. No universal locked-phone delivery/vibration claims.

## Commands and environment

Node 24. `npm ci`, `npm run secrets:local`, fill ignored `.env.local` (names in
`.env.example`), apply `supabase/migrations/` in filename order,
`npm run check:env`, `npm run dev` (127.0.0.1:3000). Build and dev use webpack
(Turbopack stalled locally).

`.env.local` holds real secrets: never print or commit it. The service key and
ticket/VAPID/cron secrets are server-only; `NEXT_PUBLIC_SITE_URL` must match the
deployment.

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

## Where to look

- UI work: [product design language](docs/product-design-language.md) for operational screens, owner setup and guest check-in.
- Code: `app/ui/` (screens), `app/api/` (route handlers), `lib/server.ts` (identity, guards), `lib/access.ts` (roles, tokens, projections), `lib/model.ts` (state transitions), `lib/mutations.ts` (atomic commit), `lib/delivery.ts` (push jobs), `supabase/migrations/`, `tests/`.
- Setup and release: `README.md`, `docs/deployment.md`, `docs/launch-checklist.md`.
