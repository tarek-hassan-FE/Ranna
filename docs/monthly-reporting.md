# Monthly reporting — Business package

Owners open **Monthly reports** from navigation. Admin/staff accounts cannot read the API or export customer records. Growth/Starter owners see an upgrade explanation; server enforcement remains authoritative. Changing packages does not erase the ledger.

## Records and definitions

The private reporting ledger is updated inside the existing workspace/archive transactions. It survives operational pruning. Waiting entries and linked service tickets are one visit, attributed to the waiting entry’s original Cairo check-in month, including cross-month service starts. Standalone tickets use their creation month. Confirmed visits have a phone; unused QR tickets appear separately as pending details. Returning visits mean a prior retained visit with the same phone, not an independently verified identity.

Current month summaries are live. Past months become unique saved snapshots on first request or the scheduler’s first run after month rollover. These are **check-in cohorts**, not financial close reports: completed counts reflect each cohort’s status when generated. The generated timestamp is displayed. Historical months through the migration month are labelled partial because removed records cannot be recovered. Month-over-month change compares the two whole retained cohorts; the current month is explicitly marked unfinished.

Wait time runs from queue registration to linked service-ticket creation. New direct-ticket service duration runs from guest details confirmation to readiness; linked queue service runs from service-ticket creation to readiness. Old direct tickets without reliable confirmation timestamps are excluded from timing samples. Medians and their sample counts are displayed. Employee totals attribute a visit to its last assigned employee, not every employee who touched it; they are workload indicators, not payroll or employee quality ratings. Revenue, tax, profit and payment figures are not inferred.

## CSV exports

- Performance: daily confirmed/completed/cancelled/no-show visits and monthly aggregate totals.
- Visits: stable visit ID, local timestamps, ticket number, confirmed guest name, phone, vehicle, state, employee and available durations.
- Employees: final assigned/completed visits and median recorded service duration.

Files use UTF-8 BOM, quoted fields, CRLF and spreadsheet formula neutralization. Phone cells beginning with `+` are treated as text. All dates use Africa/Cairo; digits remain Latin. Reports are private/no-store, download-only responses. The API pages database reads in batches of 1,000 and rejects exports over 25,000 rows rather than truncating them. UI visits paginate in pages of 20. Owner report reads/exports share a 30-per-minute workspace limit.

## Optional monthly email

Configure these server-only variables in the deployment environment:

```
REPORT_EMAIL_API_KEY=<Resend API key>
REPORT_EMAIL_FROM=Ranna <reports@your-verified-domain>
```

Use a Resend-verified sender and existing HTTPS `NEXT_PUBLIC_SITE_URL`. [Send-email API](https://resend.com/docs/api-reference/emails/send-email) supports the performance CSV attachment. Guest-level exports stay behind normal owner sign-in; email links contain no capability or access token. The recipient is the verified owner Auth account, never an arbitrary submitted address. Sending is opt-in and the toggle remains unavailable until configuration exists. No provider keys or sender were configured by this implementation; no real reporting email was sent.

The existing authenticated `/api/jobs` scheduler generates the previous month and attempts at most two due workspaces per invocation. Keep it running every minute; no second cron is required. The production scheduler must execute the new application code after the PR is merged/deployed. At 100 businesses, the initial snapshot pass takes roughly 50 successful scheduler invocations, with mail retries afterward.

The delivery ledger has a two-minute lease, a stable per-workspace/month idempotency key, 15-minute retry delay and at most five attempts. Resend keeps [idempotency keys for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys); ambiguous deliveries older than 23 hours stop for support review instead of risking another send. Keep sender/site configuration stable during retries. “Sent” means accepted by the provider, not proof of inbox receipt. Failures are visible on the report page. Email trouble must not prevent push delivery or queue settlement.

## Rollout and verification

Both migrations are applied to the existing hosted Supabase project after separate explicit approvals: `20261031131135_monthly_reporting`, then `20261031134247_reporting_accuracy`. On new environments, apply both in that order before releasing reporting code. Do not reapply migration SQL that already appears in hosted history. Reporting uses private RLS tables and server-only function grants; no browser table policies or broad grants are needed. No new paid services were provisioned.

Automated verification covers metrics/sample counts, Cairo month rollover, CSV escaping, package/role entitlement logic, ledger retention, linked visits, tenant isolation, denied browser access, unique monthly snapshots, exclusive mail leases and the retry cutoff. The full 81-test suite and production build passed. Local API checks cover three CSV attachment responses and anonymous 401. Regular Chrome mobile review uses isolated fixture data, not a new live owner signup. Inbox delivery, physical-phone camera scan and background push require separate acceptance testing.
