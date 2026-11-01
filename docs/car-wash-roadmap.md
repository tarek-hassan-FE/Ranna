# Vehicle businesses — implemented behavior and rollout

Updated 30 October 2026. Implemented locally in the production app; provider setup, hosted integration and real-device acceptance remain separate launch steps.

## Business setup and QR intake

Approved owners choose Car wash or Car detailing during signup, confirm email and complete setup. Existing snapshots remain compatible. Team signup uses the owner's workspace. Business type is a validated preference and never grants access.

In Settings, enable the waiting list and online check-in. The waiting screen then provides an entrance QR to `/join`. This is a separate public capability from an individual customer ticket. It has no scheduled expiry, but the owner can replace it, immediately invalidating old entrance codes. Disabling online check-in or waiting also closes the entrance. Printed codes use the current origin: print only from the intended business domain.

Customers enter a normalized phone number and at least a model or plate. Egyptian local numbers, international numbers and Arabic/Persian digits are supported. Name is optional. Staff-assisted check-in uses the same fields. A successful submission creates a waiting entry and returns its private seven-day tracking link. A retry uses the same request ID; duplicates do not create another entry.

There is one active visit per normalized phone number in this pilot. Duplicate/closed/full joins are rejected. Admission under the database workspace lock is limited to 20 successful joins/minute and 200/hour per workspace. Add hosting-level abuse controls before public rollout; this is not a claim that all failed traffic is rate limited. Customer phone entry does not verify identity or enable SMS/WhatsApp.

## Waiting and service lifecycle

The owner sets an arrival allowance from 1–60 minutes and chooses staff-confirmed or automatic skipping. A called entry captures its own deadline and mode; later policy edits do not shorten an existing call. The default is a five-minute allowance with staff confirmation.

Acknowledging an alert means it was seen. It does not confirm arrival, start service, award loyalty or complete handover. Staff can extend called turns by five minutes from the UI, skip after the deadline, or cancel. A skipped entry can return to the end with its original public number/link. Requeueing cannot duplicate an active phone number.

Automatic expiry is enforced by server transitions, not the browser clock. Live workspace/ticket/entrance reads settle due turns, and the authenticated `/api/jobs` scheduler handles unattended expiry (up to 50 due workspaces per run). The scheduler still needs hosted configuration; no cron is provisioned by this change. Skipping does not call another vehicle automatically.

Vehicle flow: `waiting → called → in_service → ready → completed`, with cancellation/no-show paths. Starting service creates a numbered pickup/service order linked to the original waiting entry. The customer keeps the original waiting link throughout. Service staff mark ready and confirm physical handover/completion. Legacy generic waiting entries retain their former served state.

## Employee rotation — assigned at service start

Updated 1 November 2026 (user decisions: optional login links, just-in-time assignment, shift times suggest a handover the manager confirms). Earlier versions reserved a worker for a waiting car; that drained the rotation and is no longer offered.

- Up to 50 active employee records (archived ones keep history). Each may be linked to one staff login; linked workers see "Only my cars" and can set their own break.
- **Start service → name:** when a car starts, Ranna assigns the first free worker on the active shift in rotation order. Staff with `employee_assign` can pick another free worker; out-of-turn needs a reason. Busy, on-break, off-shift and archived workers are never assignable. With no free worker the car waits.
- Round robin moves the assigned worker to the back; fixed order always starts from the top. If a car is reassigned or cancelled before it is ready, the displaced worker's turn is restored.
- In-service tickets can still be reassigned with a reason. A ready vehicle that returns to preparation drops a worker who is no longer free.
- Workers with no shift ticked are floaters on every shift. The active shift is switched by a manager; when a shift's reference start time passes (Cairo), My shift suggests the handover with who arrives/leaves. Cars in service keep their worker.
- Today's team strip on My shift shows free/busy/break per worker; service staff, `employee_assign` holders and the linked worker toggle breaks in one tap.
- Assignment history, time, reason and actor remain on the order and its archive. Legacy reservations created before this change are still honoured at start.

## Loyalty

Vehicle cards use normalized phone numbers and names, with a 100-card pilot limit. The check-in team must verify the customer at reception and explicitly link their matching card before service starts. An anonymous phone submission never retrieves, merges or redeems a card. Customer tracking exposes only a staff-linked card's progress/expiry, not the phone number, internal notes, other cards or history.

Owners configure 1–30 completed visits per cycle, an optional staff instruction at each visit, optional program start/end dates and optional card validity (1–730 days from the first earned visit, or no card expiry). Date-only settings use Africa/Cairo calendar boundaries, including seasonal offset changes.

Each completed handover earns at most one visit. Waiting, calls, acknowledgements, readiness, cancellations and no-shows earn nothing. A card's rules are captured when it starts earning; existing earned cycles keep their original rules after owner edits. Staff can see milestone instructions before service, and the earned milestone note/version/visit is saved on the completed order for evidence. Notes do not change prices or issue discounts automatically.

Expiry prevents further earnings/redemption on that cycle; it does not erase history or prevent completing the service. Staff can explicitly renew an expired cycle, retaining its prior balance/rules in history. History is capped at 50 cycles per card and renewal stops at that boundary rather than silently purging it. Assignment history is likewise capped at 100 changes per order. A consumed reward is a separate staff-confirmed action; a fully redeemed cycle adopts current rules when it next earns.

A self-service wallet, phone verification, account recovery, consent ledger, payments and automatic reward fulfillment are not included. Legacy generic cards remain name based.

## Customer promotion

The owner can enable one text offer card with a title, description, optional HTTPS service link and optional start/end dates. A saved preview appears in Settings. Active offers appear below live customer status/actions; the ticket remains the primary purpose of the page.

Offer links open with no referrer and do not receive the customer's access token or vehicle details. Without a link, the card tells the customer to ask reception. There are no uploads, advertising networks, tracking pixels, pop-ups or automatic changes to service/price/priority.

## Source map

- `lib/vehicle.ts`, `lib/cairo-time.ts`: input normalization, policy schemas, rotation/loyalty helpers and Cairo dates.
- `lib/model.ts`: all transitions, assignment/loyalty snapshots and invariants.
- `lib/access.ts`: role rules, separate entrance signature and deliberate customer/display projections.
- `lib/mutations.ts`, `lib/queue-server.ts`: CAS writes, scoped deduplication, linked notification events and expiry settling.
- `app/api/join/route.ts`, `app/join/`: public entrance API/page.
- `app/ui/vehicle-workspace.tsx`, `app/ui/vehicle.css`: vehicle queue, sorted manager dropdown, staff/customer fields, owner policy forms, employee roster and loyalty cards.
- `supabase/migrations/20261030001103_vehicle_workflows.sql`: transactional join admission/current QR checks, new role actions, linked outbox/terminal archive, locked enrollment and due-queue discovery.
- `tests/vehicle*.test.ts`: domain and embedded PostgreSQL regressions.
- `scripts/vehicle-browser-check.mjs`: browser flow with API fixtures backed by the real domain model. Fixtures are not live Supabase integration.

## Hosted acceptance still required

Apply migrations in filename order to development first. Verify live signup/confirmation, owner provisioning, QR join and replacement, staff permissions/revocation, two-manager assignment races, expiry with closed screens, requeue, original-link service progress, loyalty expiry/redemption and both waiting/order alert cycles. Then test actual Android/iPhone scans, permission handling and phone alerts on an authorized HTTPS deployment. Agree retention, backups and hosting rate limits before sustained use.
