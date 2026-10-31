# Browser regression testing

Run `npm ci`, `npx playwright install chromium webkit`, `npm run build`, then `npm run test:e2e`. The suite starts its own production server on port 3010 behind an HTTPS test proxy on port 3011 and refuses to reuse another server. An ephemeral local certificate lets WebKit exercise production CSP without removing `upgrade-insecure-requests`; certificate errors are ignored only in these isolated test contexts. WebKit downloads bypass browser request interception, so the local proxy supplies a synthetic performance CSV too. `npm run test:e2e:ui` opens Playwright's interactive runner. `node scripts/browser-check.mjs` is a compatibility entry point for the same maintained suite.

Projects cover Arabic RTL at390px, English at390px, English desktop at1280px, and WebKit Arabic at320px. Every scenario gets a fresh browser context, storage and API fixture state. Requests outside the local app and unhandled API calls fail the test. Browser exceptions and renderer crashes fail every scenario automatically. Playwright retains screenshots, videos and traces for failures; the HTML report is in ignored `artifacts/e2e/report`.

GitHub CI runs the suite after the existing production build, installs Chromium/WebKit and uploads the report/failure evidence for seven days. No production credentials, users or customer records are used or changed. API fixtures import real domain transitions where relevant; they are UI integration evidence, not proof of hosted Auth/email/RLS or database writes. `npm test` separately verifies domain, security, real caller-role SQL and transactional behavior.

## Component interaction coverage

| Component / flow | Assertions |
| --- | --- |
| RoleSelect + StaffSettings | Every role's text label and checkbox; keyboard Space/Enter; Escape and focus restoration; Tab/outside focus; multi-role payload; required selection; failed-save recovery; reset after successful save |
| SettingsHelp / SettingsTitle | Every settings page's help dialog, content, modal focus, Escape and trigger focus restoration |
| PositiveInput | Pasted Arabic digits/letters, required/zero/range constraints, valid numeric API payload |
| Loyalty settings | Switch state and command; controlled target creates the matching milestone inputs |
| GuestDirectory + Pagination | Initially collapsed filters, page changes, filter reset to first page, clearing filters, row contents |
| PlanAccess + FeatureGate | Premium controls inaccessible while gated, tap upgrade help, allowance hidden below80% and visible at80% |
| ShiftRoster | Overnight shift creation, employee form, label-selected shift membership and saved roster |
| Registration | Owner wizard validation, Back with retained data, package choice, password visibility, single signup payload |
| Service cards | Compact vehicle/phone content, disclosure, ready transition and domain state |
| VehicleFields / guest privacy | Required guest fields, hidden private staff notes |
| MonthlyReports | Visit pagination, CSV download, disabled email switch until configured |
| Check-in QR | New ticket number and complete branded QR remain inside the mobile viewport after creation; reduced-motion preference |
| Operational navigation | Combined-role work tabs and denied owner-only team screen |

The RoleSelect regression reproduced a Chromium renderer crash before the fix when the text label was clicked. Closing native details in a blur handler interrupted the label-to-checkbox focus transfer. The component now closes after outside click activation, on keyboard focus leaving the control, and on Escape, with listener cleanup on unmount.

## Adding coverage

For every new interactive component or changed control, add a scenario that exercises its visible label as well as the small input/icon, keyboard and touch-sized layouts, open/close/focus behavior, required/invalid input, successful API payload and response rendering, and recoverable API failure where applicable. Use the actual component through an application route; keep fixture responses consistent with the real endpoint contract. Check horizontal overflow after expansion, not only on initial render. Avoid fixed sleeps and automatic retries that hide failures.

Protected creator pages, actual signup confirmation/recovery, push permission/delivery, PDF/print layout and real hosted permissions still need separate authenticated/staging or device acceptance checks. This suite does not claim exhaustive coverage of every presentational component. Add relevant cases as those features change; do not weaken authorization to make a browser fixture work.

Verified 31 October 2026: all 88 checks passed (22 scenarios × four browser/language/layout projects), without retries. Production build and TypeScript also passed.
