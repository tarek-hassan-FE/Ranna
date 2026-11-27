# Owner onboarding

Approved owners with an unconfigured vehicle workspace answer two questions. The display name accepts Arabic or English and appears in the ticket preview. The branch name completes setup. The workspace opens at branch Overview, where the owner can open the staff check-in form and print or preview the entrance QR. Additional branches only ask for a branch name, and the map link can be added in Center profile. Existing generic workspaces also ask whether staff use a waiting list.

## Defaults and settings

| Setting | New vehicle branch | Edit later |
| --- | --- | --- |
| Entrance QR check-in | On | Waiting & check-in |
| Join while keeping the keys | Off | Waiting & check-in |
| Pickup instructions | Standard reception text | Center profile |

The entrance QR shows any published center policy first, then asks about keys. When the branch requires keys, guests explicitly confirm handover before entering their details. When the owner allows guests to keep their keys, they can join the queue and return when called. When a branch changes the rule during check-in, the guest sees the current requirement and keeps the details they entered. Managers and receptionists with check-in access can still create visits manually through My shift. External booking availability is controlled separately.

The branch checklist links to the service menu, center policy, team access, shifts, timing and payment instructions. The owner can add priced services, offer passes and assign roles once those workflows are needed.

## Saving and rollout

The owner-only `business.setup` command saves the drafts and finishes through the existing workspace transaction. Refresh resumes from the saved name or generic branch, and a failed save keeps the form answer. Legacy drafts retain saved settings and prior pickup instructions. Completed branches retain their configuration and QR codes. Apply `20261128010000_new_branch_check_in_defaults.sql` to update the branch creation function before rolling out this UI.

Run `npm test` for domain and embedded PostgreSQL coverage. The Playwright suites in `tests/e2e/operation-flows.spec.ts`, `guest-validation.spec.ts`, and `pilot-followups.spec.ts` cover wizard resume, both key flows, stale rule recovery and branch handoff with synthetic APIs. For the focused standalone check, run `node scripts/owner-onboarding-browser-check.mjs` against a local Ranna server and set `BROWSER_TEST_URL` if the server uses a port other than 3011.
