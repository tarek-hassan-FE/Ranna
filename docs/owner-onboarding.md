# Owner onboarding

Verified, authorized owners with an unconfigured workspace see a full-screen setup flow before any operational view. Signup, email verification and creator approval/provisioning remain unchanged. Staff and already-configured businesses keep their existing screens.

The seven screens are welcome, business names/location, always-available check-in and pickup instructions, optional waiting list and entrance QR, arrival grace/missed-turn rules, service timing/follow-up flags, and review. Check-in is never presented as an alternative to the waiting list. Entrance QR joins the waiting list and requires it to be enabled. If the queue is off, the arrival screen explains that its rules do not apply and lets the owner continue without entering irrelevant fields. The business category comes from registration/provisioning. Team access, employees/shifts, loyalty, promotions and packages remain in Settings; onboarding never grants paid features.

Continue saves names/location/pickup instructions and an `onboarding` checkpoint in the existing private workspace snapshot, using `business.details` through the normal authenticated API/CAS transaction. `onboarding.waitlist`, `joinEnabled`, `waitPolicy` and `operations` are drafts until the final submit. The final command atomically applies those settings and sets the existing `business.configured` flag. A disabled queue forces entrance intake off. Older checkpoints without the new optional settings remain valid; unfinished owners continue through the added screens, while completed owners stay dismissed. After that the onboarding UI stays dismissed across sessions/devices. No migration, new table, environment variable or browser draft storage is needed.

Back retains local answers. Refresh or signing back in resumes the most recently saved Continue checkpoint. Unsubmitted edits are not saved by Sign out. Checkpoints are owner-only; stale onboarding writes after completion fail. Existing settings commands remain compatible, and legacy full-settings payloads ignore onboarding metadata. Auth, membership, plan enforcement and PostgreSQL commit checks remain in force. The UI gate guides setup; it is not an additional authorization boundary for all staff operations.

The flow uses Ranna tokens/fonts, code-native decorative bell/storefront/ticket/queue/clock illustrations, Arabic-first copy, RTL layout, keyboard heading focus, native form validation, save/retry feedback, and reduced-motion support. It scrolls naturally on short/mobile screens; desktop uses a two-column composition.

Validation:

- `node --experimental-strip-types --test tests/owner-onboarding.test.ts tests/settings-pages.test.ts tests/business.test.ts tests/security.test.ts`
- `npm run build`
- `PLAYWRIGHT_MODULE=/path/to/playwright node --experimental-strip-types scripts/owner-onboarding-browser-check.mjs` against a local app at port 3011 (override with `BROWSER_TEST_URL`). The harness intercepts all API calls with synthetic data and checks resume, errors, completion, staff exclusion, focus, RTL/LTR, 320/390/768/1440px and reduced motion. It does not provision or authenticate a real owner.

Ignored visual evidence/report: `artifacts/owner-onboarding/`.
