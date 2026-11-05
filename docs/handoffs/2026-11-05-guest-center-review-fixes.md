# Guest center review follow-up — 5 November 2026

Reviewed the earlier implementation in PR #58 against the user's original request.

- Finished car-wash tickets now save their current visit before checking review eligibility. The rating and optional comment appear even on a first opening with no saved history; sign-in is requested when publishing. The same form appears inline on eligible completed visit summaries, replacing separate review buttons in history and discovery.
- Only the center of the latest completed visit saved on this device gets a review form. Reopening an older center's ticket cannot change that by refreshing its saved timestamp. Eligibility is rechecked before submitting and on storage/focus events. This remains a device-history UI restriction, **not a cross-device server-enforced last-visit rule**. The existing API/SQL independently requires a verified account plus a completed capability visit or an account-bound booking. Account bookings still have a review path after capability expiry; expired anonymous visits cannot authorize a review.
- Fixed the false success on HTTP 409; rejected submissions retain the draft and display the actual error. A synchronous in-flight guard prevents duplicate submissions. Account confirmation/recovery returns to the center's review flow, and that flow now resolves the saved visit before fetching the account.
- Public wait sections now show the expected wait without queue counts or per-car averages. Offers sit directly below the contact/rating hero, above the wait estimate; compact service rows remain. Added wrapping for long names/service titles and shared review-form styles, including on the live ticket route.
- Booking remains disabled in the UI and service route by the existing global flag; preserved its dormant implementation, owner contact fields, active-promotion/plan filters and public service projection. No migrations, secrets or provider changes.
- Browser fixtures now honor Playwright's configured origin, allowing isolated local ports without weakening external-request rejection. Unrelated in-progress landing edits and local tooling were left out of this feature.

## Verification

- Read installed Next.js client-component documentation and applied the React skill checklist.
- Production webpack build (including TypeScript) passed.
- Nine focused Node tests passed: `tests/guest-visits.test.ts` and `tests/center-discovery.test.ts`.
- All 32 focused Playwright checks passed across Arabic Chromium phone, English Chromium phone/desktop and Arabic 320px WebKit. Checks cover discovery, disabled booking/deep links, hero contact links, offers-before-wait layout, service rows, first-open ticket ratings, signed-in publishing, rejected review retries, older-center suppression and expired-link account-booking review payloads. Synthetic API fixtures, except real unauthenticated booking/review rejection checks; not hosted signed-in acceptance or email delivery.
- Tests used a temporary config/server on ports 3020/3021 to avoid another session's test server. Initial attempts against a stale shared server were invalid; the isolated run is the relevant evidence. Screenshot/trace artifacts are ignored under `artifacts/guest-review-isolated/`.
- Visually inspected the Arabic phone center hero, contact links, offer and service row screenshot.
- Security scan: zero findings across 391 files, 1,206 historical blobs and 86 client files.

Feature branch: `codex/guest-center-review-fixes`, from fetched `origin/develop` at `410fef3`. PR targets develop; no merge or production deployment.
