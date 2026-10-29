# Release handoff — 30 October 2026

The user requested code preparation and a clear AI-agent handoff, not deployment or exhaustive testing. See `../AGENTS.md` for the authoritative implementation map and continuation priorities.

## Completed locally

- Generic business-neutral landing and operations vocabulary, Arabic/English, mobile-first styling.
- Supabase auth/server access, role-scoped staff routes, signed individual customer links, PostgreSQL migration and transactional write path.
- Notification outbox/retry endpoint, customer-aware manifest/service worker, staff permissions UI and waiting-list QR handoff.
- 26 automated tests passed; typecheck passed. A webpack production build passed before the final incremental edits.
- 13 browser checks passed. Landing/auth were real local UI; staff/customer data were explicit fixtures. Screenshot/report evidence: `artifacts/browser/` (ignored).
- Local environment/deployment docs and CI configuration prepared. Nothing was provisioned, pushed or deployed.

## Before a first-client release

- [ ] Final clean build of the latest source; narrowly targeted regression checks for subsequent changes.
- [ ] Apply migration to a development Supabase project and validate real API integration, auth confirmation/recovery/refresh, permissions and cross-tenant access rejection.
- [ ] Configure production Supabase/Vercel, final HTTPS domain, email delivery and approved owner address only when authorized.
- [ ] Configure and verify the one-minute authenticated retry scheduler. No cron is enabled in supplied Vercel config.
- [ ] Verify two-device pickup and waiting-list flows, anonymous QR, acknowledgement and physical handover.
- [ ] Verify Android and iPhone supported/denied permissions, Home Screen flow, locked-phone alerts, stale events and reconnects; retain live-page fallback.
- [ ] Agree operating limits, customer-data retention, backup/restore, monitoring and request rate limits.
- [ ] Leave loyalty disabled unless the pilot has an appropriate staff verification/consent process; no customer wallet/recovery is implemented.

## Optional browser rerun

`scripts/browser-check.mjs` requires Playwright and Chrome/Chromium. Install tooling separately if needed; it is not a runtime dependency. `PLAYWRIGHT_MODULE` can point to an existing Playwright module, `BROWSER_EXECUTABLE` to a browser executable, and `BROWSER_TEST_URL` defaults to `http://127.0.0.1:3000`. The script writes screenshots/report to `artifacts/browser/`.

Do not report the fixture-based browser checks as hosted Supabase or real-phone verification.
