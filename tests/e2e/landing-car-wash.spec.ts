import { test, expect, noOverflow } from './fixtures';

test('car wash landing leads with guest connection and explores supporting dashboard views', async ({ page, t, state }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t('Closer to your customers.From the very first wash.', 'أقرب لعميلك.من أول غسلة.'));
  await expect(page).toHaveTitle('رنّة — صلة وصل بينك وبين مركز غسيلك');
  await expect(page.locator('.rnp-hero a[href="/auth?signup=1&plan=growth"]')).toBeVisible();
  await expect(page.locator('.rnp')).not.toContainText(/Cafés|takeaway|Retail|كافيهات|تيك أواي/);
  await expect(page.locator('.rnp-hero')).toContainText(t('Put your services in front of people', 'خلّي خدماتك توصل لناس أكتر'));
  await expect(page.locator('.rnp-connection-path')).toContainText(t('Follow your wash', 'تابع غسيلك'));
  const sections = await page.locator('main > section[id]').evaluateAll(nodes => nodes.map(node => node.id));
  expect(sections.indexOf('how')).toBeLessThan(sections.indexOf('dashboard'));
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath('car-wash-hero.png'), animations: 'disabled' });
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
  await page.screenshot({ path: info.outputPath('owner-dashboard.png'), animations: 'disabled' });
  const faq = page.locator('#questions details').first();
  await faq.locator('summary').click();
  await expect(faq.locator('p')).toContainText(t('A public center directory and paid promotion are not available today', 'دليل عام للمراكز وترويج مدفوع مش متاحين حاليًا'));
  expect(state.posts).toEqual([]);
});

test('wash demo separates readiness, acknowledgement and handover, and resets', async ({ page, t, state }) => {
  await page.goto('/');
  const demo = page.locator('.rnp-demo');
  const labels = [t('Assign & start washing', 'عيّن الموظف وابدأ الغسيل'), t('Mark vehicle ready', 'علّم العربية جاهزة'), t('Customer: I’m on my way', 'العميل: تمام، جاي'), t('Staff: confirm handover', 'الموظف: أكّد التسليم'), t('Try the journey again', 'جرّب الرحلة من الأول')];
  const headings = [t('Wash in progress', 'الغسيل شغّال'), t('Your car is ready', 'عربيتك جاهزة'), t('Customer is on the way', 'العميل جاي يستلم'), t('Handover confirmed', 'تم تسليم العربية'), t('Checked in', 'تم التسجيل')];
  for (let i = 0; i < labels.length; i++) {
    await demo.getByRole('button', { name: labels[i] }).click();
    await expect(demo.getByRole('heading', { name: headings[i], exact: true })).toBeVisible();
  }
  await noOverflow(page);
  await page.locator('#pricing').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: t('Annual · save 10%', 'سنوي · وفّر 10٪') }).click();
  await expect(page.locator('.pricing-card').first().locator('.pricing-price')).toContainText('8,629');
  await expect(page.locator('.pricing-card').first().getByRole('link')).toHaveAttribute('href', '/auth?signup=1&plan=starter&cycle=annual');
  expect(state.posts).toEqual([]);
});
