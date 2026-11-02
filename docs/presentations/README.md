# Ranna client pitch

Open `ranna-client-pitch.html` in a browser. This self-contained English/Arabic deck targets car wash center owners, embeds its fonts and illustrations, and makes no network requests. Share the single HTML file directly. It is a sales artifact, not an application route.

Use the Arabic/English toggle to switch all copy, controls and the calculator. Arabic uses Cairo and right-to-left layouts; the language preference is saved locally when browser storage is available. Switching preserves the current slide and input values. Use the arrow buttons, arrow keys or Page Up / Page Down to navigate (horizontal keys follow the selected language direction). Overview shows every slide in a scrollable document. Fullscreen uses the browser's presentation mode. Print lays out one slide per landscape page; enable background graphics when saving a PDF. On phones, longer slides scroll naturally. Without JavaScript, all slides remain readable and the revenue example retains its default values.

Slide 9 contains an illustrative revenue calculator. It does not model profit, subscription return, observed results or guaranteed growth. Inputs are temporary and reset on reopening.

## Content maintenance

Reviewed against repository state on 1 November 2026:

- Package prices and allowances: `lib/plans.ts`, `docs/pricing-and-trials.md`.
- Customer, queue, vehicle, loyalty and team behavior: `AGENTS.md`, `app/ui/staff-settings.tsx`, and the source map in the handoff.
- The deck distinguishes vehicle-specific loyalty/dashboard features, package restrictions, browser notification requirements and invited trial onboarding.
- Commercial activation and support remain by arrangement. Do not describe online payment, SMS/WhatsApp delivery, guaranteed revenue or unconditional public signup as available features.

Recheck these sources before quoting packages to clients. The Figtree OFL license is embedded in the HTML. No private screenshots, test identities or tokens are included. The first slide uses a text-only layout. The loyalty illustration is embedded as a data URL. Source PNGs are retained in `assets/`, including the unused earlier cover image. Embedded Cairo and Figtree fonts include their OFL licenses.

Validation: all 11 slides rendered in English and Arabic at 1440×900 and fit at 1366×768; no horizontal overflow at 390×844. Checked calculator, language/state preservation, saved language, RTL keys, overview and reduced motion. Arabic landscape print proof generated. Application runtime and dependencies are unchanged.

Loyalty illustration entry and journey/status emphasis animations are finite, run in presentation mode, and are disabled for reduced motion and print. All text remains visible throughout.

Generation method: built-in image generation tool. Final prompts and source asset paths are in `assets/PROMPTS.md`. The art illustrates concepts, not actual customers or application screens.
