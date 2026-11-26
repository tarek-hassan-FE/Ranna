import { test, expect, type BrowserContext } from '@playwright/test';
// Run with playwright.pricing.config.ts; no deployed auth session is used.
async function creator(context: BrowserContext, role = 'creator') {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', exp: Math.floor(Date.now()/1000)+3600, role })).toString('base64url') + '.' + role;
  const value = 'base64-' + Buffer.from(JSON.stringify({ access_token: jwt, refresh_token:'synthetic', expires_at:Math.floor(Date.now()/1000)+3600, user:{id:'11111111-1111-4111-8111-111111111111'} })).toString('base64url');
  await context.addCookies([{name:'sb-127-auth-token',value,url:'https://127.0.0.1:3035',httpOnly:true}]);
}
test('creator publishes prices, public discounts and annual saving; stale pages cannot overwrite', async ({ page, context }) => {
  const price = test.info().project.name === 'chromium' ? 2000 : 3000;
  const monthly = (price * 0.8).toLocaleString('en-GB');
  const annual = (price * 12 * 0.8 * 0.85).toLocaleString('en-GB');
  await creator(context);
  await page.goto('/creator/pricing');
  await expect(page.getByRole('heading', {name:'الباقات والأسعار والخصومات'})).toBeVisible();
  const growth = page.locator('section').filter({has:page.getByRole('heading',{name:'النمو Growth',exact:true})});
  await growth.getByLabel('السعر الشهري قبل الخصم').fill(String(price));
  await growth.getByLabel('خصم الباقة العام').fill('20');
  await page.getByLabel('خصم الدفع السنوي').fill('15');
  await expect(growth).toContainText(monthly + ' ج.م');
  await expect(growth).toContainText(annual + ' ج.م');
  const stale = await context.newPage(); await stale.goto('/creator/pricing');
  await expect(stale.getByRole('button',{name:'انشر الأسعار والخصومات'})).toBeVisible();
  await page.getByRole('button',{name:'انشر الأسعار والخصومات'}).click();
  await expect(page.getByRole('status')).toContainText('اتنشرت الأسعار');
  await expect(page.getByRole('heading',{name:/الإصدار/}).first()).toBeVisible();
  await stale.getByRole('button',{name:'انشر الأسعار والخصومات'}).click();
  await expect(stale.locator('.creator-error')).toContainText('اتغيّرت');
  await expect(stale.getByRole('button',{name:'انشر الأسعار والخصومات'})).toBeDisabled();
  await stale.close();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/pricing/${test.info().project.name}.png`,fullPage:true});
  await page.goto('/partners#pricing');
  const publicGrowth = page.locator('.pricing-card').filter({has:page.getByRole('heading',{name:'النمو',exact:true})});
  await expect(publicGrowth.locator('.pricing-price strong')).toHaveText(monthly);
  await expect(publicGrowth).toContainText('خصم الباقة 20٪');
  await expect(page.locator('.pricing-card')).toHaveCount(3);
  await expect(page.locator('.pricing-card').filter({hasText:/زيارة\s*\/\s*شهر/})).toHaveCount(0);
  await page.getByRole('button',{name:'سنوي · وفّر 15٪'}).click();
  await expect(publicGrowth.locator('.pricing-price strong')).toHaveText(annual);
  await page.goto('/auth?signup=1&plan=growth&cycle=annual');
  await expect(page.locator('option[value="growth"]')).toContainText(annual);
  await expect(page.locator('.registration-plan-summary')).not.toContainText('زيارة شهريًا');
});
test('anonymous and noncreator requests cannot edit pricing; origin and validation enforced', async ({ request, context, page }) => {
  expect((await request.get('/api/creator/pricing')).status()).toBe(401);
  await creator(context, 'noncreator');
  await page.goto('/auth');
  expect(await page.evaluate(async()=> (await fetch('/api/creator/pricing')).status)).toBe(403);
  await creator(context);
  const result = await page.evaluate(async()=> {
    const values = (await (await fetch('/api/creator/pricing')).json()).pricing;
    const invalid = await fetch('/api/creator/pricing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,growth_discount:101})});
    return {invalid:invalid.status,pricing:values};
  });
  expect(result.invalid).toBe(400);
  const cookies = (await context.cookies()).map(c => c.name+'='+c.value).join('; ');
  expect((await request.post('/api/creator/pricing',{headers:{Cookie:cookies,Origin:'https://foreign.example'},data:result.pricing})).status()).toBe(403);
});
