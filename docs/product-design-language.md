# Ranna product design language

A receptionist should be able to identify the next action on a ticket at arm’s length. A guest using the entrance QR should see one question and know what happens when they continue. Use these two tasks to judge density and emphasis.

## Findings from the implementation

| Surface | Finding | Design decision |
| --- | --- | --- |
| Workspace, owner setup, guest intake | Three different minimum field heights, multiple corner radii, and separate focus treatments for the same interaction | Share the operational metrics in `app/design-tokens.css`. Use the existing Figtree, Cairo, forest and citron identity. |
| Guest contact step | Phone help was a sibling of the whole field. Two negative margins pulled it back towards the input, including when an error appeared. | Group the label, control, error and help in one field. Preserve their reading order and accessible descriptions. |
| Generic owner setup | The waitlist switch suggested an immediate change. The form actually saved on submission. | Make the whole checkbox row selectable and commit the answer with the step’s submit button. |
| My shift | Attention chips and focused tickets used citron outlines on light surfaces. Ready tickets also use citron to communicate operational state. | Give keyboard focus a distinct dark violet ring. Keep the status label visible during focus. |
| Settings index | Groups rendered headings even when the current role had no destination in that group. | Render a group only if it contains a permitted destination. |
| Remaining legacy surfaces | Workspace styles are split across global, theme, system and feature files. The customer ticket, display and marketing pages also use deliberately oversized numbers and illustrations. | Change the rule that owns the component. Keep the ticket number readable from a distance. Keep illustration dimensions local to the artwork. |

## Spacing and shape

Use the existing seven spacing tokens. Values are CSS pixels. The parent owns the gap between siblings. A child owns its internal padding. Assign one owner to each visible gap.

| Token | Size | Required use |
| --- | ---: | --- |
| `--rn-space-1` | 4 | Metadata lines, segmented-control inset |
| `--rn-space-2` | 8 | Icon and label, label and field, field and error/help, adjacent buttons |
| `--rn-space-3` | 12 | Control padding vertically, items in a list, icon and multiline text |
| `--rn-space-4` | 16 | Phone page gutter and card inset, adjacent form fields, control padding horizontally |
| `--rn-space-5` | 24 | Section separation, desktop card inset, space before a form’s actions |
| `--rn-space-6` | 32 | Desktop page gutter, separation between major content groups |
| `--rn-space-7` | 48 | Start of a focused journey or a major page division |

Use logical padding, margins and alignment. At 320px, stack actions that cannot fit with their full translated labels. From 640px, use 24px workspace gutters and card padding. At 1024px, increase the workspace gutter to 32px. Set **minimum** control heights so large type and wrapped Arabic can expand. Normal buttons and fields start at 48px. Compact icon buttons and disclosure rows have a 44px target. The icon itself is usually 20px. Use 12px corners for controls, 16px for cards and 20px for dialogs. Reserve pill shapes for status, counts and switch tracks. Borders, focus rings, icon geometry, artwork and safe-area insets have their own measurements.

## Choose the element from the task

| User intent | Use | Ranna example and behavior |
| --- | --- | --- |
| Go to a URL | Anchor with a real href | Open a guest ticket. Preserve the active branch for staff destinations. Support opening in another tab. |
| Perform a command | Button with an explicit type | “Start wash” starts work. “Save changes” submits the form. One primary action per ticket or decision area. |
| Apply a binary setting immediately | Named switch with checked state | Enable a feature in Settings. During save, prevent duplicate requests. Restore the previous value and explain a failure. |
| Include an option in a future save | Native checkbox with a clickable label | Enable waiting list during setup, or assign several roles before Save. |
| Choose one of 2–4 short, comparable answers | Radio group with a legend | Choose a key handover option when the branch offers both. With only one permitted outcome, explain what happens. |
| Choose from a bounded list | Native select | Select a branch or shift. Keep the current value visible. |
| Find one item in a large catalog | Searchable combobox with listbox | Vehicle make/model. Support typing, arrows, Enter and Escape, plus a visible no-results message. |
| Switch a local panel | Tabs with selected state and keyboard navigation | Switch between queue stages. Use a link for a separate addressable destination. |
| Reveal optional detail | Details and summary | Show ticket history below its current state. Put the next operational action above the disclosure. |
| Read a state or a count | Text badge or plain text | “Ready”, “Collected”, or queue count. Include a word for the state and style interactive filters as controls. |
| Compare records by the same columns | Table with headers | Branch reports and guest history. Keep tabular numbers aligned. Provide local horizontal scroll if necessary. |
| Act on one record at a time | List of rows or cards | My shift. Order each ticket as identity, state, relevant time or amount, then action. |
| Confirm a high-consequence action | Named dialog with consequence and explicit action | Replace an entrance QR. Name the branch, identify which QR stops working, and return focus to the trigger. |
| Explain an input or error | Inline text associated with the input | Say how to fix the value. Preserve the draft. Use a toast for transient confirmation only. |

An action label must predict the very next screen or change. “Sell a wash pass” / “بيع اشتراك غسيل” opens the sale form. “Find a pass” / “دوّر على اشتراك” opens lookup. The final save records a payment already received at the branch.

Use visual weight to convey urgency. On the branch overview, put actionable exceptions first, group the current queue separately, and show daily totals as quieter rows. Show a wait duration beside a link to the queue while someone is waiting.

## Type, color and product language

- Use 16px for input and body text, 14px for labels, actions and explanatory text, 12px for timestamps and secondary metadata, and 20px for section headings. A routine workspace title can scale from 26px to 36px. Give the customer’s ticket number its own display scale.
- Use forest for primary action surfaces, paper for page backgrounds and white for work surfaces. Separate neighboring cards with a border. Use elevation for floating menus and dialogs. Keep long text on a quiet surface.
- Pair every status color with a localized label. Use neutral for waiting, violet for in-service or acknowledged, citron for called or ready, green for collected, and red for failure or destructive actions. The words distinguish stages that share a color. A guest acknowledging a notification and a staff member confirming handover are separate events.
- Use a verb and object on consequential actions. “Mark ready” / “علّمها جاهزة” changes the ticket state. “Confirm handover” / “أكّد التسليم” records physical handover. A message after a failed save should say what was retained and how to retry.
- In owner settings, say which branch or business a change affects at the decision point. In guest check-in, use the branch name the guest recognizes. In read-only displays, lead with the ticket number and status.
- Mirror directional arrows and align content to the reading edge. Preserve the intrinsic direction of phone numbers, identifiers and mixed-language names. Use Cairo with room for Arabic ascenders and descenders, and zero heading tracking in Arabic.

## Component acceptance

Review default, hover, keyboard focus, selected, disabled, busy, invalid, empty and success states wherever each applies. Verify the RTL and LTR versions at 320px, 390px and desktop with a long branch name and wrapped action labels. Check that a keyboard user can complete the task, read the error, correct it, and recover focus after a dialog closes. Respect reduced motion. Review the computed CSS from the production build because route styles can override a shared default.

For new operational UI, use the tokens above. When a component needs an exception, record the user task it serves beside its owning rule. For example, a display-board ticket number must be legible across a room. Existing route-specific CSS should converge as each component is touched.
