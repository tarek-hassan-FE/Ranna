# Operating day simulation — 2 November 2026

Run `node scripts/day-simulation.mjs` for three workers, or
`SIM_WORKERS=4 node scripts/day-simulation.mjs` for the capacity comparison.
Only an isolated PGlite database is used. No hosted business, customer or account
is read or changed. Synthetic artifacts are ignored under `artifacts/center-day/`.

The virtual clock moves forward minute by minute from 08:00 to 16:00 Cairo.
All current migrations are applied in filename order, including account-only
loyalty. Only the isolated SQL copies replace `now()` with the virtual clock.
Commands commit as `service_role`, with current membership checks and the same
staff audit enrichment as the server. The previous harness restored an obsolete
commit function and still expected same-day repeat stamps and standalone
redemption; it no longer exercised the current application correctly.

The day covers owner configuration, morning/lunch arrival bursts, reception QR
intake, guest key choices, staff key receipt, separate acknowledgement/service/
handover, worker rotation, a lunch break, a slow service, delayed collections,
two automatic no-shows, guest cancellation and three visits by one account.
It checks no worker double-booking, customer projection isolation, wrong-role
rejection, private table denial and one loyalty stamp per account per Cairo day.

## Results

| Metric | 3 workers | 4 workers |
| --- | ---: | ---: |
| Check-ins (56 entrance + 1 direct pickup) | 57 | 57 |
| Completed handovers | 54 | 54 |
| No-shows / cancellations | 2 / 1 | 2 / 1 |
| Largest waiting + called queue | 15 | 12 |
| Median queue wait before service | 43 min | 13 min |
| Longest queue wait before service | 98 min | 65 min |
| Active visits left at close | 0 | 0 |
| Successfully committed commands | 310 | 311 |

Queue waits cover vehicle queue visits that started service; the direct pickup
is excluded from this wait metric. This is a deliberately busy synthetic center,
not a prediction for a client's actual arrival patterns or staffing needs.
Under this workload, extra peak capacity reduces median waiting by 30 minutes.
The application does not silently add employees, change queue priority or skip
customers to manufacture better throughput.

## Fixed bottlenecks

- Delayed scanning of a reserved pickup QR inflated the staff service clock,
  overdue-service flags, owner median and future wait samples. These now use
  `detailsConfirmedAt`, falling back to `createdAt` for legacy tickets. This also
  aligns the dashboard with the existing monthly reporting SQL's intake clock.
- Wait estimates treated workers as interchangeable lanes. They now honor
  active assignments, queued reservations and queue start order, and avoid
  allocating a departing/break worker's car to the incoming shift's capacity.
- Guests could get numeric estimates while an earlier guest still had their
  keys and had not returned. Those estimates now use the existing reception
  confirmation fallback until the handoff is known.

Capacity and physical guest return remain operational constraints. Existing
long-service and overdue-pickup alerts fired during the simulation; the operator
completed the affected visits without changing their states automatically.

## Verification boundary

Focused domain tests and Arabic/English Chromium/WebKit browser fixtures cover
service timing, key return, guest wait copy and normal operational flows. The
simulation uses the actual domain and SQL functions, not eight hours of real
browser traffic. Custom SMTP, real account confirmation, physical QR scanning
and actual iPhone push delivery remain device/provider acceptance items.
