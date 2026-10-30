# Authorized security rollout — 30 October 2026

The user authorized applying the Supabase changes and deploying the verified security source. This supersedes the initial local-only status in `security-audit.md`.

| Item | Hosted result |
| --- | --- |
| Supabase project | `fkcdjwahrgwnxhuslzbo` |
| Migration | `20261030110358_security_hardening.sql` applied and recorded |
| Limiter | First request allowed, subsequent request blocked; verification transaction rolled back |
| Database access | RLS enabled; anon/authenticated cannot execute limiter; service_role can |
| Auth expiry | Read back **900 seconds**; signup confirmations and recovery share the setting |
| Email confirmation | Still required |
| Vercel project | `dodger23s-projects/ranna` |
| Production deployment | `dpl_HK4G7xuDUh8c84gEg8R6NmtUCnoC`, READY and promoted |
| Live URL | https://ranna-ashy.vercel.app |
| New environment variables | None |
| GitHub workflow | Security source is synchronized through a feature branch and PR; merges to `main` trigger Vercel production builds |

Hosted login/cookie checks passed using the existing synthetic test center: owner login, Secure/HttpOnly/SameSite=Lax cookies, workspace access, creator isolation, and rejection of password resets from ordinary sessions. Only the temporary testing session was revoked; other demo sessions were not intentionally signed out.

All **15 focused browser security checks passed** on the public production URL: four pages at 320px with nonce CSP/hydration/headers, blocked parser-injected JavaScript, and ten malformed/cross-origin/unauthorized API requests. Normal pages had no runtime errors or CSP violations. This does not replace real-device notification acceptance.

Vercel deployment protection remains enabled. The generated deployment URL requires authenticated access (`vercel curl`); protection-page responses are not application failures. The public production alias was independently verified. Source-upload inventory excluded local env/demo credentials through `.vercelignore`.

## Email delivery remains pending

Readback shows no custom SMTP provider/host configured. Confirmation/resend and recovery requests for a disposable unconfirmed synthetic account were both rejected with HTTP 400. That account was deleted afterward. Therefore actual email delivery, mailbox receipt, and the complete email-to-password-reset journey are **not verified**. An async question requests the user's sending domain/provider; credentials should not be pasted into chat. Keep email confirmation enabled.

Supabase security advisors reported one remaining warning: **Leaked Password Protection Disabled** (`auth_leaked_password_protection`). No paid plan or provider security setting was silently changed.

Evidence is kept in ignored, mode-0600 `artifacts/security/hosted-rollout.json`, `hosted-session-check.json`, `hosted-browser.json`, and `hosted-mail-check.json`. No passwords, session tokens, or SMTP credentials are included in these reports.

The user subsequently authorized the normal delivery workflow: commit/push changes on a feature branch, open a PR targeting `main`, and let Vercel deploy automatically when that PR is merged. Do not push directly to `main` or merge a PR without an explicit merge request. The initial manual production rollout remains live while the security-source PR is reviewed.
