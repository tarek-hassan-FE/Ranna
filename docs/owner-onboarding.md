# Owner onboarding

Verified, authorized owners with an unconfigured workspace see a full-screen setup flow before any operational view. Signup, email verification and creator approval/provisioning remain unchanged. Staff and already-configured businesses keep their existing screens.

The four screens are welcome, business names/location, customer waiting/pickup preferences, and review. The business category comes from existing registration/provisioning. Setup does not enable entrance QR intake, loyalty, staff access or paid features.

Continue saves names/location/pickup instructions and an `onboarding` checkpoint in the existing private workspace snapshot, using `business.details` through the normal authenticated API/CAS transaction. `onboarding.waitlist` is a draft until the final submit. The final command atomically applies waiting-list preference and sets the existing `business.configured` flag. After that the onboarding UI stays dismissed across sessions/devices. No migration, new table, environment variable or browser draft storage is needed.

Back retains local answers. Refresh or signing back in resumes the most recently saved Continue checkpoint. Unsubmitted edits are not saved by Sign out. Checkpoints are owner-only; stale onboarding writes after completion fail. Existing settings commands remain compatible, and legacy full-settings payloads ignore onboarding metadata. Auth, membership, plan enforcement and PostgreSQL commit checks remain in force. The UI gate guides setup; it is not an additional authorization boundary for all staff operations.

The flow uses Ranna tokens/fonts, code-native decorative bell/storefront/ticket illustrations, Arabic-first copy, RTL layout, keyboard heading focus, native form validation, save/retry feedback, and reduced-motion support. It scrolls naturally on short/mobile screens; desktop uses a two-column composition.

Validation:

- `node --experimental-strip-types --test tests/owner-onboarding.test.ts tests/settings-pages.test.ts tests/business.test.ts tests/security.test.ts`
- `npm run build`
- `PLAYWRIGHT_MODULE=/path/to/playwright node --experimental-strip-types scripts/owner-onboarding-browser-check.mjs` against a local app at port 3011 (override with `BROWSER_TEST_URL`). The harness intercepts all API calls with synthetic data and checks resume, errors, completion, staff exclusion, focus, RTL/LTR, 320/390/768/1440px and reduced motion. It does not provision or authenticate a real owner.

Ignored visual evidence/report: `artifacts/owner-onboarding/`.
