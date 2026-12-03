# 3 Dec 2026: a missed call moves the guest to the end of the line once

Branch `codex/missed-turn`, PR into `develop`. Builds on the MVP stations work (PR 145, merged).

- A called guest who does not arrive within the allowance goes back to waiting at the end of the line. The second
  miss drops them (`no_show`). The automatic expiry and the staff "Missed" button share `missTurn` in `lib/model.ts`.
- `missedCount` counts the misses; `missedAt` drives the message on the guest's ticket and a push notification. The
  next call clears `missedAt`. Staff bringing a dropped guest back resets both.
- Each miss adds an activity record in Arabic and English.
- Key handover and reordering may not change any other visit in the database, so an overdue turn waits for the next
  update instead of moving during those saves.
- Car-wash queues only; a generic waitlist has no arrival allowance and still marks a no-show at once.
- No migration: `ranna_commit` and `ranna_check_vehicle_transition` already allow called to waiting. PGlite tests
  cover both paths.
