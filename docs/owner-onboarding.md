# Owner onboarding

An approved car-wash owner names the center and first branch, then answers only the questions that affect day-one operations. Each screen asks one question. The branch can run reception with the existing till, or record prices in Ranna when the selected plan supports service menus. The owner only enters a wash name and price if the menu needs its first priced service. A Starter branch goes directly to the reception question.

The owner can cover check-in themselves or grant the first receptionist access to the active branch. The final screen shows whether that person has signed in. The owner shares the sign-in link and covers reception while the employee’s first sign-in is pending. Reception permission lets an employee check in cars. Service and handover stay with the owner or their existing authorized team.

If the center needs a policy, the owner enters existing Arabic policy text and reviews it before publishing. A previously published policy can carry forward. English text and assisted acknowledgement are editable in Center policy. The final screen opens reception, previews guest intake and links to the entrance QR for printing.

## Defaults and later settings

| Setting | New vehicle branch | Edit later |
| --- | --- | --- |
| Entrance QR check-in | On | Waiting & check-in |
| Join while keeping the keys | Off | Waiting & check-in |
| Pickup instructions | Standard reception text | Center profile |
| Estimate for a typical wash | 20 minutes | Timing & follow-up |

The overview shows compact progress for optional setup and links to the remaining policy, team, service menu and shift settings that apply to the branch. Reception tools keeps the entrance QR available. Public contact details, map link, wash passes and loyalty are available in Settings. Additional branches still start by naming the branch. Generic businesses keep their waiting-list setup.

## Saving and rollout

The owner-only `business.setup` command checkpoints answers and resumes at the next question. The final review uses the existing service menu, staff access and policy APIs, then marks the workspace configured. A failed write keeps the branch in setup. Retrying reuses any menu item or reception assignment already saved. A previously configured center opens its existing workspace as usual. The first-day wizard needs no new migration.

Run `npm test` for domain and embedded PostgreSQL coverage. `tests/e2e/operation-flows.spec.ts` covers the first-day paths with synthetic APIs. `node scripts/owner-onboarding-browser-check.mjs` can exercise the Starter path on a local Ranna server using `BROWSER_TEST_URL`.
