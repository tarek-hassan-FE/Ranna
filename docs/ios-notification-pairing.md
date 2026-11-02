# Camera-first iPhone notifications

Guests scan entrance/ticket QRs with the phone Camera. There is no in-app scanner or ticket-URL import. Push on iPhone still requires an installed Home Screen web app, a user gesture to request notification permission, and OS approval. Browser and app storage are separate.

## Guest flow

1. Open the ticket in the browser and tap **Copy connection code**. The token is prepared ahead of the tap so Safari's clipboard write retains user activation. If copying fails, select/copy the field shown below it.
2. If necessary, use Safari Share → Add to Home Screen with Open as Web App enabled. Open Ranna from its Home Screen icon. New installs have one stable manifest identity and launch `/`.
3. Tap **Connect notifications → Paste & connect**. Clipboard reading occurs only on this tap. Approve iOS Paste if requested; a normal paste field is always available.
4. The app opens the ticket. Tap **Enable notifications** and grant permission. If permission was already granted, the existing subscription is reused and enrolled.
5. Return visits are still scanned with Camera. When the ticket page opens in the paired browser, it enrolls the installed app's saved subscription. Opening the app again is unnecessary. Safari polls every ten seconds while visible and immediately on visibility return, so the first setup is reflected when returning from the app. Ticket tracking works without pairing or permission.

The connection is for this browser/app pair, not a phone number or person. It lasts at most 90 days from initial setup, without silent extension. Clearing cookies, reinstalling, switching browsers, or expiry may require reconnection. No cross-device restoration is claimed. Existing ticket-specific installations remain usable: Connect notifications is available on active/closed/expired ticket screens, and its dialog links to the latest paired ticket. The landing launcher prefers the server's latest ticket over older local memory. Direct notification clicks still open their own ticket.

## Security and behavior

- `/api/alerts/pair` accepts same-origin JSON POSTs only, with strict action schemas, bounded bodies, global/device/offer rate budgets and no cache. Ticket operations independently validate the signed capability and current active entry; no phone lookup or caller-selected tenant is accepted.
- Separate random 256-bit browser and app credentials live in HttpOnly, Secure-in-production, SameSite=Strict cookies scoped to `/api/alerts`. Only domain-separated SHA-256 hashes are stored. A fresh app credential is issued after each successful connection, avoiding identities copied during Home Screen installation.
- Clipboard format `ranna-pair:v1:<43-character opaque token>` is distinct from guest links. Only its hash is stored, it expires after ten minutes, and row locking makes consumption single-use under races. Keep tokens private. Clipboard contents are not read on launch or automatically cleared.
- `ranna_alert_pairs` and `ranna_alert_pair_visits` have RLS, no PUBLIC/anon/authenticated privileges, and a service-only invoker RPC. They contain only private device credentials, the push subscription, latest ticket capability and managed ticket subscription references. No guest login, staff membership, or marketing permissions are created.
- Enrollment reuses `ranna_subscribe`: current ticket state, workspace lock, five-device cap, existing status outbox/acceptance ledgers and 24-hour ticket subscription lifetime. Expiry is bounded by the pairing lifetime. A pre-pairing subscription for the same ticket/endpoint is transferred without duplicating a device or replaying an accepted event.
- Mute is persisted per ticket on the server and respected from both contexts. Explicit enable reverses it. Disconnect on either side deletes the pairing and all its managed enrollments; replacing the app revokes the old app credential. Browser access cannot retrieve the app's latest ticket capability.
- The app refreshes stored endpoints/keys when opened with granted permission. Non-granted permission clears its saved subscription. Push-provider 404/410 clears the saved paired endpoint so subsequent visits cannot report enrollment against that revoked subscription. Browser success means server enrollment, not a guarantee about current OS permission, sound, Focus, or delivery.
- Older tabs cannot replace the latest ticket with an older visit: signed ticket expiry establishes visit order. Expired pairings are unusable immediately; expired pairing records/mappings are opportunistically removed on later setup requests. No broader business-data purge is added.

## Rollout and acceptance

`20261102003234_ios_alert_pairing.sql` was applied to hosted Ranna (`fkcdjwahrgwnxhuslzbo`) on 2 November 2026, before the frontend PR. Do not reapply it. It is additive and does not alter operational tables/functions. No new environment variables or paid services. GitHub `main` remains the production release path.

Automated coverage: PGlite RPC lifecycle/races/replay/expiry/roles/device limits/mute/disconnect/legacy transfer, plus Arabic/English Chromium and WebKit UI fixtures for copy, gesture-only paste, manual fallback, expired codes, mute and ticket persistence. These fixtures do not prove physical iOS clipboard handoff, Home Screen installation, or push delivery.

Real-iPhone acceptance: scan with Camera → copy → install/open → paste (including denied Paste fallback) → allow notifications → lock phone → change status → receive and open push. Then complete the visit, scan a second visit with Camera while the installed app stays closed, verify enrollment and push; test mute, disconnect, and an older ticket-specific installation. Verify denied notification permission and Focus/sound behavior without promising delivery.
