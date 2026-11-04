# Free preview environment — 4 November 2026

User chose Free Supabase instead of paid Branching, explicitly paused HouseMates, then authorized continuing preview setup.

- HouseMates `qhoghccgavamexpjuvvz` is INACTIVE; Luupa remains INACTIVE. Organization remains Free.
- Created `Ranna Preview`, ref `brjynlhrzvowjyobuwhx`, eu-central-1, quoted $0/month. Existing production `fkcdjwahrgwnxhuslzbo` unchanged.
- Applied all 28 repo migrations, matching origin/develop `02f9699`; normalized migration history to original filename versions so future CLI pushes reconcile.
- No production data copied. Verified zero workspaces and memberships, all Ranna tables have RLS, and no anon/authenticated table grants. Security advisors show only expected INFO notices for RLS with no policies (server-only access model).
- Added 11 Vercel Preview variables scoped to `develop`, with separate Supabase credentials and freshly generated ticket/cron/VAPID secrets. Owner/creator emails retained from existing configuration. No secret values are in this record.
- Auth site URL and callback allowlist use https://ranna-git-develop-dodger23s-projects.vercel.app; password minimum 12 and email confirmations enabled. CLI config diff confirms zero declared-property differences. Custom SMTP is not configured and email delivery remains unverified.
- Rebuilt existing develop Git-source deployment `02f9699` as Preview: `dpl_Bta1wDqyQLRujjEicAbkiu3kFUTU`, READY, URL https://ranna-gtlw2k6df-dodger23s-projects.vercel.app, stable develop alias assigned. Production was not deployed or promoted.
- Targeted hosted auth POST with invalid example.invalid credentials returned expected HTTP 401 instead of 503, exercising app rate limiter and Supabase Auth. No test account or email was created/sent. Protection bypass was used for the request, so this does not establish public preview access.
- Preview users must register separately. No scheduled job or outbound report mail provider is configured for Preview. Production cron remains unchanged. The preview CRON_SECRET is provisioned for future isolated scheduling; do not send production jobs to Preview or use production Vault secrets.
- No application code changed. Existing uncommitted AGENTS.md, docs/handoffs, .opencode and opencode.jsonc work was preserved. Provider state was added to AGENTS.md; this record is local handoff documentation, not a pushed code PR.
