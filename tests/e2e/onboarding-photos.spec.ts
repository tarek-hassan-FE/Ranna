import { expect, test } from "./fixtures";

const branchId = "00000000-0000-4000-8000-000000000010";
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/8MsAAAAASUVORK5CYII=", "base64");

test("owners can upload optional place and branch photos during onboarding", async ({ page, state, t }) => {
  state.workspace.business.configured = false;
  state.workspace.business.name = "Your business";
  state.branches = [{ id: branchId, name: "Maadi" }];
  const photos: Record<string, string | null> = { center: null, branch: null };
  const uploads: string[] = [];
  let failOnce = true;

  // WebKit's Playwright does not expose File/Blob request bodies (postDataBuffer() is null), so record
  // the exact bytes in the page before each upload and compare those when the body is not exposed.
  await page.addInitScript(() => {
    const original = window.fetch;
    const uploads: number[][] = [];
    Object.assign(window, { __photoUploads: uploads });
    window.fetch = async (input, init) => {
      if (String(input instanceof Request ? input.url : input).includes("/api/location-photos") && init?.body instanceof Blob)
        uploads.push([...new Uint8Array(await init.body.arrayBuffer())]);
      return original(input, init);
    };
  });
  await page.route("**/api/location-photos*", async route => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    if (params.has("id")) return route.fulfill({ body: image, contentType: "image/png" });
    if (request.method() === "GET") return route.fulfill({ json: { photos } });
    expect(request.headers()["x-ranna-branch"]).toBe(branchId);
    expect(request.headers()["content-type"]).toBe("image/png");
    const body = request.postDataBuffer()
      ?? Buffer.from(await page.evaluate(() => (window as unknown as { __photoUploads: number[][] }).__photoUploads.at(-1) ?? []));
    expect(body).toEqual(image);
    expect(params.get("expected")).toBe("none");
    const scope = params.get("scope")!;
    if (scope === "center" && failOnce) {
      failOnce = false;
      return route.fulfill({ status: 503, json: { error: "Photo unavailable" } });
    }
    uploads.push(scope);
    photos[scope] = crypto.randomUUID();
    return route.fulfill({ json: { id: photos[scope] } });
  });

  await page.goto("/?view=overview&branch=" + branchId);
  const form = page.locator(".onboarding-content");
  const next = form.locator(".onboarding-next");
  const save = form.getByRole("button", { name: t("Save photo", "احفظ الصورة"), exact: true });
  const saved = form.getByText(t("Photo saved.", "اتحفظت الصورة."), { exact: true });
  const file = { name: "wash.png", mimeType: "image/png", buffer: image };
  await next.click();
  await expect(form.getByText(t("Place photo (optional)", "صورة المكان (اختياري)"))).toBeVisible();
  await form.getByLabel(t("Choose center photo", "اختار صورة المركز")).setInputFiles(file);
  await save.click();
  await expect(form.getByRole("alert")).toHaveText("Photo unavailable");
  await save.click();
  await expect(saved).toBeVisible();
  await form.getByLabel(t("Display name", "الاسم اللي هيظهر للعملاء")).fill("Blue Bay Wash");
  await next.click();

  await expect(form.getByText(t("Branch photo (optional)", "صورة الفرع (اختياري)"))).toBeVisible();
  await form.getByLabel(t("Choose branch photo", "اختار صورة الفرع")).setInputFiles(file);
  await save.click();
  await expect(saved).toBeVisible();
  await form.getByLabel(t("Branch name", "اسم الفرع"), { exact: true }).fill("Maadi");
  await next.click();
  await expect(form.getByRole("heading", { level: 1 })).toHaveText(t("Where should customers collect?", "العملاء يستلموا منين؟"));
  expect(uploads).toEqual(["center", "branch"]);
  expect(state.workspace.business.configured).toBe(false);
});

test("owners can skip both photos", async ({ page, state, t }) => {
  state.workspace.business.configured = false;
  state.workspace.business.name = "Your business";
  state.branches = [{ id: branchId, name: "Maadi" }];

  await page.goto("/?view=overview&branch=" + branchId);
  const form = page.locator(".onboarding-content");
  const next = form.locator(".onboarding-next");
  await next.click();
  await form.getByLabel(t("Display name", "الاسم اللي هيظهر للعملاء")).fill("Blue Bay Wash");
  await next.click();
  await form.getByLabel(t("Branch name", "اسم الفرع"), { exact: true }).fill("Maadi");
  await next.click();
  await expect(form.getByRole("heading", { level: 1 })).toHaveText(t("Where should customers collect?", "العملاء يستلموا منين؟"));
});
