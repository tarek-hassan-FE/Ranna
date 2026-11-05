# Guest center copy removal — 5 November 2026

- Removed the requested wait disclaimer, 30-second refresh explanation and booking/account explanatory paragraph from guest center details in Arabic and English. Center cards already contain none of these paragraphs.
- Preserved estimated waits, refresh behavior, disabled booking and review authentication. Updated the existing browser expectation for the removed booking paragraph.
- Based on fetched develop `5c8abfc`, using `/tmp/ranna-remove-guest-copy` to preserve unrelated landing/tooling edits in the shared workspace.
- Validation: production webpack build including TypeScript passed; eight focused discovery and disabled-booking browser checks passed across Arabic/English Chromium phone, English desktop and Arabic 320px WebKit, using synthetic API fixtures on isolated ports 3040/3041. Diff whitespace check passed.
- Feature branch: `codex/remove-guest-center-notices`; PR targets develop. No production deployment.
