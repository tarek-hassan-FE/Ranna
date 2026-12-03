# 3 Dec 2026: structured plate number

Branch `codex/structured-plate-input`, PR into `develop`. Stacked on #152 (`codex/staff-ticket-car-first`), whose `CarName` is where staff see plates.

- `lib/plate.ts`: one match key for a plate however it was typed (digits, separators, look-alike letters), plus the split, format hints and the Egyptian-plate check.
  `public.ranna_plate_key` in SQL must stay identical; `tests/plate.test.ts` compares them.
- `app/ui/plate-field.tsx`: a plate-shaped input (letters box with on-screen Arabic keys, numbers box; no separate preview), soft hints, and "Other plate" free text. Used in reception registration and the wash-pass sale.
- `app/ui/plate-number.tsx`: how staff screens show a plate. Non-Egyptian plates stay plain text. Digits are Latin, per the app rule.
- Returning car: `GET /api/guests/lookup?plate=` (check-in access, exact plate, 60 a minute) offers the model, name and mobile. Staff use it or ignore it. Paired reception phones get the model and name only, never the mobile.
- Stored plate text is never rewritten. The customer's own forms (entrance QR, garage, booking) keep one free-text box; their plates match through the key.

## Migration: `20261203200000_plate_key.sql` (additive)

- `ranna_guest_profiles.plate_key`, a generated column with an index, filled in for existing rows.
- An expression index on `ranna_ticket_archive`, and the functions `ranna_plate_key` and `ranna_find_plate` (server only).
- `ranna_read_wash_passes` and `ranna_apply_wash_pass` match the car by key, so a pass sold for ا still covers أ.

Not applied to Preview or Production. Until it is, the returning-car offer stays hidden and the guest directory's plate filter returns an error. Everything else works.
