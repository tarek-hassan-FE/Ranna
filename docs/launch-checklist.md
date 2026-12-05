# Release handoff — 30 October 2026

The user authorized provider provisioning and deployment after the initial code handoff. The app is deployed for testing at https://ranna-ashy.vercel.app. See `../AGENTS.md` for standing rules and provider identifiers, and `handoffs/` for history.

## Completed locally

- Generic business-neutral landing and operations vocabulary, Arabic/English, mobile-first styling.
- Supabase auth/server access, role-scoped staff routes, signed individual customer links, PostgreSQL migration and transactional write path.
- Notification outbox/retry endpoint, customer-aware manifest/service worker, staff permissions UI and waiting-list QR handoff.
- 47 automated tests pass, including current base + vehicle SQL migrations in PGlite. Typecheck and the webpack build pass. Recheck the final task report for any later source edits.
- 16 existing browser checks plus 12 vehicle-workflow browser checks pass. The vehicle fixtures call the real domain model for mutations. Landing/auth were real local UI; staff/customer data were explicit fixtures. Screenshot/report evidence: `artifacts/browser/` (ignored).
- Local environment/deployment docs and CI configuration prepared. The initial application was pushed to GitHub. Vehicle and hosting configuration are pushed, Supabase is provisioned, and Vercel is deployed.

## Before a first-client release

- [x] Clean production build and targeted vehicle/domain/SQL/browser regression checks. Repeat only for subsequent changes.
- [x] Apply both migrations to hosted Ranna; verify table/RPC grants, security advisors, real API integration and password login with SSR cookies using disposable users.
- [ ] Complete actual email confirmation/recovery/refresh and real staff assignment/revocation acceptance.
- [x] Configure authorized Supabase/Vercel projects, stable HTTPS alias and approved owner address.
- [ ] Configure custom SMTP; verify actual owner/staff confirmation and recovery emails and session refresh.
- [x] Configure and verify the one-minute authenticated Supabase retry/queue-expiry scheduler (scheduled HTTP 200). Vercel cron remains absent.
- [ ] Verify two-device pickup and waiting-list flows, anonymous QR, acknowledgement and physical handover.
- [ ] Verify Android and iPhone supported/denied permissions, Home Screen flow, locked-phone alerts, stale events and reconnects; retain live-page fallback.
- [ ] Agree operating limits, customer-data retention, backup/restore, monitoring and request rate limits.
- [ ] Verify staff-confirmed phone/card linking, milestones, expiry/renewal and redemption; agree the reception verification/consent process. No self-service account/recovery is implemented.
- [ ] Verify entrance QR enable/disable/replace, duplicate and repeated joins, arrival deadlines/automatic skips/requeue, and two-manager employee assignment.
- [ ] Verify the original waiting link follows in-service/ready/completed, and workers release at ready without losing assignment history.
- [ ] Verify scheduled offers and both waiting/order notification cycles on real devices.

## Optional browser rerun

`scripts/browser-check.mjs` requires Playwright and Chrome/Chromium. Install tooling separately if needed; it is not a runtime dependency. `PLAYWRIGHT_MODULE` can point to an existing Playwright module, `BROWSER_EXECUTABLE` to a browser executable, and `BROWSER_TEST_URL` defaults to `http://127.0.0.1:3000`. The script writes screenshots/report to `artifacts/browser/`.

Do not report the fixture-based browser checks as hosted Supabase or real-phone verification.

The additional `scripts/vehicle-browser-check.mjs` uses the same browser environment variables and writes evidence to `artifacts/vehicle-browser/`. It checks intake validation, private tracking, sorted manual rotation, service completion/loyalty, owner policy forms, offer content and narrow Arabic layout.
