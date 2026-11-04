# Service packages

Growth and Business owners can prepare their service menu in Settings → Service packages, then enable it in Business details. The feature defaults off. Each item has a title, icon, price in EGP and availability setting; owners may edit, hide or remove items. Prices accept Arabic or Latin digits with up to two decimals and are stored as integer piastres. Limits: 30 items, 80-character titles, 0–100,000 EGP per service.

The ten icon choices cover exterior wash, interior cleaning, vacuuming, polish/wax, ceramic protection, wheels/tires, engine cleaning, glass cleaning, steam and full detailing. They were informed by public car-care menus, including [Pelican](https://www.pelicanautowash.com/services) and [R&R Hand Car Wash](https://rrhandcarwash.com/services/). Icons are bundled Lucide components; no remote artwork or owner-uploaded SVG is accepted. Owners supply their own names and prices.

After confirming visit details and keys, QR guests see selectable cards, a live total and optional instructions (500 characters). Selection is optional, with one of each service per visit. Confirmation saves the selection with the check-in, before optional notification setup. Legacy pickup QR intake follows the same pattern without the keys step. Instructions are separate from private staff notes.

The server accepts only item IDs and a catalog revision, validates current availability and calculates prices. If the menu changes while a guest fills the form, confirmation asks them to refresh and review the menu. Accepted selections retain their original titles, icons and prices across menu edits, deletion, feature pauses and plan downgrades. Starting service copies them from the waiting visit to its service ticket. Guest tickets, My shift and service cards display the services, total and instructions. No payment or tax calculation, quantities, staff-added services, or post-confirmation editing is included.

## Release

Apply `20261104001041_service_packages.sql` before merging/releasing the application. It adds a service-only validation helper and replaces `ranna_commit` with its existing implementation plus a call to that helper. No new table or browser grant is introduced. It validates owner-only changes, current plan, enablement, saved prices and immutable accepted selections under the existing locks. Older snapshots and clients without service fields continue working. Hosted migration application is separate from this feature PR; production is not manually deployed.

## Verification

Run typecheck, production build and the focused service-package, intake and plan-feature Node tests. The service-package Playwright spec covers Arabic mobile, English desktop and small WebKit layouts, multiple selections and outgoing payloads, owner price/icon edits, Starter locks, feature-off intake and saved guest/worker summaries. API fixtures and PGlite database tests are synthetic; no real customer data is used.
