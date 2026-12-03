# 3 Dec 2026: pickup policy moved to the center policy page

Branch `codex/pickup-policy-center-settings`, PR into `develop`. Follows #145.

- The pickup policy field moved from Settings → Stations to Settings → Center policy, under the check-in policy.
  Same stored text (`business.pickupPolicy`), command, validation, permission and guest display. No migration.
- The Center policy page is now open to managers (`admin`), who see only the pickup policy there. Publishing the
  check-in policy stays owner-only, in the UI and in `/api/place-policy`.
- The check-in policy covers all branches; the pickup policy is saved per branch, so its panel names the branch.
- It does not depend on station mode.
