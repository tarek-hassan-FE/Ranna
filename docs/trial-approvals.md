# Trial request approvals

After this PR is merged and Vercel deploys it, open `/creator`, then **طلبات التجربة** (`/creator/requests`). Only the verified account matching server-side `CREATOR_EMAIL` can access the page or its API.

New business owners register through the existing wizard and confirm their email. Their private request appears automatically, with email-confirmation state, package preference and request time. Approve is unavailable until their email is confirmed; Reject is available for pending requests. Both decisions require a review dialog and are recorded with reviewer ID and timestamp. Filters cover pending, approved, rejected and all requests, with email search and 12 requests per page. Decisions apply only to pending records; duplicate submissions never reset a decision.

Owners land on `/access` after sign-in/confirmation. Pending users see their status and can refresh; the open pending page checks every 30 seconds. Approved users continue to their workspace. Workspace creation starts the existing 168-hour trial; registering, confirming or approving alone does not start it. Rejected users cannot create a workspace and see support contact information. No automatic approval/rejection email is sent. Signup confirmation still depends on Supabase email delivery and its existing provider configuration.

Existing owners and team memberships keep their access. The legacy `OWNER_EMAILS` allowlist still supports previously approved pilot emails; new trial approvals do not require changing it or redeploying. `CREATOR_EMAIL` remains the creator-only gate. Team registration still requires an existing membership, and approval cannot promote an existing/revoked staff membership or restore revoked access. Existing guest-only accounts without owner-registration metadata are not silently converted to business owners.

## Migration and verification

`20261031142148_trial_requests.sql` is **applied** to hosted Ranna after explicit approval. It adds one private RLS-enabled table and four invoker functions with fixed search paths and only service-role grants. No existing user was approved by the migration. Browser roles cannot read requests or invoke review, registration or provisioning. No new environment variables.

The SQL regression test covers forged identity/email, unconfirmed approval, concurrent decisions, duplicate submissions, email changes, rejection, revocation, pagination, audit attribution and trial start/duration. All 82 tests and the production build pass. Hosted readback verifies migration history, RLS and service-only permissions. Regular Chrome used a separate loopback-only Next app in `/tmp/ranna-trial-qa` importing the real UI components with synthetic requests; it exercised approve/reject dialogs, Escape, disabled unconfirmed approval, 390px review layout and 320px applicant status. This is not a live signup/email/creator-approval round trip; no real account was approved or rejected during testing.

Local production HTTP checks also confirmed anonymous GET/POST `/api/creator/requests` return 401, and the creator review page and applicant status page redirect to sign-in.

## Protected Auth identity lookup correction

Supabase's hosted `service_role` cannot select `auth.users` directly. The original trial functions passed tests as the database owner but failed through the actual server API with PostgreSQL `42501` (`permission denied for table users`). This affected listing, recording, approving and first-access provisioning of trial requests. The creator overview function itself succeeds; business ownership does not interfere with creator authorization.

`trial_identity_permissions` replaces those direct reads with `ranna_private.trial_identity_matches`, a fixed-search-path SECURITY DEFINER helper that returns only a boolean identity/confirmation match. Only service_role can use the private schema/helper. Public trial functions stay SECURITY INVOKER and service-only. It grants no SELECT on Auth tables and changes no existing request decision or account role. The new regression runs the full workflow as service_role, explicitly verifies direct auth.users SELECT remains denied, and verifies anon/authenticated cannot call the helper. Live application status is recorded in `handoffs/`.

The corrective migration is applied to hosted Ranna as `20261031182133` after explicit approval. The actual server-role RPC succeeds, and production Chrome shows the empty pending-request state. Auth table SELECT remains denied; browser roles cannot execute the helper. No Vercel redeploy was required.
