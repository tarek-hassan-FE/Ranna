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
