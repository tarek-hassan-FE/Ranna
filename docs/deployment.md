# Deployment — Vercel and Supabase

The repository is `tarek-hassan-FE/Ranna`; use this folder as the application root.

## Current hosted environment — 30 October 2026

- App: https://ranna-ashy.vercel.app; Vercel project `dodger23s-projects/ranna`, Node 24, Frankfurt functions, GitHub `main` connected.
- Database/Auth: [Supabase Ranna](https://supabase.com/dashboard/project/fkcdjwahrgwnxhuslzbo), Frankfurt, ref `fkcdjwahrgwnxhuslzbo`. All six migrations applied; RLS/grant checks and security advisors passed.
- All ten production environment values are set; server keys, signing key, private VAPID key and scheduler key are Secret variables. Never copy real settings into source control or preview environments.
- Auth URL allowlist is configured, email confirmation required, minimum password 12. Approved owner: `tarekhassan3874@gmail.com`; the owner sets their own password at `/auth`.
- Supabase Cron/pg_net job `ranna-jobs-every-minute` is active and its HTTP 200 response verified. `ranna_cron_secret` in Vault must match Vercel `CRON_SECRET` on rotation. Vault grants were not broadened. This provider-specific setup is separate from the portable app migrations.
- Custom SMTP remains pending. Default Supabase email delivery is restricted; this setup rejected custom template changes until SMTP is connected. `supabase/config.smtp.example.toml` and `supabase/templates/` hold optional settings to merge after SMTP configuration. Do not disable confirmations as a workaround.
- Hobby hosting remains for non-commercial testing; select a suitable Vercel plan before commercial use. No paid upgrade was made.

The remaining sections describe configuration for reproducing the environment. Existing migration history must be respected; do not reapply migrations manually or create duplicate projects.

## Supabase

1. Create separate development and production projects. Choose a suitable region for the first client and document backup/restore arrangements.
2. Apply `supabase/migrations/202610290001_ranna.sql` then `supabase/migrations/20261030001103_vehicle_workflows.sql`, then `supabase/migrations/20261030012815_customer_intake_and_operator.sql`, then `supabase/migrations/20261030020525_guest_profiles_and_loyalty_accounts.sql`, then `supabase/migrations/20261030025212_operations_and_legacy_linking.sql`, then `supabase/migrations/20261030104020_creator_monitoring.sql`, each once using the project's SQL editor or your normal migration runner. The base migration creates only `ranna_*` objects; the vehicle migration extends transactional permissions, admission limits, notification enrollment and queue discovery; it is intended for a new project. Do not point it at the old Cloudflare D1 database.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, the publishable key and the server-only `SUPABASE_SECRET_KEY` (or legacy service-role key) in the application environment.
4. Enable email/password auth and email confirmation. Set the Site URL to the exact application URL, and allow the corresponding `/auth/callback` and `/auth/confirm` URLs. Configure a production email provider before client onboarding; do not rely on default development email delivery limits.
5. Recommended confirmation template: point the email confirmation link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`. Recovery template: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`. The token-hash route permits confirmation from another browser. The PKCE `/auth/callback` route is also supported for same-browser flows.
6. Set `OWNER_EMAILS` to the operator-approved owner addresses. Verified users outside this list must have an active staff membership to access any business data. Direct signup through Supabase alone does not grant application access.
7. Set appropriate Supabase authentication rate limits and monitor failed sign-ins. Add platform rate limits for public/authentication endpoints for the pilot's traffic profile.

Never expose a server key in a browser variable, logs, source control or a customer ticket. Neither the service key nor private VAPID key is imported by client components.

## Vercel

- The project is already linked and GitHub connected. For another environment, use Next.js and this folder as the root.
- `vercel.json` supplies `npm ci` and `npm run build`. Node 24 is recommended. The build uses webpack; the local Turbopack build stalled, while the webpack build completed.
- Set all values from `.env.example`. Use a stable HTTPS `NEXT_PUBLIC_SITE_URL`, independent production secrets and production Supabase credentials. Never point untrusted preview branches at production data.
- Do not set a static-export mode. Authentication, data access, customer links, and pushes require server functions.
- Customer QR links use the current browser origin. Test on the final production domain rather than issuing client tickets from preview URLs.
- Preview deployment protection may prevent anonymous customer access; validate that signed-out users can open their own ticket on the production deployment.
- Changing `TICKET_SIGNING_SECRET` invalidates all outstanding customer links. Keep it stable across routine deployments. The current release supports emergency all-link revocation by rotation, not individual link rotation.

## Notifications and retries

Set all three VAPID values; `npm run secrets:local` generates a keypair for development. Generate independent production values and store them in environment settings. `VAPID_SUBJECT` should be an operator-controlled `mailto:` or HTTPS contact.

Ready/called transitions atomically create an outbox job. The mutation route attempts delivery immediately. For retries without further staff activity, configure a trusted scheduler to call:

- `GET https://YOUR_DOMAIN/api/jobs`
- Header `Authorization: Bearer YOUR_CRON_SECRET`
- Every minute, with no overlapping runs beyond the job lease.

The portable Vercel configuration does not enable a scheduler; the current hosted project uses the verified Supabase Cron job above. If using Vercel Cron, confirm the current plan permits the required frequency before enabling it. Supabase Cron or another authenticated scheduler may also be used. A scheduler is a launch requirement for unattended retries **and automatic waiting-list skips**. The endpoint settles up to 50 overdue workspaces per run, then drains notification jobs. Live workspace/ticket/check-in requests also settle overdue turns; a closed browser is not a timer service.

Jobs have a 60-second lease, a maximum of five attempts, and a five-minute relevance window. Closed or acknowledged tickets suppress pending alerts. Each subscription records its last accepted ready cycle to avoid repeating successful sends during a partial retry; delivery still has at-least-once semantics if a process fails after a provider accepts a send and before its receipt is saved. The service worker uses a cycle-specific notification tag and checks current status to suppress stale alerts.

Subscriptions expire after 24 hours, are capped at five devices per ticket, and are removed at collection/cancellation/completed service/no-show. Vehicle subscriptions remain active through `in_service`, and enrollment checks the live entry under the workspace lock to avoid terminal-transition races. Expired subscription cleanup runs during enrollment. An owner changing a ticket does not guarantee notification delivery; the live ticket page is the fallback.

Browser support, permission, device settings, network and OS policy affect delivery. Real Android/iPhone scanning, Home Screen installation, locked-phone alerts and vibration must be tested on the actual HTTPS deployment before promising them to a client.

## Operations for the first client

- Keep production and test Supabase data, ticket keys and VAPID keys separate.
- Enable project backups appropriate to the pilot; test restoring into a separate project. Exports of the closed-ticket archive are not a complete database backup.
- Agree retention for customer names/notes, closed-ticket archive, request ledger, completed push jobs and expired subscriptions. This release does not silently delete these audit records. Implement a retention job matching the agreed policy before sustained use.
- Monitor failed API requests and overdue outbox jobs. Do not log ticket capability query strings, raw subscription endpoints, private notes, passwords or server keys.
- Provide an operator contact and a fallback process if the internet or either provider is unavailable. Never hand over an item based solely on a push alert; staff confirm the physical handover.
- One owner/workspace and one branch per account. 100 active tickets/queue entries is an enforced pilot limit. Do not promise high-volume or multi-branch behavior without additional load testing and schema work.
- Vehicle loyalty uses normalized phone numbers and requires staff-confirmed card linking/redemption. It supports milestone notes, campaign dates and per-card validity. Customer tracking shows only linked-card progress; a self-service account, phone verification, recovery and consent ledger are not implemented. Agree the reception verification process before enabling it. Legacy generic cards remain name based.

## Reference documentation

- [Supabase cookie-based server authentication](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Vercel Git deployments](https://vercel.com/docs/git)

## Vehicle workflow rollout

After applying both migrations in development, verify QR join/close/replace behavior, a repeated request, two managers assigning simultaneously, customer acknowledgement versus arrival, manual/automatic deadline expiry, requeue at the end, start/ready/complete, milestone notes and expiry/renewal. Confirm both the original waiting link and an order link update and receive supported alerts through service.

Owners configure policy in Settings. Changing arrival rules leaves already-called deadlines intact. Employee assignment advances rotation immediately; ready vehicles release workers, while assignment history is retained. Only owners assign employees or change policy. Check-in staff can manage confirmed customer cards; service staff can call, extend and start service.

Public join admission is enforced in the PostgreSQL transaction: 20 successful joins/minute and 200/hour per workspace, plus the 100-active-entry limit and active-phone duplicate guard. This complements, and does not replace, hosting-level abuse controls for all requests. No SMS/WhatsApp or advertising network is connected. Promotion links use HTTPS and do not inherit tracking capabilities or referrers.

## Creator access

Set server-only `CREATOR_EMAIL` to exactly one verified account. `/creator` and `/api/creator` both enforce this; missing config fails closed. This is independent of business owner allowlisting. Production is configured for `tarekhassan3874@gmail.com`. Sign in with that account at `/auth?next=creator`. Monitoring history starts at deployment and does not replace provider outage logs.
