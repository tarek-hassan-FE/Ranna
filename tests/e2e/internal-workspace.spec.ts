import {test,expect,noOverflow,finishSetupAtCounter,boardIsWide,stageColumn,stageTab} from "./fixtures";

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
  await expect(page.getByRole("heading", {name:t("Branch right now","الفرع دلوقتي")})).toBeVisible();
  await expect(page.getByRole("heading", {name:t("Today’s summary","ملخص النهارده")})).toBeVisible();
  // The overview's Ready number opens the ready cars on the shift board.
  await page.getByRole("region", {name:t("Branch right now","الفرع دلوقتي")}).getByRole("button", { name: new RegExp("^" + t("Ready", "جاهزة")) }).click();
  await expect(page).toHaveURL(new RegExp("view=shift.*branch=" + secondary));
  // The handover shortcut lands on the Ready stage: its tab on phones, its column on wider screens.
  if (await boardIsWide(page)) await expect(stageColumn(page, t, "ready")).toBeVisible();
  else await expect(stageTab(page, t, "ready")).toHaveAttribute("aria-selected", "true");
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
  await page.goto("/?view=reception&branch=" + secondary);
  await page.locator(".qr-review summary").click();
  await page.getByRole("link", { name: t("waiting list settings", "إعدادات الانتظار") }).click();
  await expect(page).toHaveURL(new RegExp("view=settings-waiting.*branch=" + secondary));
  await expect(page.getByRole("button", { name: t("Replace entrance QR", "غيّر كود المدخل") })).toBeVisible();
});


test("Business owners finish setup before editing the service menu", async ({page,state,t}) => {
 state.workspace.business.configured=false;
 state.workspace.business.onboarding={step:8,waitlist:true,completed:false};
 await page.goto("/?view=overview");
 const branch=page.getByLabel(t("Branch name","اسم الفرع"),{exact:true});
 await expect(branch).toBeVisible();
 await page.reload();
 await expect(branch).toBeVisible();
 await page.locator(".onboarding-next").click();
 await finishSetupAtCounter(page,t);
 await expect(page.locator(".app-shell")).toBeVisible();
 expect(state.posts.every(post=>post.body.command?.action==="business.setup")).toBe(true);
});

test("a cashier can create a wash pass before looking up a customer", async ({ page, state, t }) => {
  state.role = "cashier";
  state.branches = [{ id: primary, name: "Maadi" }, { id: secondary, name: "New Cairo" }];
  state.workspace.business.servicesEnabled = true;
  state.workspace.business.services = { revision: 1, items: [
    { id: primary, title: "Exterior wash", icon: "wash", price: 15000, active: true, passEligible: true },
    { id: secondary, title: "Wax add-on", icon: "polish", price: 5000, active: true },
  ] };
  const phone = "+201012345678";
  const lookups: string[] = [];
  let sales = 0;
  await page.route(/\/api\/wash-passes(?:\?|$)/, async route => {
    const request = route.request();
    expect(request.headers()["x-ranna-branch"]).toBe(secondary);
    if (request.method() === "POST") {
      const sale = request.postDataJSON();
      expect(sale).toMatchObject({ action: "sell", phone, plate: "ABC123", serviceId: primary, quantity: 4, paid: 45000 });
      expect(sale).not.toHaveProperty("renewedFrom");
      sales++;
      return route.fulfill({ json: { id: sale.id, receipt:{id:sale.id,plate:"ABC123",service_title:"Exterior wash",
        quantity:4,price_piasters:45000,starts_at:"2026-11-27T00:00:00Z",expires_at:"2026-12-27T00:00:00Z"} } });
    }
    lookups.push(new URL(request.url()).searchParams.get("phone")!);
    if(lookups.length===1)return route.fulfill({status:503,json:{error:"Fixture lookup unavailable"}});
    return route.fulfill({ json: { passes: [{
      id: primary, phone, plate: "ABC123", service_id: primary, service_title: "Exterior wash",
      remaining: 4, quantity: 4, price_piasters: 45000, starts_at: "2026-11-27T00:00:00Z", expires_at: "2026-12-27T00:00:00Z",
    }] } });
  });

  await page.goto("/?view=shift&branch=" + secondary);
  // Pass actions live under "More check-in options"; the primary button opens reception registration.
  await page.getByRole("button", {name:t("More check-in options","طرق تسجيل تانية")}).click();
  await expect(page.getByRole("menuitem", {name:t("Find a pass","دوّر على اشتراك")})).toHaveAttribute("href","/?view=reception&id=passes&branch="+secondary);
  await page.getByRole("menuitem", {name:t("Sell a wash pass","بيع اشتراك غسيل")}).click();
  const mobile = page.getByLabel(t("Customer mobile", "موبايل العميل"));
  const find = page.getByRole("button", { name: t("Find passes", "دوّر على الاشتراكات") });
  await expect(mobile).toBeFocused();
  await expect(find).toHaveCount(0);
  expect(lookups).toEqual([]);

  await expect(page.getByRole("option",{name:"Wax add-on"})).toHaveCount(0);
  await mobile.fill(phone);
  await page.getByLabel(t("Vehicle plate", "لوحة العربية")).fill("ABC123");
  await page.getByLabel(t("Covered wash", "الغسلة المشمولة")).selectOption(primary);
  await page.getByLabel(t("Number of washes", "عدد الغسلات")).fill("4");
  await page.getByLabel(t("Amount received (EGP)", "المبلغ المستلم (جنيه)")).fill("450");
  await noOverflow(page);
  await page.getByRole("button", { name: t("Record paid pass", "سجّل الاشتراك المدفوع") }).click();
  await expect(page.getByRole("status")).toHaveText(t("Wash pass recorded.", "اتسجّل اشتراك الغسيل."));
  await expect(mobile).toHaveValue(phone);
  const receipt=page.getByRole("region",{name:t("Saved wash pass","اشتراك الغسيل المحفوظ")});
  await expect(receipt).toContainText("450");
  await expect(page.locator(".wash-pass-desk").getByRole("alert")).toContainText(t("The pass is saved","الاشتراك اتحفظ"));
  await page.getByRole("button",{name:t("Retry lookup","حاول البحث تاني")}).click();
  await expect(page.getByRole("heading",{name:"Exterior wash · ABC123"})).toBeVisible();
  expect(lookups).toEqual([phone,phone]);
  expect(sales).toBe(1);

  await page.getByRole("button", { name: t("Renew pass", "جدّد الاشتراك") }).click();
  await expect(mobile).toHaveValue(phone);
  await expect(mobile).toHaveAttribute("readonly", "");
  await expect(page.getByLabel(t("Covered wash", "الغسلة المشمولة"))).toHaveValue("Exterior wash");
  await page.getByRole("button", { name: t("Cancel", "إلغاء") }).click();
  await expect(page.getByRole("heading", { name: "Exterior wash · ABC123" })).toBeVisible();
});

test("reception explains why wash pass sales are unavailable", async ({ page, state, t }) => {
  state.branches = [{ id: primary, name: "Maadi" }, { id: secondary, name: "New Cairo" }];
  state.workspace.business.servicesEnabled = true;
  state.workspace.business.services = { revision: 1, hiddenIds: [primary], items: [
    { id: primary, title: "Exterior wash", icon: "wash", price: 15000, active: true, passEligible: true },
    { id: secondary, title: "Wax add-on", icon: "polish", price: 5000, active: true },
  ] };
  await page.goto("/?view=reception&id=passes&branch=" + secondary);
  const create = page.getByRole("button", { name: t("Sell a wash pass", "بيع اشتراك غسيل") });
  await expect(create).toBeDisabled();
  await expect(page.getByRole("link", { name: t("Open service menu", "افتح قائمة الخدمات") }))
    .toHaveAttribute("href", "/?view=services&branch=" + secondary);
  await expect(page.getByRole("button", { name: t("Find passes", "دوّر على الاشتراكات") })).toBeEnabled();
  await noOverflow(page);

  state.selectedPlan = "starter";
  await page.reload();
  await expect(create).toBeDisabled();
  await expect(page.getByRole("link", { name: t("View Ranna plan", "شوف باقة رنّة") })).toBeVisible();
});

test("the service menu has its own navigation item and keeps the active branch", async ({page, state, t}) => {
  state.branches = [{id:primary,name:"Maadi"},{id:secondary,name:"New Cairo"}];
  const index = "/?view=settings-home&branch=" + secondary;
  await page.goto(index);
  const settings = page.locator(".settings-index");
  // f579fd9 (PR #106) lists each team page by name in the settings index.
  const team = settings.getByRole("link", {name:t("Team access","صلاحيات الفريق"),exact:true});
  await expect(team).toHaveAttribute("href", "/?view=settings-team&branch=" + secondary);
  await expect(settings.getByRole("link", {name:t("Service menu","قائمة الخدمات"),exact:true})).toHaveCount(0);
  const mobileMenu = page.getByRole("button", {name:t("Open menu","افتح القائمة")});
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  await page.locator(".sidebar-nav").getByRole("button", {name:t("Service menu","قائمة الخدمات"),exact:true}).click();
  await expect(page).toHaveURL(new RegExp("view=services&branch=" + secondary));
  await expect(page.getByRole("heading", {name:t("Branch service menu", "خدمات الفرع")})).toBeVisible();
  await expect(page.locator(".workspace-footer")).toHaveCount(0);
  await page.goBack();
  await expect(team).toBeVisible();
});
