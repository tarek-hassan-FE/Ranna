# 3 Dec 2026: elapsed service time

Branch `codex/elapsed-time`, PR into `develop`. Builds on `codex/figma-reports` (its ledger changes); merge that one first.

- While a car is in service the guest ticket, the My Shift card and the Pickup card show how long since the service
  started ("بقالها 12 دقيقة" / "Started 12 min ago"), updated in place with no motion and no estimate.
- Text: `elapsedLabel` in `lib/operations.ts`; component: `app/ui/elapsed.tsx`. The guest projection gets only a
  `serviceSince` time, while the car is in service.
- Service durations: the reporting ledger already keeps each visit's service start, ready time and service ids, so
  the duration is read from them (`serviceMinutes`). No extra column and no new migration.
- `serviceMedians` in `lib/reports.ts` gives the median minutes per service from handed-over visits with exactly one
  service. Nothing in the UI uses it yet; it is for future estimates.
