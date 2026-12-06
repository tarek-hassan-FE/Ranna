# Pickup Search and Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An employee can find a customer's car on the Pickup screen quickly, and the cards stay in first-come-first-served order.

**Architecture:** Two pure functions in a new `lib/pickup-list.ts` (order, search), reusing `searchVisits` and `serviceSince`. `app/ui/station-mvp.tsx` renders them. It is the one component behind both the signed-in Stations tab and paired phones. No database, API or command changes.

**Tech Stack:** Next.js 16, React 19, TypeScript, `node:test`, Playwright (synthetic fixtures).

**Spec:** `docs/superpowers/specs/2026-12-05-pickup-search-design.md`

## Global Constraints

- Branch `codex/pickup-search`, worktree `/Users/tarekhassan/Ranna/.worktrees/pickup-search`; PR into `develop`.
- Pickup only. Reception list, My Shift, customer ticket, public display unchanged.
- Cards keep the 3 Dec order: car, mobile, ticket number small. Pickup shows the customer's number (`A-003`), never `W-`.
- Search box: normal keyboard. Placeholder «رقم التذكرة أو الموبايل أو العربية» / "Ticket, mobile or car".
- No-match text: «مفيش عربية مطابقة» / "No car matches", with a clear button.
- Button wording: «جاهزة للتسليم» and «تم التسليم». English ("Ready for pickup", "Handed off") and toasts unchanged.
- UI digits are Latin; Arabic digits typed in the box work. Arabic RTL at 320 and 390px first, then English.

## Review Focus

- Arabic spelling variants of a make («هيونداى» for «هيونداي») must still match. Test in Task 1.
- A `W-05` typed on Pickup must not match anything by ticket number. Test in Task 1.
- After "Handed off" while searching, the box clears, so the next customer sees every car. Test in Task 2.
- A search with no match must not look like an empty yard: no-match message, header counts stay totals. Test in Task 2.
- Switching to Reception and back must not leave a hidden filter on. Test in Task 2.

---

### Task 1: Pickup order and search functions

**Files:**
- Create: `lib/pickup-list.ts`
- Test: `tests/pickup-list.test.ts`

**Interfaces:**
- Consumes: `Visit`, `searchVisits` (`lib/shift-board.ts`); `serviceSince` (`lib/operations.ts`); `code` (`lib/model.ts`); `vehicleName`, `vehicleQuery` (`lib/vehicle-catalog.ts`); `PICKUP` (`lib/stations.ts`). Relative imports use the `.ts` extension.
- Produces:
  - `type PickupCar = Visit & { at: string }`
  - `pickupNumber(car: PickupCar): string` → `code(car.ticket.number)`, else `car.number`
  - `sortPickup(cars: readonly PickupCar[]): PickupCar[]` → new array; `at === PICKUP` first, then `serviceSince(ticket)` ascending, then ticket number
  - `searchPickup(cars: readonly PickupCar[], query: string): PickupCar[]` → input order kept; blank query returns all

- [ ] **Step 1: Write the failing tests**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickupNumber, searchPickup, sortPickup, type PickupCar } from "../lib/pickup-list.ts";
import type { Ticket } from "../lib/model.ts";

const car = (n: number, at: "wash" | "pickup", started: number, extra: Partial<PickupCar> = {}, ticket: Partial<Ticket> = {}): PickupCar => ({
  id: `c${n}`, stage: at === "pickup" ? "ready" : "in_service", at, number: `W-0${n + 4}`, since: started,
  ticket: { id: `t${n}`, number: n, name: "", reference: "", note: "", status: at === "pickup" ? "ready" : "preparing", createdAt: started, ...ticket },
  ...extra,
});
const ids = (cars: PickupCar[]) => cars.map(c => c.id);

test("ready cars first, then each group by wash start", () => {
  const cars = [car(1, "wash", 300), car(2, "pickup", 200, {}, { readyAt: 900 }), car(3, "wash", 100), car(4, "pickup", 50, {}, { readyAt: 950 })];
  assert.deepEqual(ids(sortPickup(cars)), ["c4", "c2", "c3", "c1"]);
});

test("undoing ready keeps the car's place; late details count from when they were entered", () => {
  const undone = car(1, "wash", 100, {}, { stations: [{ id: "wash", name: "", startedAt: 5000 }] });
  assert.deepEqual(ids(sortPickup([car(2, "wash", 200), undone])), ["c1", "c2"]);
  const late = car(3, "wash", 50, {}, { detailsConfirmedAt: 250 });
  assert.deepEqual(ids(sortPickup([late, car(2, "wash", 200)])), ["c2", "c3"]);
});

test("search by the customer's number, mobile, plate, model and name", () => {
  const cars = [
    car(3, "wash", 1, { phone: "+201012345567", plate: "س ص ع 4821", carModel: "Kia Cerato", name: "Mona" }, { guestId: "g1" }),
    car(8, "pickup", 2, { phone: "•••877", plate: "RDY222", carModel: "Hyundai Elantra" }),
  ];
  for (const q of ["A-003", "a3", "3", "٠٠٣", "567", "٤٨٢١", "س ص ع", "cerato", "كيا", "mona"])
    assert.deepEqual(ids(searchPickup(cars, q)), ["c3"], q);
  for (const q of ["877", "rdy", "هيونداي", "هيونداى"]) assert.deepEqual(ids(searchPickup(cars, q)), ["c8"], q);
  assert.deepEqual(searchPickup(cars, "W-07"), [], "the W number is not shown or matched on Pickup");
  assert.deepEqual(ids(searchPickup(cars, "  ")), ["c3", "c8"]);
  assert.equal(pickupNumber(cars[0]), "A-003");
});
```

- [ ] **Step 2: Run and see it fail**

Run: `node --experimental-strip-types --test tests/pickup-list.test.ts`
Expected: FAIL, cannot find `lib/pickup-list.ts`.

- [ ] **Step 3: Implement `lib/pickup-list.ts`**

`searchPickup` calls `searchVisits` on copies with `guest: undefined` and `number: pickupNumber(c)` (this is what stops `W-` matches), then also keeps cars where `vehicleQuery(query)` (2+ characters) is contained in `vehicleQuery` of `carModel` or of `vehicleName(carModel, true)`. Return the original objects.

- [ ] **Step 4: Run and see it pass**

Same command. Expected: 3 tests pass.

- [ ] **Step 5: Commit** `lib/pickup-list.ts tests/pickup-list.test.ts` — "Add Pickup ordering and search"

### Task 2: Pickup screen

**Files:**
- Modify: `app/ui/station-mvp.tsx`
- Modify: `app/ui/station-mode.css` (only if the borrowed search style needs it)
- Modify: `tests/e2e/station-mode.spec.ts`
- Create: `docs/handoffs/2026-12-05-pickup-search.md`; add it to `docs/handoffs/README.md`

**Interfaces:**
- Consumes: Task 1's `PickupCar`, `pickupNumber`, `sortPickup`, `searchPickup`.
- Produces: nothing for later tasks.

- [ ] **Step 1: Update and add browser tests** in `tests/e2e/station-mode.spec.ts`

Change the three button names to `t('Ready for pickup','جاهزة للتسليم')` and `t('Handed off','تم التسليم')`. Add:

```ts
test('pickup search finds a car for the customer at the counter',async({context,t,state})=>{
 seed(state);readyCar(state);
 const phone=await pair(context,t,state,'pickup');
 const cards=phone.locator('.mvp-car'),box=phone.getByRole('searchbox',{name:t('Find a car','دوّر على عربية')});
 await expect(cards).toHaveCount(2);
 await box.fill('RDY');
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('A-002');
 await expect(phone.locator('.station-head')).toContainText(t('1 ready · 1 in the wash','1 جاهزة · 1 في الغسيل'));
 await box.fill('zzzz');
 await expect(cards).toHaveCount(0);
 await expect(phone.getByText(t('No car matches','مفيش عربية مطابقة'))).toBeVisible();
 await phone.getByRole('button',{name:t('Clear search','امسح البحث')}).first().click();
 await expect(cards).toHaveCount(2);
 await box.fill('٢');
 await cards.first().getByRole('button',{name:new RegExp(t('Handed off','تم التسليم'))}).click();
 await expect(box).toHaveValue('');
 await expect(cards).toHaveCount(1);
 await noOverflow(phone);await phone.screenshot({path:shot('pickup-search'),fullPage:true});
});

test('switching stations drops the pickup search',async({page,t,state})=>{
 seed(state);readyCar(state);state.role='operator';
 await page.goto('/?view=stations');
 const tab=(name:string)=>page.locator('.station-tabs button',{hasText:name});
 await tab(t('Pickup','التسليم')).click();
 const box=page.getByRole('searchbox',{name:t('Find a car','دوّر على عربية')});
 await box.fill('RDY');
 await tab(t('Reception','الاستقبال')).click();
 await expect(box).toHaveCount(0);
 await tab(t('Pickup','التسليم')).click();
 await expect(box).toHaveValue('');
});
```

- [ ] **Step 2: Run and see them fail**

Run: `npx playwright test station-mode`
Expected: FAIL on the new Arabic button names and the missing search box.

- [ ] **Step 3: Change `app/ui/station-mvp.tsx`**

- `atPickup` = `sortPickup(...)`; `Car` becomes `PickupCar`; drop `since` and the `stationSince` import.
- State `query`; `choose()` resets it. Show the box only when `station === PICKUP && atPickup.length > 0`, above the list.
- Markup follows `my-shift.tsx`'s `label.my-shift-search` (import `./my-shift.css`): `type="search"`, no numeric `inputMode`, `enterKeyHint="search"`, `autoComplete="off"`, aria-label "Find a car" / «دوّر على عربية», clear button "Clear search" / «امسح البحث».
- Render `searchPickup(atPickup, query)` on Pickup. When empty with a query: `.station-empty` with "No car matches" / «مفيش عربية مطابقة» and a "Clear search" button.
- On Pickup, `CarIdentity number` and `carRef` use `pickupNumber(c)`.
- A successful "Handed off" resets `query`. Counts in the header and tabs stay unfiltered.
- Arabic button text: «جاهزة للتسليم», «تم التسليم».

- [ ] **Step 4: Run all gates**

Run: `npm run typecheck && npm test && npm run build && npx playwright test station-mode staff-car-identity && npm run security:scan`
Expected: all pass. Then read the `pickup-search` screenshots in Arabic: placeholder not cut off at 320px, icon not over the text.

- [ ] **Step 5: Write the handoff note** (behaviour, the two wording changes, the gates that actually ran and their results).

- [ ] **Step 6: Commit** — "Pickup: car search, first-come order, handover wording"
