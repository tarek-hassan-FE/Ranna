# Mobile journey review — 31 October 2026

This is a roleplay usability review with observed UI evidence, not feedback from three real customers. Regular installed Chrome was used in Arabic/RTL at 390×844, with narrow-screen follow-up. Business setup, guest confirmation and employee assignment used isolated synthetic data. No live client tickets, memberships or selected packages were changed. Registration screens were reviewed, but a new live email/password account and email-confirmation round trip were not completed; existing pilot email approval and SMTP limitations still apply.

## Owner: registering and opening a new car centre

**My journey.** I opened owner registration with Business selected, reviewed the business type and package controls, then continued into an empty simulated owner workspace. First access correctly sent me to business setup. I edited the centre/branch fields and saved; the app opened the overview. I then reviewed monthly reports and the paginated visit directory inside Reports.

**What was useful.** Arabic is the default. Business type is a single choice. Plan preference survives the registration link. The seven-day trial explains that there is no card, immediate charge or automatic renewal. Business settings describe which collection instructions guests see. The first-access setup redirect prevents an unconfigured workspace being mistaken for a finished centre. Monthly reports give an owner a reason to revisit Ranna beyond checking today’s queue, and CSVs make the data usable outside the app.

**Friction found and changes made.**

| Priority | Finding | Implemented response |
|---|---|---|
| High | Email approval was easy to miss until well into registration. | A visible pilot-approval notice and contact link appear before the form. Access rules are unchanged. |
| Medium | Package and future billing choices made account creation feel like checkout, pushing email/password far down a phone screen. | Optional package controls now sit in a disclosure showing the selected package; no-charge/trial information stays visible. |
| Medium | Entering a long password on a phone offered no way to check a typo. | Added a show/hide password control; password values are never logged. |
| High | The empty overview gave statistics but little direction on what to do next. | Added a first-vehicle checklist linking employees/shifts, login permissions and the first QR ticket. It explains that employee records and login accounts are separate. |
| Medium | A report pagination refresh temporarily removed the report, collapsing page height and jumping back toward the top. | Keep existing report content while loading, then focus/scroll to the visit section after a page change. |

**My assessment.** The owner can now understand the pilot access condition before investing in the form and has a practical route from setup to the first vehicle. Historical reporting must remain explicit about gaps and timing samples; clean-looking numbers without those qualifications would be misleading. New monthly records label migration-era history partial and avoid fabricated revenue.

## Manager: queue and employee assignments

**My journey.** I opened the service screen as an admin/manager, switched through the operational screen layout and expanded a compact vehicle card. I inspected the rotation-sorted employee dropdown, selected a busy employee while another employee was free and observed the warning and required override reason. In the corrected build I confirmed the suggested free employee for an unassigned car and observed the persistent assigned name and success notice. I also inspected waiting-list call/assignment controls and the entrance QR section.

**What was useful.** Compact colored cards show the ticket, vehicle and correctly aligned Latin phone number without opening every record. The reception/service tabs keep the two main work surfaces close together. Employee dropdowns show availability in rotation order. Busy employees remain selectable, with a reason required for overrides. Assignment is an explicit action; the queue logic continues to select the next suitable person. Waiting and service states remain distinct.

**Friction found and changes made.** The largest issue was semantic: an unassigned car displayed the suggested employee under “Assigned employee.” That could make me believe the assignment had already happened. It now says “Not assigned yet,” separately identifies the suggested next employee and asks me to confirm. After confirmation, it displays the actual employee. The existing busy/other-shift warnings and reason requirement remain intact.

**My assessment.** The manager’s core workflow is understandable, but setup matters: a manager needs the admin role for assignments/settings; reception/service roles intentionally do not grant that authority. Shift switching remains manual. A future shift-handover summary could help a larger centre, but it should be designed with a real manager before adding automatic reassignment that might disrupt work. The monthly employee export reports final ownership of visits and does not pretend to measure individual productivity fairly across different service types.

## Guest: QR check-in, progress and collection

**My journey.** I opened the QR destination, entered synthetic required name/phone/model/plate and inspected the confirmation path. On a later visit the same browser prefilled the saved details and required confirmation again. In the corrected build I confirmed the returning guest details; the view changed to the live vehicle status at the top of the page. I inspected the ready state and its collection instructions, acknowledgement button and optional loyalty entry point.

**What was useful.** A normal visit does not require an account. The required fields are familiar and phone digits remain readable in Arabic. Returning guests can review saved information or forget it. The ticket status uses a large ticket number, vehicle identity, state color and progress steps. The ready state tells me where to collect the car. “I’m coming” acknowledges the alert without marking the vehicle collected. Loyalty signup is clearly separate from following the vehicle.

**Friction found and changes made.**

| Priority | Finding | Implemented response |
|---|---|---|
| Medium | Policy links appeared both inside the form and again beneath the ticket, pushing confirmation down unnecessarily. | Removed the duplicate in-form links; the page still includes policy links and the data-sharing explanation. |
| Medium | Repeated instructions restated every field below an already-labelled form. | Shortened the helper to saved-data retention and explicit visit confirmation. |
| High | Saving from the bottom of a long form could leave me looking below the new ticket’s main status. | Successful confirmation now returns to the page top. Verified with remembered details. |

**My assessment.** The clearest part is the individual progress/collection screen. The remaining critical real-device test is scanning a printed QR, using the phone keyboard, allowing notifications, locking the phone and returning after a network interruption. Browser emulation does not establish background delivery reliability, and this review did not grant notification permission or send a real push.

## Shared outcome and evidence

The shared operational design system remains in use: existing controls, spacing, RTL handling, status colors and mobile navigation. Reports use a horizontally scrollable visit table with pagination rather than squeezing six columns into unreadable cells. Three CSV downloads were checked for attachment headers and UTF-8 BOM; formulas/quotes/newlines are covered by tests. Full tests: **81 passed**. Production build and TypeScript passed.

Ignored evidence: `artifacts/mobile-journeys/` contains registration before/after, guest intake and confirmed/ready states, assignment before/after, reporting pagination and API CSV samples. SQL verification on the approved initial hosted migration confirmed four RLS reporting tables, blocked anonymous/browser exports and backfilled retained source records. Live reporting-email delivery is not configured or claimed. The reporting-accuracy follow-up was separately approved, applied and verified on hosted Supabase. Both migrations are applied; application changes still await PR merge/deployment.
