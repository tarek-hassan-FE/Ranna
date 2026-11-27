import { test, expect, noOverflow } from "./fixtures";

const primary = "00000000-0000-4000-8000-000000000011";
const secondary = "00000000-0000-4000-8000-000000000012";

test("dashboard handover opens the ready lane with the prepaid balance due", async ({ page, state, t }) => {
  Object.assign(state.workspace.tickets[0], {
    status: "ready", readyAt: Date.now(), washPassId: primary,
    services: { revision: 1, total: 20000, note: "", items: [
      { id: primary, title: "Exterior wash", icon: "wash", price: 15000 },
      { id: secondary, title: "Wax", icon: "wash", price: 5000 },
    ] },
  });
  state.coverage = { "ticket-one": { coveredPrice: 15000, state: "reserved" } };
  state.branches = [{ id: primary, name: "Maadi" }, { id: secondary, name: "التجمع الخامس - القاهرة الجديدة" }];
  await page.goto("/?view=overview&branch=" + secondary);
  await page.getByRole("button", { name: new RegExp(t("Ready to hand over", "جاهز للتسليم")) }).click();
  await expect(page).toHaveURL(new RegExp("view=shift.*branch=" + secondary));
  await expect(page.locator("#shift-tab-ready")).toHaveAttribute("aria-selected", "true");
  const summary = page.locator(".shift-card .service-summary");
  for (const amount of [200, 150, 50]) await expect(summary.getByText(t(amount + " EGP", amount + " ج.م"), { exact: true }).first()).toBeVisible();
  await expect(summary).toContainText(t("Collect at handover", "المطلوب عند التسليم"));
  await noOverflow(page);
  if (page.viewportSize()!.width < 500) {
    await page.setViewportSize({ width: 320, height: 720 });
    const branch = await page.getByLabel(t("Active branch", "الفرع الحالي")).boundingBox();
    expect(branch!.width).toBeLessThan(150);
    await noOverflow(page);
  }
});

test("QR maintenance link preserves the selected branch", async ({ page, state, t }) => {
  state.branches = [{ id: primary, name: "Maadi" }, { id: secondary, name: "New Cairo" }];
  state.workspace.guests.push({
    id: secondary, number: 1, status: "waiting", name: "", size: 1, source: "qr", createdAt: Date.now(),
  });
  await page.goto("/?view=shift&branch=" + secondary);
  await page.locator(".qr-review summary").click();
  await page.getByRole("link", { name: t("waiting list settings", "إعدادات الانتظار") }).click();
  await expect(page).toHaveURL(new RegExp("view=settings-waiting.*branch=" + secondary));
  await expect(page.getByRole("button", { name: t("Replace entrance QR", "غيّر كود المدخل") })).toBeVisible();
});

test("Business onboarding resumes at the service menu choice", async ({ page, state, t }) => {
  state.workspace.business.configured = false;
  state.workspace.business.onboarding = { step: 8, waitlist: true, completed: false };
  await page.goto("/?view=overview");
  await expect(page.getByRole("heading", { name: t("Offer service packages", "قدّم باقات خدمات") })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: new RegExp(t("Enable service packages", "فعّل باقات الخدمات")) })).toBeVisible();
});
