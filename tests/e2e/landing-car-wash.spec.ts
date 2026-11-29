import { test, expect, noOverflow } from './fixtures';

test('customer homepage opens the dedicated partner page', async ({ page, t, state }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t('Find your next car wash.Stay in the loop.', 'اختار غسلتك الجاية.وخليك متابع.'));
  await expect(page).toHaveTitle('رنّة — اكتشف مراكز الغسيل وتابع عربيتك');
  await expect(page.locator('.rnp-hero a[href="/guest"]')).toBeVisible();
  await expect(page.locator('#customers')).toContainText(t('Online booking is paused', 'الحجز الإلكتروني متوقف'));
  await expect(page.locator('.rnp-dashboard-explorer,.pricing-content,.rnp-demo')).toHaveCount(0);
  await expect(page.locator('.rnp-header nav')).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('customer-home.png'), animations: 'disabled' });
  await page.getByRole('link', { name: t('I run a car wash', 'أنا صاحب مركز غسيل'), exact: true }).click();
  await expect(page).toHaveURL(/\/partners$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t('Manage your car wash from check-in to handover.', 'دير مغسلتك من أول تسجيل العربية لحد تسليمها.'));
  await expect(page.locator('.partner-hero a[href="/auth?signup=1&plan=growth"]')).toHaveText(t('Create an owner account', 'اعمل حساب لمغسلتك'));
  await expect(page.locator('.rnp-site-footer a[href="/partners#features"]')).toBeVisible();
  await noOverflow(page);
  await page.locator('.partner-shift-preview').screenshot({ path: info.outputPath('partner-shift.png'), animations: 'disabled' });
  expect(state.posts).toEqual([]);
});

test('partner page is public, secured and explores illustrative tools without workspace reads', async ({ page, t, state }, info) => {
  const applicationReads: string[] = [];
  page.on('request', request => { if (/\/api\//.test(request.url()) && !request.url().includes('/api/manifest')) applicationReads.push(request.url()); });
  const response = await page.goto('/partners');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self' 'nonce-");
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page).toHaveTitle('رنّة للشركاء — دير مغسلتك من الاستقبال للتسليم');
  await expect(page.locator('.partner-hero')).toContainText(t('Business access needs approval from Ranna', 'فريق رنّة بيراجع طلبك'));
  await expect(page.locator('.partner-shift-preview')).toContainText(t('Example shift', 'مثال لوردية'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.partner-shift-preview li')).toHaveCount(3);
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('partner-hero.png'), animations: 'disabled' });
  await page.locator('.partner-hero a[href="#dashboard"]').click();
  await expect(page).toHaveURL(/#dashboard$/);
  await expect(page.locator('#dashboard')).toBeInViewport();
  const controls = page.getByRole('group', { name: t('Explore dashboard previews', 'استكشف أمثلة لوحات المتابعة') });
  for (const [label, heading] of [
    [t('Team workload', 'توزيع شغل الفريق'), t('Who can take the next car?', 'مين يستلم العربية الجاية؟')],
    [t('Monthly performance', 'أداء الشهر'), t('What should change next month?', 'إيه يتغيّر الشهر الجاي؟')],
    [t('Today’s operations', 'تشغيل النهارده'), t('Where is today getting stuck?', 'شغل النهارده واقف فين؟')],
  ]) {
    await controls.getByRole('button', { name: label }).click();
    await expect(controls.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await noOverflow(page);
  }
  await page.locator('#dashboard').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('partner-tools.png'), animations: 'disabled' });
  const faq = page.locator('#questions details').first();
  await faq.locator('summary').click();
  await expect(faq.locator('p')).toContainText(t('online booking is currently paused', 'الحجز الإلكتروني متوقف حاليًا'));
  await expect(page.locator('.partner-booking-note')).toContainText(t('Customers pay the center directly', 'العميل بيدفع للمركز مباشرة'));
  expect(applicationReads).toEqual([]);
  expect(state.posts).toEqual([]);
});

test('partner demo, prices, language switch and keyboard access work', async ({ page, t, ar, state, browserName }) => {
  await page.goto('/partners');
  // WebKit on macOS uses Option-Tab to include links in keyboard navigation.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(page.getByRole('link', { name: t('Skip to content', 'انتقل للمحتوى') })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  const demo = page.locator('.rnp-demo');
  const labels = [t('Assign & start washing', 'عيّن الموظف وابدأ الغسيل'), t('Mark vehicle ready', 'علّم العربية جاهزة'), t('Customer: I’m on my way', 'العميل: تمام، جاي'), t('Staff: confirm handover', 'الموظف: أكّد التسليم'), t('Try the journey again', 'جرّب الرحلة من الأول')];
  const headings = [t('Wash in progress', 'الغسيل شغّال'), t('Your car is ready', 'عربيتك جاهزة'), t('Customer is on the way', 'العميل جاي يستلم'), t('Handover confirmed', 'تم تسليم العربية'), t('Checked in', 'تم التسجيل')];
  for (let i = 0; i < labels.length; i++) {
    await demo.getByRole('button', { name: labels[i] }).click();
    await expect(demo.getByRole('heading', { name: headings[i], exact: true })).toBeVisible();
  }
  await page.locator('#pricing').scrollIntoViewIfNeeded();
  // Prices are published by the creator and read from the configured database, so derive
  // the expected annual quote from the monthly card instead of hard-coding catalogue values.
  const starter = page.locator('.pricing-card').first();
  const digits = (text: string) => Number(text.replace(/[^0-9]/g, ''));
  const monthly = digits(await starter.locator('.pricing-price strong').innerText());
  const planDiscount = await starter.locator('.pricing-discount').count() ? digits((await starter.locator('.pricing-discount').innerText()).split('·')[1]) : 0;
  const base = planDiscount ? digits(await starter.locator('.pricing-discount del').innerText()) : monthly;
  const annualButton = page.getByRole('button', { name: ar ? /^سنوي · وفّر/ : /^Annual · save/ });
  const annualDiscount = digits(await annualButton.innerText());
  await annualButton.click();
  const annual = Math.round(base * 12 * (100 - planDiscount) * (100 - annualDiscount) / 10000);
  await expect.poll(async () => digits(await starter.locator('.pricing-price strong').innerText())).toBe(annual);
  await expect(page.locator('.pricing-card').first().getByRole('link')).toHaveAttribute('href', '/auth?signup=1&plan=starter&cycle=annual');
  await page.getByRole('button', { name: t('Monthly', 'شهري'), exact: true }).click();
  await expect.poll(async () => digits(await starter.locator('.pricing-price strong').innerText())).toBe(monthly);
  await noOverflow(page);
  await page.locator('.language-button').click();
  await expect(page.locator('html')).toHaveAttribute('dir', ar ? 'ltr' : 'rtl');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ranna-language-v2'))).toBe(ar ? 'en' : 'ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar ? 'Manage your car wash from check-in to handover.' : 'دير مغسلتك من أول تسجيل العربية لحد تسليمها.');
  await noOverflow(page);
  await page.locator('.partner-final a[href="/auth?signup=1&plan=growth"]').click();
  await expect(page).toHaveURL(/\/auth\?signup=1&plan=growth$/);
  expect(state.posts).toEqual([]);
});
