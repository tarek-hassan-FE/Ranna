# Ranna · رنّة

A bilingual, mobile-first queue and pickup app for businesses. This is the standalone **Next.js + Supabase** migration, configured for **Vercel**. It is separate from the existing Sites café demo and the local car-wash prototype.

**Status: deployed for testing at [ranna-ashy.vercel.app](https://ranna-ashy.vercel.app).** GitHub `main` is connected to Vercel; all six Supabase migrations and the minute queue/notification scheduler are applied. Sign up at [/auth](https://ranna-ashy.vercel.app/auth) with the approved owner address `tarekhassan3874@gmail.com`, choose your business type and confirm your email. Custom SMTP and real-device acceptance remain required before first-client rollout. Vercel Hobby is currently used for non-commercial testing. See [deployment details](docs/deployment.md) and [remaining acceptance gates](docs/launch-checklist.md).

## What is included

- Business-neutral landing page with interactive pickup and waiting-list demonstrations.
- Email/password sign-in, verified-email signup for approved owners and invited staff, password recovery, and sign-out.
- One business workspace per owner; isolated data and server-enforced owner/check-in/service/display permissions.
- Pickup QR tickets with optional staff name/notes; customers enter their own phone and vehicle after scanning. Waiting-list intake uses a shared entrance QR.
- Arabic by default, with English available; mobile reception/service tabs for staff with combined access.
- Owner dashboard with live workload, recorded daily activity, a traffic chart and worker distribution.
- Approximate wait ranges, configurable in-app follow-up alerts and staff-approved legacy loyalty card linking.
- A creator-only `/creator` dashboard for platform activity and sanitized operational monitoring, protected by `CREATOR_EMAIL`.
- Customer links signed for a single ticket and valid for seven days; customer responses exclude other customers, phone numbers, receipt references, staff notes and full loyalty records; a staff-linked card exposes only the customer’s own progress and expiry.
- Distinct ready, acknowledged, and collected facts; a new readiness cycle clears the previous acknowledgement.
- Optional notifications, supported page vibration, a numbers-only display, and a durable push outbox with retries.
- Business settings, owner-managed staff access and revocation, optional waiting list, and optional staff-managed loyalty stamps.
- Car wash/detailing check-in QR, phone/vehicle intake, timed arrival policy, explicit service lifecycle and owner-selected employee rotation.
- Guest accounts for opt-in loyalty, remembered customer details, a private phone-based visit directory and paginated operations.
- Dedicated owner Loyalty configuration for milestones/campaign dates/card expiry and a scheduled customer offer card.
- Empty real workspaces: no sample customers, no demo-reset action.
- PostgreSQL migrations, environment template, local-secret generator, Vercel configuration, local CI definition, and tests.

Ranna manages customer queues and handovers. It does not manage bookings, payments, menus, inventory, car-wash bays, workshop repairs, or automatic POS imports. Vehicle service tracking and employee assignment are included; bay scheduling and payroll are not.

## Local setup

Use Node 24 (minimum 22.13). This folder is the application root.

```sh
npm ci
npm run secrets:local
```

The second command creates an ignored `.env.local`, generates independent ticket/cron/VAPID secrets, and preserves values already set. It does not contact any service. Fill in the Supabase project values, your verified owner email(s), application URL and an operator contact for `VAPID_SUBJECT`. Never put the Supabase secret key in a variable beginning with `NEXT_PUBLIC_`.

Apply all SQL files in `supabase/migrations/` in filename order (base schema, then vehicle workflows) to a **new Supabase project**, then complete the auth configuration in [docs/deployment.md](docs/deployment.md). There is no import of the old demo database.

```sh
npm run check:env
npm run dev
```

Open `http://127.0.0.1:3000`. Landing and authentication screens render without a configured project, but authenticated and customer data routes fail closed until configuration is complete.

```sh
npm run typecheck
npm test
npm run build
```

Tests run against an embedded PostgreSQL engine (PGlite), without Docker or live credentials. Before your first push, install the Playwright browsers with `npx playwright install chromium webkit`. See the [browser testing guide](docs/e2e-testing.md) for local setup and reports.

## First business

1. Put the owner's verified email in `OWNER_EMAILS` and restart/redeploy after changing environment values.
2. The owner uses `/auth` → “New here? Create an account” → “Registering my business,” chooses Car wash or Car detailing, and confirms their email.
3. Sign in and complete business setup. Vehicle workspaces start with waiting enabled. In Settings, set waiting rules, enable QR self check-in, add rotation employees, and optionally enable/configure loyalty and the customer offer.
4. In Settings → Team access, add each employee’s email and role. Share the `/auth` link with them. This action records access; **it does not send invitation email**.
5. Each invited team member chooses “Joining an existing team,” creates and verifies their own account. Rotation employees are separate records and do not require logins. Owners can revoke access; routes recheck it on every request, including database commit permissions.
6. Create a test ticket, open its QR in a signed-out browser, mark ready from another device, acknowledge as the customer, then confirm handover as staff.

An email belongs to one workspace in this pilot release. Owners are operator-approved rather than publicly self-provisioned. Multi-branch switching and delegated owner roles are not implemented.

## Roles

| Role | Access |
| --- | --- |
| Owner | Workspace overview, all operations, settings, staff management and loyalty |
| Check-in (`cashier`) | Create pickup tickets/waiting entries, link confirmed loyalty cards, create/redeem cards and renew expired cycles |
| Service team (`counter`) | View operational tickets and waiting entries; ready/call/correct/cancel/collect/start service |
| Display | Read-only active numbers and business instructions; no customer names, notes, receipts or ticket access tokens |
| Customer | Their own signed ticket only; acknowledge the current alert or leave their own waiting-list entry |

## Architecture

The browser talks to Next.js route handlers, never directly to application tables. Routes verify Supabase Auth users with `getUser`, then resolve current membership. The server-only Supabase key accesses RLS-protected tables; `anon` and `authenticated` roles have no table or privileged-function grants. This is a backend-mediated access model, not a client-side Supabase data client.

Operational state is a bounded JSON workspace snapshot in PostgreSQL, with a compare-and-swap version. A transaction persists the updated snapshot, a durable request ledger, closed-ticket archive, and push outbox. This keeps the existing tested workflow semantics while adding tenant and customer access. It is suitable for a limited pilot, not a normalized high-volume analytics design.

Limits: 100 active pickup tickets, 100 active waiting entries, 100 loyalty cards, 50 rotation employees; 200 closed pickup tickets and 100 closed waiting entries in the live snapshot. Closed entries are also archived. Completed customer links can read an archived entry during the seven-day link lifetime. The overview reflects recent snapshot history, not lifetime totals. The ledger and archives require a retention policy before ongoing production use.

See [docs/deployment.md](docs/deployment.md) for setup, notifications, environment separation and operational responsibilities.

## Vehicle operations

See [docs/car-wash-roadmap.md](docs/car-wash-roadmap.md) for the implemented rules, limits and acceptance checklist. Entrance QR links are public, versioned join capabilities; the owner can replace them. Private customer tracking links still expire seven days after entry creation. Online check-in is opt-in, with transactional admission limits of 20 joins/minute and 200/hour per workspace and one active entry per normalized phone number.

Employee selection is manual: the owner chooses from a dropdown in rotation order. Assigning advances that employee to the back; busy/on-break/off-duty employees cannot be assigned. Workers become available when the vehicle is ready. Assignment history remains on the order. Customer calls, service start, readiness, acknowledgement and completion are separate transitions.

The `/api/jobs` scheduler now handles automatic skips as well as notification retries. Live workspace/customer requests also settle overdue automatic turns. A configured scheduler is required for unattended processing. Loyalty requires staff-confirmed linking; phone entry alone never reveals or redeems an existing card. The customer page shows only progress on a card staff linked to that specific visit.

## Security hardening

See [docs/security-audit.md](docs/security-audit.md) for the file-by-file review, deployment order, managed-auth limitations, rate limits, secret scan commands, and rotation procedure. Apply the security migration before deploying the hardened source.

The authorized security rollout is recorded in [docs/security-rollout.md](docs/security-rollout.md). The migration and 900-second Auth expiry are applied to the hosted Ranna project; the hardened app is deployed. Real mail delivery awaits SMTP configuration.

## Delivery workflow

Changes are committed and pushed on feature branches with a pull request targeting `main`. Vercel's existing GitHub integration deploys production automatically after a PR merges into `main`; feature branches may receive preview deployments. Routine work does not push directly to `main` or manually deploy an unmerged working tree. See `AGENTS.md` for the current standing authorization.
