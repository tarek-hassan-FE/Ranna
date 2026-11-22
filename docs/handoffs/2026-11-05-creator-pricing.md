# Creator plan pricing and public discounts — 5 November 2026

## Behavior

- New creator-only `/creator/pricing` page, linked from all creator navigation: edit the existing three plans' monthly base prices (whole EGP, 1–1,000,000), public plan discounts (0–100%) and shared annual saving (0–100%). User confirmed public discounts plus annual saving rather than private coupons. Zero disables a discount; 100% is allowed. Existing plan features, visit/team allowances and trial rules stay unchanged.
- Monthly = base × plan discount factor. Annual = monthly base × 12 × plan discount factor × annual saving factor. Round once to the nearest whole EGP. The editor previews both final amounts; public plan cards show promotional discounts and annual saving. Prices remain per location before applicable VAT.
- Shared server-read pricing provider drives `/partners`, owner package comparison and signup prices/cycle labels. Removed fixed-price FAQ copy from the partner page. Existing `plans` price fields and `annualPrice` are legacy default/test compatibility; current published prices use `planQuote` and the provider.
- Creator GET/POST API verifies confirmed creator identity, validates inputs/query, enforces same-origin JSON and rate limits writes. Singleton SQL row locks/version checks reject stale edits; an exact immediate retry by the same actor returns the original result without duplicate audit. History stores the complete values, version, actor and database timestamp atomically. The UI shows ten recent versions and requires refresh after conflicts.
- No payment collection, coupons, scheduled promotions, per-partner negotiated prices, or paid access activation added. Manual payment records/access decisions are untouched.

## Migration and rollout

- Included `20261105123642_creator_plan_pricing.sql`, created using pinned Supabase CLI 2.122.0. Adds `ranna_plan_pricing`, `ranna_plan_pricing_history`, and service-only `ranna_update_plan_pricing`. Both tables use RLS; PUBLIC/anon/authenticated have no grants. RPC remains SECURITY INVOKER with an empty search path. Creator authorization stays in the verified server route, matching existing creator RPCs.
- Seeded defaults preserve Starter 799, Growth 1,499, Business 2,499 EGP and 10% annual saving, with zero public plan discounts. No hosted migration or price change was performed. **Apply the migration to Preview before accepting the feature on develop, and to Production before releasing it via the separate develop→main PR.** No environment changes required.
- During a rolling deployment only a missing-table error falls back to unchanged legacy defaults. Other database failures fail explicitly. Creator management requires the migration; there is no pretend local save. Pricing refreshes on a new document/server navigation; already-open partner pages do not poll.
- Local isolated checkout `/tmp/ranna-creator-pricing`, branch `codex/creator-plan-pricing`, rebased onto fetched `origin/develop` at `ebf1b9e` (PR #66). Existing user edits in the original checkout were preserved. Feature branches do not produce Vercel Git deployments.

## Verification

- Installed Next route documentation and Supabase changelog/RLS documentation reviewed. React skill checklist applied to the new UI/provider and integrations.
- Production webpack build including TypeScript passed on the updated develop base. `npm run typecheck` and `git diff --check` passed.
- Five focused Node/PGlite tests passed: `node --experimental-strip-types --test tests/plan-pricing.test.ts tests/plans.test.ts tests/creator-payments.test.ts`. Checks cover quote compounding/rounding, schema limits, RLS/grants, invalid writes, atomic audit rollback, stale saves, exact retries, existing trials and manual payment behavior.
- `npx playwright test --config playwright.pricing.config.ts`: all four checks passed in desktop Chromium and mobile WebKit at 320px. The dedicated server uses real production Next routes and the new SQL in PGlite behind synthetic Auth/PostgREST. It verifies publication, persisted history, stale-page conflicts, partner pricing, signup annual values, no horizontal overflow, 401/403 authorization, invalid input and foreign-Origin rejection. It translates only its own local TLS Host/Origin pair, preserving foreign origins. No hosted identities or data are used; rate limiting is synthetic here, not a rate limiter test.
- Visually inspected the Arabic 320px management-page screenshot. Screenshots live under ignored `artifacts/pricing/` in the isolated checkout.
- Security scan passed with zero findings. No configured real secrets were loaded into this checkout, so this is source/history/client pattern scanning, not verification against actual configured secret values.
- Not claimed: hosted Supabase acceptance, real owner/creator sessions, live billing, full browser suite or a production deployment.
