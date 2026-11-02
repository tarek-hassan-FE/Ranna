# Owner feature controls and guest key handover

Business details contains six owner-only switches: direct pickup tickets, entrance QR check-in, leave and return when called, employee assignment/rotation, loyalty, and customer promotions. Admins retain configuration access but cannot change enable states. The API and the locked PostgreSQL commit both enforce owner access. Waiting, Loyalty, Employees and Promotions retain their configuration and link back to Business details.

The internal vehicle queue is always available, including workspaces whose historical `waitlist` flag was false. QR availability depends on `joinEnabled`, configuration, current entrance capability and existing admission/plan limits. Waiting policy saves do not change feature switches. Promotion saves preserve the current switch and validate the resulting offer. Basic business saves cannot overwrite feature state.

`pickupEnabled`, `assignmentEnabled` and `returnEnabled` default to enabled when absent. Existing QR, loyalty and promotion switches keep their saved states. Direct vehicle pickup tickets are available in reception's check-in panel and reserve a private ticket whose customer supplies vehicle details. Disabling pickup blocks new direct tickets, not completion of existing ones or linked queue service tickets. Disabling assignment preserves roster/history and existing assignments but stops new selections/rotation; staff start work manually without capacity estimates. Growth/Business restrictions remain; a feature switch does not upgrade or activate a package.

## Guest paths

Entrance check-in requires an explicit, unselected answer to “Have you handed your car keys to the team?” It is a guest declaration, not staff verification.

- **Yes:** wait in the internal queue, then staff start service. No return call, arrival deadline or “I'm coming” acknowledgement. The customer still gets ready/handover updates.
- **No:** wait, receive a return call with the existing arrival allowance, acknowledge if desired, then use “I've now handed over my keys,” or have reception confirm physical receipt. Acknowledgement alone does not start service or confirm key handover.
- **Return mode disabled:** new QR guests must explicitly confirm handover before joining. Existing return-mode visits can still be called, acknowledge and hand over their keys.

The tracking page allows handover while waiting or called, before service starts or the visit is skipped/cancelled. A one-way change to handed-over clears call/acknowledgement/deadline fields, preserves queue order and the called reservation if present, and never automatically starts service. The staff shift card changes to Start service when queue/capacity allow. Already handed-over cars cannot be called back or marked no-show; cancellation remains explicit.

Staff-created/legacy visits with no recorded choice expose the same choices on their guest tracking page. They keep their existing staff service workflow until keys status is recorded. All newly submitted entrance QR visits wait for an explicit staff start, superseding the prior QR auto-start behavior.

Reception and service staff, owners and admins can use **Keys received** on My shift or History & entrance QR after physically receiving the keys. They must confirm the prompt. This separate staff action preserves the guest's reservation, clears the return deadline and allows a subsequent service start without requiring the guest's phone. `keysReceivedBy` stores the verified actor privately; customer projections omit that identity. Display roles and guest capabilities cannot invoke this action. Receipt alone never counts another check-in.

Existing active visits can be reopened through the entrance QR even when monthly new-intake usage is exhausted. The signed browser marker must match this business and an active visit. It does not unlock new intake; missing/expired/forged markers and finished visits still face the normal limit.

Vehicle onboarding uses the same internal-queue and independent feature concepts as Business details. Generic customer tickets retain order and service-desk language, with no vehicle key controls.

## Database rollout and verification

Migration `20261102102306_business_feature_controls.sql` is applied to hosted Ranna (`fkcdjwahrgwnxhuslzbo`). The function source hashes were checked against the previous migration before replacement. Functions remain invoker, empty search path, service-role-only. A rolled-back hosted synthetic probe verified owner-only switches and a called guest's key update, deadline removal and unchanged position; it left no accounts or visits behind.

During migration-first Git rollout, legacy deployed QR requests without a keys field retain their previous database transition contract. The new API requires the keys boolean and the new application no longer auto-starts QR joins. No data backfill, new table, environment variable or provider plan is required. Release the frontend through the feature PR; no manual production deployment or merge is included.

Validation: automated model/access/PGlite checks, production build, and `scripts/business-features-browser-check.mjs` for Arabic mobile/English desktop. Browser API responses are domain-backed fixtures; they are not physical push-delivery acceptance. Ignored screenshots and report: `artifacts/business-features/`.

Follow-up migration `20261102102702_staff_keys_received.sql` is locally tested and **not applied to hosted Ranna**. Apply it after the feature-controls migration and before deploying the staff receipt UI. It retains existing commit checks and adds strict one-guest receipt scope, actor audit and browser denial. Focused domain/route/PostgreSQL tests and `tests/e2e/operation-flows.spec.ts` cover the four operational review fixes.
