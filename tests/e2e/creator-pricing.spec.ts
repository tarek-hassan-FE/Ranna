import { test, expect, type BrowserContext } from '@playwright/test';
// Run with playwright.pricing.config.ts; no deployed auth session is used.
async function creator(context: BrowserContext, role = 'creator') {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', exp: Math.floor(Date.now()/1000)+3600, role })).toString('base64url') + '.' + role;
  const value = 'base64-' + Buffer.from(JSON.stringify({ access_token: jwt, refresh_token:'synthetic', expires_at:Math.floor(Date.now()/1000)+3600, user:{id:'11111111-1111-4111-8111-111111111111'} })).toString('base64url');
  await context.addCookies([{name:'sb-127-auth-token',value,url:'http://127.0.0.1:3033',httpOnly:true}]);
}
test('creator publishes prices, public discounts and annual saving; stale pages cannot overwrite', async ({ page, context }) => {
  await creator(context);
  await page.goto('/creator/pricing');
  await expect(page.getByRole('heading', {name:'الباقات والأسعار والخصومات'})).toBeVisible();
  const growth = page.locator('section').filter({has:page.getByRole('heading',{name:'النمو Growth',exact:true})});
  await growth.getByLabel('السعر الشهري قبل الخصم').fill('2000');
  await growth.getByLabel('خصم الباقة العام').fill('20');
  await page.getByLabel('خصم الدفع السنوي').fill('15');
  await expect(growth).toContainText('1,600 ج.م');
  await expect(growth).toContainText('16,320 ج.م');
  const stale = await context.newPage(); await stale.goto('/creator/pricing');
  await expect(stale.getByRole('button',{name:'انشر الأسعار والخصومات'})).toBeVisible();
  await page.getByRole('button',{name:'انشر الأسعار والخصومات'}).click();
  await expect(page.getByRole('status')).toContainText('اتنشرت الأسعار');
  await expect(page.getByRole('heading',{name:/الإصدار/})).toBeVisible();
  await stale.getByRole('button',{name:'انشر الأسعار والخصومات'}).click();
  await expect(stale.getByRole('alert')).toContainText('اتغيّرت');
  await expect(stale.getByRole('button',{name:'انشر الأسعار والخصومات'})).toBeDisabled();
  await stale.close();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/pricing/${test.info().project.name}.png`,fullPage:true});
  await page.goto('/#pricing');
  const publicGrowth = page.locator('.pricing-card').filter({has:page.getByRole('heading',{name:'النمو',exact:true})});
  await expect(publicGrowth.locator('.pricing-price strong')).toHaveText('1,600');
  await expect(publicGrowth).toContainText('خصم الباقة 20٪');
  await page.getByRole('button',{name:'سنوي · وفّر 15٪'}).click();
  await expect(publicGrowth.locator('.pricing-price strong')).toHaveText('16,320');
  await page.goto('/auth?signup=1&plan=growth&cycle=annual');
  await expect(page.getByRole('option',{name:/النمو.*16,320/})).toBeAttached();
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
