# Ranna · رنّة

A bilingual, mobile-first queue and pickup app for businesses. This is the standalone **Next.js + Supabase** migration, configured for **Vercel**. It is separate from the existing Sites café demo and the local car-wash prototype.

**Status: locally prepared migration, not a deployed or real-device-certified service.** No GitHub repository has been created and nothing has been pushed or deployed. The release checks and remaining first-client steps are in [docs/launch-checklist.md](docs/launch-checklist.md).

## What is included

- Business-neutral landing page with interactive pickup and waiting-list demonstrations.
- Email/password sign-in, verified-email signup for approved owners and invited staff, password recovery, and sign-out.
- One business workspace per owner; isolated data and server-enforced owner/check-in/service/display permissions.
- Numbered pickup tickets and a waiting list, with individual QR links that work without a customer account.
- Customer links signed for a single ticket and valid for seven days; customer responses exclude names, receipt references, staff notes, loyalty records and other tickets.
- Distinct ready, acknowledged, and collected facts; a new readiness cycle clears the previous acknowledgement.
- Optional notifications, supported page vibration, a numbers-only display, and a durable push outbox with retries.
- Business settings, owner-managed staff access and revocation, optional waiting list, and optional staff-managed loyalty stamps.
- Empty real workspaces: no sample customers, no demo-reset action.
- PostgreSQL migrations, environment template, local-secret generator, Vercel configuration, local CI definition, and tests.

Ranna manages customer queues and handovers. It does not manage bookings, payments, menus, inventory, car-wash bays, workshop jobs, or automatic POS imports. Examples on the landing page are use cases, not specialist workflow modules.

## Local setup

Use Node 24 (minimum 22.13). This folder is the application root.

```sh
npm ci
npm run secrets:local
```

The second command creates an ignored `.env.local`, generates independent ticket/cron/VAPID secrets, and preserves values already set. It does not contact any service. Fill in the Supabase project values, your verified owner email(s), application URL and an operator contact for `VAPID_SUBJECT`. Never put the Supabase secret key in a variable beginning with `NEXT_PUBLIC_`.

Apply `supabase/migrations/202610290001_ranna.sql` to a **new Supabase project**, then complete the auth configuration in [docs/deployment.md](docs/deployment.md). There is no import of the old demo database.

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

Tests run against an embedded PostgreSQL engine (PGlite); Docker and live credentials are not required. Browser checks are separate and require Playwright/Chrome; see the launch checklist.

## First business

1. Put the owner's verified email in `OWNER_EMAILS` and restart/redeploy after changing environment values.
2. The owner uses `/auth` → “Invited? Create your account” and confirms their email.
3. Sign in, open Settings, and enter the business name, branch and collection instructions. Enable the waiting list if required.
4. In Settings → Team access, add each employee’s email and role. Share the `/auth` link with them. This action records access; **it does not send invitation email**.
5. Each employee creates and verifies their own account. Owners can revoke access; routes recheck it on every request, including database commit permissions.
6. Create a test ticket, open its QR in a signed-out browser, mark ready from another device, acknowledge as the customer, then confirm handover as staff.

An email belongs to one workspace in this pilot release. Owners are operator-approved rather than publicly self-provisioned. Multi-branch switching and delegated owner roles are not implemented.

## Roles

| Role | Access |
| --- | --- |
| Owner | Workspace overview, all operations, settings, staff management and loyalty |
| Check-in (`cashier`) | Create pickup tickets and waiting entries; share customer links; associate existing loyalty cards |
| Service team (`counter`) | View operational tickets and waiting entries; ready/call/correct/cancel/collect/start service |
| Display | Read-only active numbers and business instructions; no customer names, notes, receipts or ticket access tokens |
| Customer | Their own signed ticket only; acknowledge the current alert or leave their own waiting-list entry |

## Architecture

The browser talks to Next.js route handlers, never directly to application tables. Routes verify Supabase Auth users with `getUser`, then resolve current membership. The server-only Supabase key accesses RLS-protected tables; `anon` and `authenticated` roles have no table or privileged-function grants. This is a backend-mediated access model, not a client-side Supabase data client.

Operational state is a bounded JSON workspace snapshot in PostgreSQL, with a compare-and-swap version. A transaction persists the updated snapshot, a durable request ledger, closed-ticket archive, and push outbox. This keeps the existing tested workflow semantics while adding tenant and customer access. It is suitable for a limited pilot, not a normalized high-volume analytics design.

Limits: 100 active pickup tickets, 100 active waiting entries, 100 loyalty cards; 200 closed pickup tickets and 100 closed waiting entries in the live snapshot. Closed entries are also archived. Completed customer links can read an archived entry during the seven-day link lifetime. The overview reflects recent snapshot history, not lifetime totals. The ledger and archives require a retention policy before ongoing production use.

See [docs/deployment.md](docs/deployment.md) for setup, notifications, environment separation and operational responsibilities.
