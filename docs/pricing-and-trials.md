# Packages and seven-day trials

One subscription is proposed per business location. Prices are in EGP before applicable VAT:

| Package | Monthly | Annual (10% discount, rounded to EGP) | Staff | Monthly tickets |
| --- | ---: | ---: | ---: | ---: |
| Starter | 799 | 8,629 | 3 | 750 |
| Growth | 1,499 | 16,189 | 10 | 2,500 |
| Business | 2,499 | 26,989 | 25 | 5,000 |

Starter covers core operations. Growth adds loyalty, employee assignment/rotation, shifts and scheduled customer offers. Business adds higher allowances, monthly performance/visit records, CSV exports and optional report emails (delivery requires provider setup). Assisted onboarding and priority-support guarantees are not advertised: there is no support SLA or automated entitlement for them. Selected package features and allowances apply during both trials and pilots. There is no payment gateway, checkout, card collection, charge, automatic renewal or paid activation. Capacity and commercial operations still need validation before paid launch. Existing operational snapshot safety caps still apply. SMS/WhatsApp are excluded from packages.

## Feature review — 3 November 2026

The prices and allowances above remain unchanged. Staff allowances count active non-owner team-access records (including pending logins); the owner is additional. Roster employees are separate from login accounts and retain the existing safety caps.

| Implemented feature | Starter | Growth | Business |
| --- | --- | --- | --- |
| Entrance QR, direct pickup QR, staff intake, queue/call/start/ready/handover, key custody | Yes | Yes | Yes |
| Browser push, optional install/pairing, private guest tracking and remembered details | Yes | Yes | Yes |
| Live owner dashboard, guest directory/insights, estimates/follow-up flags | Yes | Yes | Yes |
| Team roles/permissions, owner feature switches, read-only display | Yes | Yes | Yes |
| Payment instructions and customer-ticket preview (no payment processing) | Yes | Yes | Yes |
| Employee assignment, shifts and rotation | — | Yes | Yes |
| Verified-account loyalty, enrollment, daily handover stamps and visit rewards | — | Yes | Yes |
| Scheduled promotional offer on guest tickets | — | Yes | Yes |
| Monthly reports, historical visit records, performance/guest/employee CSV exports | — | — | Owner only |
| Optional monthly performance email | — | — | Owner only; provider setup required |

Account confirmation still depends on real email delivery. Browser push needs device permission/enrollment and supported browsers. Payment instructions do not collect money. Neither assisted onboarding nor priority support is a software-enforced entitlement. There is no multi-location subscription, SMS, WhatsApp or payment gateway in any tier.

`plans[].features` and `hasPlanFeature` in `lib/plans.ts` define the capability matrix used by pricing, UI locks, mutation guards, public/staff projections and report access/delivery. The legacy `premium` usage-RPC field is retained for compatibility but never authorizes a capability. Unknown/missing package IDs fail closed; signup's `validPlan` fallback must never be used for authorization. Role and owner-switch checks still apply in addition to package access. Trials and pilots use their currently approved package; a pending upgrade grants nothing. Receipts remain records of manual payments, not automatic subscription activation.

`20261103185427_plan_feature_guards.sql` is **applied to hosted Ranna** (`fkcdjwahrgwnxhuslzbo`) as version `20261103185427` on 3 November 2026, after the user requested applying pending migrations. The final dry-run reports no pending migrations. A rolled-back synthetic service-role probe verified Starter command/snapshot denial, core access and Growth access; installed trigger/function permissions were verified. No production client data, package selection, Vault secret or billing state was changed. It extends command enforcement for `visit.redeem` and `loyalty.void`, locks the plan row during commits, and adds an invoker snapshot trigger preventing premium mutations disguised as core actions (including implicit legacy assignment activation, roster/program/offer edits, card changes, new assignment/link history and passive handover stamps). Browser roles cannot execute the guard functions. Existing SQL staff/monthly caps remain the authority; tests compare all three packages to the shared catalog.

After downgrade, runtime projections disable assignment, loyalty and offers. Core mutations use that view and restore saved premium configuration before persistence, so saving business details cannot erase loyalty settings or an offer. Existing visits can start/finish, retaining prior assignment/card history even if a saved employee is now off duty; no new assignment or stamp is granted. The database keeps queue/key/role/loyalty validations and permits only that existing-history carryover. An upgrade restores saved configuration; a deliberate owner pause remains paused.

`lib/plans.ts` is the shared price catalog; `app/ui/pricing.tsx` renders it for landing and owner settings. Monthly/annual selection flows through signup into an initial preference. `POST /api/plan` creates a plan/cycle change request after current verified owner membership, origin/body validation and rate limiting. The current plan and limits stay active until the creator approves it at `/creator/places`. Rejection preserves the current plan. Neither decision changes access mode, trial dates, receipts or monthly usage. Initial signup preferences are unchanged. The owner settings/overview explain trial status and show the end time in Cairo time.

Business signup remains invitation/allowlist restricted. **First verified owner workspace provisioning** starts a single, database-timed 168-hour trial. Email confirmation delays do not consume it. Staff and customer loyalty accounts do not create additional trials; repeat sign-in/provisioning and preference changes do not restart it. User-editable metadata is used only as a validated package preference, never to grant ownership, paid status or trial duration.

Migration `20261030154738_pricing_trials.sql` adds the private RLS-enabled `ranna_business_plans` table and trigger functions. It is applied to hosted Ranna (`fkcdjwahrgwnxhuslzbo`); no environment changes are needed. Existing businesses were backfilled as `pilot` so this release does not unexpectedly close ongoing client testing. The migration must precede application deployment.

The new `202610310001_plan_roles_shifts.sql` migration adds package enforcement and usage reporting. **Applied to hosted Ranna on 31 October 2026 after the user explicitly approved the migration.** The migration ledger records version `202610310001`. Hosted read-only checks verified the usage RPC, server-only permissions, Admin commit authorization, staff-cap trigger, intake index and matching usage counts across both workspaces. The migration prerequisite for PR #4 is resolved; merging/deployment remains separate. No new environment variables are required.

Usage counts durable ledger rows marked `billed` during the Cairo calendar month: staff `ticket.create`/`guest.create` when created, and entrance-QR visits (`guest.join`) only when service first starts (`guest.start` of a `source:"qr"` guest, once). QR check-ins that never start (including spam cleared with `guest.cancelQr`) cost nothing. New intake is still blocked at the cap; starting visits already in the queue is not, so a month can end slightly above the cap by at most the queued QR visits. Rows before migration `20261101170000_qr_spam_protection.sql` keep their original charge. Cancellations, completed tickets and client retries do not reduce or duplicate usage. The workspace CAS row lock serializes intake; the ledger trigger enforces the cap in the same transaction as state/outbox updates. The UI warns at 80%, links to package selection, and pauses new pickup ticket creation at the cap. Existing visits can finish. Selecting another package retains monthly usage and trial dates. Staff limits count active non-owner login accounts; a downgrade preserves existing staff but blocks additions/reactivation above its limit.

Starter disables loyalty enrollment/configuration/stamps, rotation/shifts and promotions; server mutations, SQL guards and customer projections enforce this. Saved data remains for later upgrade. Growth/Business unlock these features. Disabling UI controls includes tap/focus upgrade guidance, since hover alone does not work on phones. No actual charges are made when changing packages.

After expiry, the command-ledger trigger rejects `ticket.create`, `guest.create` and `guest.join` in the same transaction as the workspace CAS, so changes roll back atomically. Existing records, ticket details, notification enrollment, service assignment, handovers and owner configuration remain accessible. Accepted request retries remain idempotent. No automatic deletion, payment, subscription activation or self-service extension exists. The owner is asked to contact Ranna to discuss continuing the pilot. Any exceptional extension requires a separately authorized operator/database action; do not change dates through browser APIs.

Landing changes use native anchor scrolling, sticky navigation, finite hero/ticket motion, one-time intersection reveals, hover feedback and progressive scroll-position decoration. There is no animation library, forced scrolling or hidden content when JavaScript/animation support is unavailable. Reduced-motion preferences disable smooth scrolling and motion, including changes made while the page is open. Arabic remains the default; English and small-screen layouts are retained.

Verification: 67 automated tests and production build passed. Focused trial tests cover grandfathering, fixed expiry, repeated provisioning, browser-role denial, atomic rejection, continued ticket completion and idempotent retries. Hosted SQL probes validated creation/expiry/guards inside a rolled-back transaction; no synthetic user was retained. Browser evidence is saved under ignored `artifacts/pricing-browser/`; auth and owner UI responses in that script are explicit fixtures, not proof of email delivery or real checkout. Existing SMTP and real-device acceptance gates remain.

Delivery: branch/PR to `main`; merging triggers the existing Vercel integration. No direct production deployment for this work.
