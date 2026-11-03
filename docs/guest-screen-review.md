# Guest screen review — 3 November 2026

The guest's job is to register a vehicle, understand the current status and know when to act. The previous intake and tracking screens gave explanations and optional enrollment too much prominence, while errors gave too little useful guidance.

| Finding | Implemented response |
| --- | --- |
| One generic error asked for name, model and plate, even though name is optional and either vehicle identifier is sufficient. | Explicit optional name label, shared vehicle guidance and errors beside the relevant inputs in both entrance and reserved-ticket intake. |
| International format alone accepted incomplete Egyptian mobile numbers. | Shared server/client schema validates Egyptian mobile prefix and length; accepts local, Arabic/Persian digits, +20, 0020 and 20 formats. Other countries retain international structural validation. This does not verify ownership or whether a number is active. |
| Guests could submit from below the fields without knowing where to correct an error. | Submission renders all field errors, focuses and scrolls to the first invalid control in DOM order. Reduced motion uses immediate scrolling. Errors update on blur and while correcting a previously invalid field. Invalid input never reaches the intake POST. |
| Plain key radios were hard to scan and the explanatory copy was always long. | Large two-option radio cards with icons, selected state and conditional guidance. No default; native keyboard/radio semantics remain. Handover-only centres expose only the explicit handover choice. |
| Repeated operational copy competed with the next action. | Shorter intake introduction; saved-details explanation and privacy information expand on demand. Notification setup comes before optional loyalty. Already-recorded key handover becomes a compact confirmation instead of another full panel. |
| Loyalty signup competed with tracking and alerts. | An expandable optional loyalty row preserves enrollment access; earned card/reward information remains visible. |

The existing ticket capability, retry ID, queue order, acknowledgement, keys confirmation and service-start rules remain. Real handover is still required before declaring keys received. Neither choosing keys nor acknowledging an alert starts service.

Shared fields moved to `app/ui/guest-fields.tsx`, avoiding the operational workspace module in the entrance-page import. Server validation remains authoritative. No new dependency, database migration or environment variable.

Verification: focused phone/domain tests, production build and Arabic/English Chromium plus 320px WebKit browser fixtures. Browser checks cover first-invalid focus/scroll, error correction, either vehicle identifier, explicit key choice/keyboard control, handover-only settings, duplicate-response data preservation, reserved-ticket intake, optional loyalty and overflow. Visual evidence stays in ignored `artifacts/guest-screen/`. Physical phone keyboards, actual notification delivery and real-world usability still need device/user acceptance.

## Grouped check-in follow-up

Entrance check-in now presents contact details, vehicle identification and key handover as separate steps. Reserved pickup intake uses the first two groups. Both end with an optional notification/setup step on the saved private ticket. Back preserves the draft; Continue validates only the visible group, and the final submission revalidates every field before using the existing intake API. A step cannot be skipped by pressing Enter.

Step changes synchronously commit the visible panel and focus its first input during the guest's Next/Back tap. The keys step focuses the selected or first radio without selecting it. The initial form also requests focus, but opening a software keyboard on first page load is controlled by the browser. In particular, [WebKit restricts software-keyboard activation outside a user gesture](https://bugs.webkit.org/show_bug.cgi?id=190017). Browser automation verifies focus, not a physical iPhone keyboard. The optional screen focuses its heading because it has actions rather than data-entry fields.

Panels use a short fade/vertical transition with a reverse direction on Back. Reduced-motion preferences disable both directions. Hidden groups stay mounted to preserve entries but are absent from keyboard navigation and the accessibility tree. Blur validation defers to in-form button actions to avoid inserting an error between pointerdown and click and moving the button out from under the guest.

A successful entrance registration navigates to its new private ticket with `setup=notifications`; reserved-ticket details expose the same optional screen after saving. Reloading setup never resubmits intake. Skip removes only the setup flag, preserving the signed link. Called, ready and terminal statuses immediately bypass and clear optional setup, keeping the operational action visible.

Installation uses the native `beforeinstallprompt` offer only when the browser supplies it, and requests installation only on the Install tap; otherwise browser-menu guidance is available. Safari reuses the existing Home Screen installation and secure pairing instructions. Installation and push permission are separate, neither is a condition of check-in, and dismissing either leaves the ticket available. See [MDN's installation-event reference](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event). No new phone/account linking, notification permission auto-prompt, manifest identity or server capability was added.

Final follow-up validation: production build/TypeScript, 26 focused domain/route checks and 48 Arabic/English Chromium + 320px WebKit browser executions passed. Screenshots inspected in ignored `artifacts/guest-steps/`. The reserved-ticket flow also verifies retaining an install offer received during data entry until the optional step.

## Approved minimal visual treatment

The user reviewed the local form and approved it for publishing on 3 November 2026. The final layout removes the enclosing card, repeated introduction and labelled numbered stepper. A quiet progress indicator and one heading lead each group. Name entry stays in an optional disclosure. Key handover uses two compact icon tabs with native radio behavior and full-size click targets.

Privacy information and policy links are always visible in a centered footer outside the intake form. The optional notification screen initially shows a short introduction and one setup action; installation, pairing and permission details appear only after that action. This keeps operational validation and the established pairing flow while reducing the initial visual load.

The local preview is available through `npm run preview:guest` with entirely synthetic API traffic. It is a developer script, not a deployed route or alternate release workflow.
