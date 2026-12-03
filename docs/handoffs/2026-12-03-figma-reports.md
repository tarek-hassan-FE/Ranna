# 3 Dec 2026: owner reports by day, month and quarter

Branch `codex/figma-reports`, PR into `develop`. Builds on the MVP stations work (PR 145, merged).

**Apply `20261203100000_owner_reports.sql` before releasing the app code.** Until it is applied, day and quarter
reports fail, and once an owner saves a service cost, check-ins that pick that service are rejected (the old
`ranna_check_services` compares the whole menu line). Not applied to any hosted database yet.

- Reports (`app/ui/monthly-reports.tsx`, `/api/reports?period=`): day, month or quarter in Cairo time; cars handed
  over, amount charged, most used services, cost and margin, then a paged visit table with CSV export. Still
  Business plan and owner only. Report emails stay monthly.
- "Charged" is the amount due at handover (services minus wash-pass coverage). Ranna never processes the payment.
- Cost and margin cover only cars with a recorded amount, a cost on every service and no wash pass. The page says
  how many cars that is.
- Services have an optional `cost` in integer piastres, set by the owner in the service form. It is removed from
  every other role's workspace, guest pages and station phones.
- The ledger (`ranna_capture_report_item`) now keeps each visit's services, total and cost. They are frozen when the
  visit is first recorded, so later menu edits do not rewrite history. Older visits have no cost.
