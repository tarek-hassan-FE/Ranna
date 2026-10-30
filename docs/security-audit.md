# Security hardening — 30 October 2026

The initial review below was local. The subsequent authorized hosted rollout is recorded in [security-rollout.md](security-rollout.md), which supersedes the original not-yet-applied deployment notes. No keys were rotated or history purged. Payments and uploads are absent and their controls are not applicable.

## Changes by file

| Files | Change and purpose |
| --- | --- |
| `package.json`, `package-lock.json` | Next.js 16.4.3 and Zod 4.6.7 resolve the reported critical/high dependency advisories. Pin the existing Supabase SDK versions. |
| `scripts/production.mjs` | Build/start force `NODE_ENV=production` and remove `DEBUG`; no development server is used for production. |
| `lib/supabase.ts` | Server-managed auth cookies explicitly use HttpOnly, Secure in production, host-only scope, and SameSite=Lax for email/PKCE redirects. No browser Supabase auth client exists. |
| `lib/recovery-proof.ts`, `lib/recovery.ts`, `app/auth/callback/route.ts`, `app/auth/confirm/route.ts` | Only a successful provider recovery exchange grants a signed, 15-minute permission bound to the verified user and session. Password updates reject an ordinary sign-in session or a forged `reset=1` flag. The cookie is removed after a successful update/sign-out. The provider's recovery token remains single-use; this permission is not a replacement reset token. |
| `supabase/config.toml` | Set provider email OTP/link expiry to 900 seconds; confirmation links share this setting. **This local setting is not yet applied to hosted Auth.** |
| `lib/http-security.ts`, `lib/server.ts` | Require exact same-origin JSON mutations; reject cross-site Fetch Metadata, duplicate/unknown query parameters and oversized bodies; mask unexpected errors and emit sanitized security events. Responses use no-store and no-referrer. |
| `lib/validation.ts`, `lib/model.ts`, `lib/vehicle.ts`, `lib/push.ts`, `app/api/**/route.ts` | Zod JIT is disabled for CSP-safe browser validation. Strict schemas at body/config boundaries, bounded query schemas and pagination. The known legacy `configured` business field is accepted but discarded; the server still determines setup completion. |
| `lib/rate-limit.ts`, `supabase/migrations/20261030110358_security_hardening.sql` | Atomic database budgets across instances; no process-local counters. HMAC identifiers replace raw emails/tokens. RLS and explicit revocation deny browser access. Bounded cleanup removes only expired counters. |
| `proxy.ts`, `app/layout.tsx`, `next.config.ts` | Random per-response script nonces, enforced CSP, dynamic/no-store HTML, production HSTS, no browser source maps, and existing nosniff/frame/permissions policies. APIs receive a restrictive CSP. |
| `app/ui/customer-alerts.tsx`, `app/ui/caller.tsx` | Send only the fields owned by each action. Known legacy fields remain validated/ignored for compatibility; ticket identity still comes from the signed URL. |
| `.gitignore`, `scripts/check-env.mjs` | Exclude env/credential/build files, reject unapproved public env prefixes, private Supabase keys in publishable settings, and weak signing/scheduler secrets. |
| `scripts/security-scan.mjs`, `scripts/security-history-scan.mjs`, `.github/workflows/ci.yml` | Redacted source/history/bundle checks; optional offline TruffleHog history scan; dependency audit in CI with complete Git history. |
| `tests/security.test.ts`, `scripts/security-browser-check.mjs` | Regression tests for CSRF, query ambiguity, recovery forgery/expiry/session binding, CSP, log privacy, rate concurrency/expiry, SQL grants and a focused production-browser smoke test. |

## Deployment order and compatibility

1. Apply `20261030110358_security_hardening.sql` before deploying this source. The new RPC is required; authentication and limited public actions deliberately return 503 if it is missing or unavailable.
2. Set **Email OTP Expiration = 900 seconds** in Supabase Auth settings (or review/apply `supabase/config.toml` using the linked project's CLI). This affects confirmation emails as well as recovery links. Configure custom SMTP before testing real customer mail; do not disable confirmation.
3. Deploy the source with production build/start commands. No new environment variable is required. Existing `TICKET_SIGNING_SECRET` is reused with separate HMAC domains for counters and recovery permissions. Keep it at least 32 random characters. Keep `CREATOR_EMAIL` as the single trusted verified product-creator email; do not derive creator access from user-editable metadata.
4. Test actual confirmation/recovery in the deployed browser. Existing links exchanged before this release may need to be requested again to obtain the new recovery permission. A first successful auth operation rewrites existing auth cookies with the new flags.

Nonce CSP disables static HTML/ISR caching and increases server rendering. Inline **styles** remain allowed because React/Base UI use style attributes; inline **scripts** require a nonce in production. Development alone permits eval/WebSockets. Adding analytics, remote fonts, embeds, or other third-party browser services requires an explicit CSP review. `no-referrer` is intentionally stricter than the requested `strict-origin-when-cross-origin`: ticket URLs contain bearer capabilities. HSTS applies to the current host without automatically enrolling every subdomain.

New strict schemas reject unknown JSON/query fields, duplicate query keys, malformed pages and non-JSON mutations. Browser requests already use JSON. Do not switch session cookies to SameSite=Strict without retesting cross-site email links. Do not add a browser auth client without revisiting HttpOnly/session refresh.

### Rate policies

| Scope | Budget |
| --- | --- |
| Staff/customer auth actions combined (except sign-out) | 300/minute globally |
| Sign-in per normalized email, shared by both auth endpoints | 10/15 minutes |
| Sign-up or recovery per normalized email and action | 3/15 minutes |
| Verified staff mutations per user, across operational/admin endpoints | 120/minute |
| Private-ticket reads / writes per ticket | 600/minute / 60/minute |
| Entrance-QR reads / writes per business | 1,200/minute / 120/minute |

The existing transaction-level join limits (20/minute and 200/hour per workspace) also remain. This is application abuse protection, not volumetric DDoS mitigation. The global auth budget can be exhausted by an attacker; provider/platform rate limits and bot controls remain operational configuration. Sign-out is exempt so an exhausted login budget cannot trap a session. Logout failures are surfaced instead of silently pretending success. No client-controlled forwarding header is trusted as an IP identity. Direct calls to Supabase Auth bypass application budgets, so retain Supabase's own rate limits. Counter data expires within at most 24 hours and is removed on later limiter calls; security logs are separate.

## Passwords, reset tokens and authorization

Supabase Auth owns password hashing and reset-token generation/storage. Ranna does not store passwords in its application tables or log request bodies/provider errors. Supabase documents bcrypt with random salts; this review **does not establish a cost factor of 12** or change provider-owned `auth.users` hashes. Argon2id/custom bcrypt and a parallel reset-token table were deliberately not added: they would replace valid managed authentication. If bcrypt cost ≥12 is a strict requirement, obtain provider confirmation/support or evaluate a supported auth migration separately. Existing ignored demo-credential files are synthetic test fixtures, restricted locally; remove them and retire demo accounts after testing, never reuse them for real people.

Supabase owns the single-use email reset token and its hash. The local 900-second provider configuration needs hosted application and verification; until then hosted token expiry is unchanged. The application separately enforces a 15-minute recovery permission after a successful exchange.

Each administrative API checks verified identity and the current workspace membership. `/creator` and `/api/creator` independently enforce the configured verified creator email; there is no `/admin` route. Client navigation is not an authorization boundary. PostgreSQL functions/tables remain service-role only, with current mutation membership checks and tenant-scoped parameters. No dynamic SQL, raw interpolated SQL, payment endpoints, file upload handlers, wildcard credentialed CORS, or unescaped HTML-rendering sinks were found in application code. React escapes user text; promotion links allow HTTPS only. Cookie-authenticated mutations use strict Origin + JSON + Fetch Metadata checks instead of a redundant CSRF-token system.

## Secret scans and rotation

Run `npm run security:scan` for source, reachable history and built-client checks. Configured secrets are read in memory, and findings expose only filenames/rule identifiers. Run after a production build to inspect current `.next/static`. CI runs the scan and `npm audit --audit-level=moderate`; without production credentials CI cannot compare actual configured secret values, so it also uses source patterns/public-prefix checks.

For a detector-based history scan, install an official checksummed TruffleHog release and run:

```sh
TRUFFLEHOG_BIN=/path/to/trufflehog npm run security:history
```

The wrapper runs `trufflehog git file:///absolute/repository --no-verification --no-update --json --fail` and prints only detector/source metadata. Verification is disabled so discovered credentials are never tested against providers. Exit 1 indicates findings requiring review, not automatically a valid leak; exit 2 means the scan is incomplete. Fetch authorized remote branches/tags first when auditing history beyond the local refs. Deleted/unreachable Git objects, remote forks, logs, provider dashboards and backups are outside this scan.

The local scan found no configured private credentials in tracked source/reachable history/browser assets. TruffleHog v3.99.7 reported one URI fixture in `tests/push.test.ts` (commit `32df1e03b7cb07b52edffd5973b4d864fd031895`, line 11): deliberate `user:pass` URL userinfo used to test SSRF rejection. It is a false positive; no live key rotation is indicated by these findings. Ignored `.env.local`, provisioning credentials and demo credentials are intentionally excluded from publication, not claimed to be absent from disk.

If any real leak is subsequently confirmed: revoke/replace the exposed provider credential first; update the local/private hosting value; redeploy and verify; inspect usage/audit logs and revoke compromised sessions. For `TICKET_SIGNING_SECRET`, rotation invalidates outstanding QR links and recovery permissions, so reissue them. For `VAPID_PRIVATE_KEY`, rotate the pair and re-enroll browser subscriptions. For `CRON_SECRET`, update both Vercel and the scheduler's Vault value together. Rotate the Supabase server key or database password at its provider as applicable. Only then coordinate history cleanup with every clone/fork; deletion or `.gitignore` alone does not revoke a leaked key.

## Logging and operational follow-up

Security events emit structured JSON with event name, static route, status and timestamp only. Failed authentication, permission denials and rate limits do not log emails, phones, IPs, passwords, JWTs, full URLs or raw exceptions. Existing creator incident monitoring continues to store sanitized operational error codes. Configure hosting log retention/alerts for repeated auth failures/rate limits; this change does not provision an external monitoring service or paid plan.

Final local validation: typecheck passed; all **65 tests passed**; Next.js 16.4.3 production build passed; **15 focused browser security checks passed** at 320px (four pages with nonce CSP/hydration/headers, blocked parser-injected script, and ten malicious/anonymous API requests). No runtime page errors or normal-page CSP violations remained. `npm audit` reported **zero known vulnerabilities**. Source/reachable history and 48 built-client files had zero heuristic/configured-secret findings; five configured private values were checked. Local secret/demo files retained mode 0600. `git diff --check` passed.

The browser checks also found Next's local server normalizing request.url to localhost while receiving a 127.0.0.1 Host. Origin checks now reconcile only loopback aliases with the same port; arbitrary forwarded/public hosts are not trusted. Regression assertions cover this behavior.

Evidence: ignored `artifacts/security/browser.json`. The older broad browser script stopped on a stale English settings assertion against Arabic UI; it is not claimed as a passing full UI suite. Hosted provider settings, SMTP mail flows, real-device push, retention policies, backups, DDoS controls and external penetration testing are not certified by local tests.
