import {test, expect} from '@playwright/test';

test('recovery cooldown survives reload and honors server Retry-After', async ({page}) => {
  let sends = 0;
  await page.route('**/api/auth', async route => {
    sends++;
    await route.fulfill({status:429, headers:{'Retry-After':'120'}, json:{error:'Too many requests'}});
  });
  await page.goto('/auth');
  await page.getByRole('button', {name:'English', exact:true}).click();
  await page.getByRole('button', {name:'Forgot password?'}).click();
  await page.getByRole('textbox').fill('cooldown@example.test');
  await page.getByRole('button', {name:'Send recovery link'}).click();
  const retry = page.getByRole('button', {name:/Try again in \d+s/});
  await expect(retry).toBeDisabled();
  await expect(retry).toHaveText(/Try again in 1[12]\ds/);
  await page.reload();
  await page.getByRole('button', {name:'Forgot password?'}).click();
  await expect(page.getByRole('button', {name:/Try again in \d+s/})).toBeDisabled();
  expect(sends).toBe(1);
});

test('customer recovery uses the same email-send cooldown', async ({page}) => {
  let sends = 0;
  await page.route('**/api/customer/loyalty?*', async route => {
    if(route.request().method()==='POST') {
      sends++;
      await route.fulfill({json:{message:'Check your email'}});
    } else await route.fulfill({json:{ticketPath:'/',business:{name:'Test',nameAr:'تجربة',enabled:true},intakeComplete:true,account:null,member:null}});
  });
  await page.goto('/loyalty?access=synthetic');
  await page.getByRole('button', {name:'English',exact:true}).click();
  await page.getByRole('button', {name:'Forgot password?'}).click();
  await page.getByRole('textbox').fill('cooldown@example.test');
  await page.getByRole('button', {name:'Send recovery link'}).click();
  await expect(page.getByRole('button', {name:/Try again in \d+s/})).toBeDisabled();
  await page.getByRole('button', {name:'Create an account',exact:true}).click();
  await expect(page.getByRole('button', {name:/Try again in \d+s/})).toBeDisabled();
  expect(sends).toBe(1);
});
