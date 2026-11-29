# Owner onboarding · 28 November 2026

- A new car-wash owner enters the display name and branch name. The branch checklist opens the manual intake directly and offers the entrance QR. Generic owners also choose whether to use a waiting list.
- New vehicle branches enable entrance QR and require the guest to hand the keys to reception. Use Waiting & check-in to allow guests to hold a spot while keeping their keys. The QR checks the current rule before accepting a visit. Existing branches preserve their effective settings.
- New branches use the standard reception instruction. Center profile remains the editor for pickup instructions and map links. Existing custom instructions are retained.
- Apply `20261128010000_new_branch_check_in_defaults.sql` before testing the additional-branch defaults on a hosted database. It replaces the branch creation function and leaves existing snapshots intact.
- TypeScript, the production build and 196 domain and embedded PostgreSQL tests passed locally. The Playwright server could not bind localhost in this session. The QR and staff paths still need a browser rehearsal in Preview.
