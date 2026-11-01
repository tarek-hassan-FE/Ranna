# Packages and seven-day trials

One subscription is proposed per business location. Prices are in EGP before applicable VAT:

| Package | Monthly | Annual (10% discount, rounded to EGP) | Staff | Monthly tickets |
| --- | ---: | ---: | ---: | ---: |
| Starter | 799 | 8,629 | 3 | 750 |
| Growth | 1,499 | 16,189 | 10 | 2,500 |
| Business | 2,499 | 26,989 | 25 | 5,000 |

Starter proposes QR intake, queue/pickup, browser notifications and dashboard. Growth adds loyalty, employee rotation and promotional banners. Business adds higher allowances, assisted onboarding and priority support. Selected package features and allowances apply during both trials and pilots. There is no payment gateway, checkout, card collection, charge, automatic renewal or paid activation. Capacity and commercial operations still need validation before paid launch. Existing operational snapshot safety caps still apply. SMS/WhatsApp are excluded from packages.

`lib/plans.ts` is the shared price catalog; `app/ui/pricing.tsx` renders it for landing and owner settings. Monthly/annual selection flows through signup into an initial preference. `POST /api/plan` changes the selected package and its limits (without payment) after current verified membership, origin/body validation and rate limiting. It cannot change access mode or trial dates. The owner settings/overview explain trial status and show the end time in Cairo time.

Business signup remains invitation/allowlist restricted. **First verified owner workspace provisioning** starts a single, database-timed 168-hour trial. Email confirmation delays do not consume it. Staff and customer loyalty accounts do not create additional trials; repeat sign-in/provisioning and preference changes do not restart it. User-editable metadata is used only as a validated package preference, never to grant ownership, paid status or trial duration.

Migration `20261030154738_pricing_trials.sql` adds the private RLS-enabled `ranna_business_plans` table and trigger functions. It is applied to hosted Ranna (`fkcdjwahrgwnxhuslzbo`); no environment changes are needed. Existing businesses were backfilled as `pilot` so this release does not unexpectedly close ongoing client testing. The migration must precede application deployment.

The new `202610310001_plan_roles_shifts.sql` migration adds package enforcement and usage reporting. **Applied to hosted Ranna on 31 October 2026 after the user explicitly approved the migration.** The migration ledger records version `202610310001`. Hosted read-only checks verified the usage RPC, server-only permissions, Admin commit authorization, staff-cap trigger, intake index and matching usage counts across both workspaces. The migration prerequisite for PR #4 is resolved; merging/deployment remains separate. No new environment variables are required.

Usage counts durable ledger rows marked `billed` during the Cairo calendar month: staff `ticket.create`/`guest.create` when created, and entrance-QR visits (`guest.join`) only when service first starts (`guest.start` of a `source:"qr"` guest, once). QR check-ins that never start (including spam cleared with `guest.cancelQr`) cost nothing. New intake is still blocked at the cap; starting visits already in the queue is not, so a month can end slightly above the cap by at most the queued QR visits. Rows before migration `20261101170000_qr_spam_protection.sql` keep their original charge. Cancellations, completed tickets and client retries do not reduce or duplicate usage. The workspace CAS row lock serializes intake; the ledger trigger enforces the cap in the same transaction as state/outbox updates. The UI warns at 80%, links to package selection, and pauses new pickup ticket creation at the cap. Existing visits can finish. Selecting another package retains monthly usage and trial dates. Staff limits count active non-owner login accounts; a downgrade preserves existing staff but blocks additions/reactivation above its limit.

Starter disables loyalty enrollment/configuration/stamps, rotation/shifts and promotions; server mutations, SQL guards and customer projections enforce this. Saved data remains for later upgrade. Growth/Business unlock these features. Disabling UI controls includes tap/focus upgrade guidance, since hover alone does not work on phones. No actual charges are made when changing packages.

After expiry, the command-ledger trigger rejects `ticket.create`, `guest.create` and `guest.join` in the same transaction as the workspace CAS, so changes roll back atomically. Existing records, ticket details, notification enrollment, service assignment, handovers and owner configuration remain accessible. Accepted request retries remain idempotent. No automatic deletion, payment, subscription activation or self-service extension exists. The owner is asked to contact Ranna to discuss continuing the pilot. Any exceptional extension requires a separately authorized operator/database action; do not change dates through browser APIs.

Landing changes use native anchor scrolling, sticky navigation, finite hero/ticket motion, one-time intersection reveals, hover feedback and progressive scroll-position decoration. There is no animation library, forced scrolling or hidden content when JavaScript/animation support is unavailable. Reduced-motion preferences disable smooth scrolling and motion, including changes made while the page is open. Arabic remains the default; English and small-screen layouts are retained.

Verification: 67 automated tests and production build passed. Focused trial tests cover grandfathering, fixed expiry, repeated provisioning, browser-role denial, atomic rejection, continued ticket completion and idempotent retries. Hosted SQL probes validated creation/expiry/guards inside a rolled-back transaction; no synthetic user was retained. Browser evidence is saved under ignored `artifacts/pricing-browser/`; auth and owner UI responses in that script are explicit fixtures, not proof of email delivery or real checkout. Existing SMTP and real-device acceptance gates remain.

Delivery: branch/PR to `main`; merging triggers the existing Vercel integration. No direct production deployment for this work.
