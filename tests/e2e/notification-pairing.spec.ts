import { test, expect, noOverflow } from './fixtures';
const ticket = '/?view=ticket&id=ticket-one&access=synthetic-capability';
const code = 'ranna-pair:v1:' + 'x'.repeat(43);
const standalone = () => {
  const media = window.matchMedia.bind(window);
  window.matchMedia = (q: string) => q.includes('standalone') ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false } as MediaQueryList : media(q);
};

test('iPhone browser copies a prepared connection token and reflects server-confirmed enrollment and mute', async ({ page, context, t }) => {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone Safari' });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { (window as any).__copied = text; } } });
  });
  let enabled = false, muted = false;
  await context.route('**/api/alerts/pair', async route => {
    const input = route.request().postDataJSON();
    if (input.action === 'offer') return route.fulfill({ json: { clipboard: code } });
    if (input.action === 'mute') { enabled = false; muted = true; }
    if (input.action === 'enable') { enabled = true; muted = false; }
    return route.fulfill({ json: { paired: enabled || muted, enabled, muted } });
  });
  await page.goto(ticket);
  await page.getByRole('button', { name: t('Copy connection code', 'انسخ كود التوصيل'), exact: true }).click();
  expect(await page.evaluate(() => (window as any).__copied)).toBe(code);
  await expect(page.getByRole('button', { name: t('Connection code copied', 'كود التوصيل اتنسخ') })).toBeVisible();
  enabled = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(t('Notifications enabled', 'الإشعارات مفعّلة'), { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('Mute this ticket', 'إيقاف للتذكرة دي') }).click();
  await expect(page.getByRole('button', { name: t('Enable notifications', 'فعّل الإشعارات'), exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('Enable notifications', 'فعّل الإشعارات'), exact: true }).click();
  await expect(page.getByText(t('Notifications enabled', 'الإشعارات مفعّلة'), { exact: true })).toBeVisible();
  await noOverflow(page);
});

test('installed app reads clipboard only after a tap, then connects and opens the ticket', async ({ page, context, t, state }) => {
  await context.addInitScript(standalone);
  await context.addInitScript(token => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => { (window as any).__reads = ((window as any).__reads || 0) + 1; return token; } } });
  }, code);
  await context.route('**/api/alerts/pair', async route => {
    const input = route.request().postDataJSON();
    return route.fulfill({ json: input.action === 'connect' ? { paired: true, ticketUrl: ticket } : { paired: false, enabled: false } });
  });
  // Let the guest hub finish loading centers: WebKit reports a fetch cancelled by navigation as a page error.
  const centers = page.waitForResponse(r => r.url().includes('/api/centers?'));
  await page.goto('/');await centers;
  await page.getByRole('button', { name: t('Connect notifications', 'توصيل التنبيهات') }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => (window as any).__reads || 0)).toBe(0);
  await dialog.getByRole('button', { name: t('Paste & connect', 'الصق ووصّل') }).click();
  await expect(page).toHaveURL(ticket);
  await expect(page.locator('.customer-ticket')).toBeVisible();
  expect(state.posts.some(p => p.path.includes('scan'))).toBe(false);
  await noOverflow(page);
});

test('clipboard denial and expired code keep a usable paste field and retry', async ({ page, context, t }) => {
  await context.addInitScript(standalone);
  await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => { throw new DOMException('Denied', 'NotAllowedError'); } } }));
  let attempts = 0;
  await context.route('**/api/alerts/pair', async route => {
    if (route.request().postDataJSON().action === 'connect') { attempts++; return route.fulfill({ status: 410, json: { error: 'Connection code expired. Copy a new one.' } }); }
    return route.fulfill({ json: { paired: false, enabled: false } });
  });
  await page.goto('/');await page.getByRole('button', { name: t('Connect notifications', 'توصيل التنبيهات') }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: t('Paste & connect', 'الصق ووصّل') }).click();
  await expect(dialog.getByRole('alert')).toContainText(t('Allow Paste', 'اسمح باللصق'));
  const field = dialog.getByRole('textbox');await field.fill('https://evil.example');
  const connect = dialog.getByRole('button', { name: t('Connect', 'وصّل'), exact: true });await expect(connect).toBeDisabled();
  await field.fill(code);await connect.click();await expect(dialog.getByRole('alert')).toContainText('Connection code expired');expect(attempts).toBe(1);
  await field.fill('ranna-pair:v1:' + 'y'.repeat(43));await expect(connect).toBeEnabled();await noOverflow(page);
});
