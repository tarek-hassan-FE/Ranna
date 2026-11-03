import {test,expect,noOverflow} from './fixtures';

test('join errors guide focus and scroll through phone, vehicle and key choice',async({page,t,state},info)=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/join?access=synthetic');
 const form=page.locator('.guest-intake-form'),phone=form.locator('[name=phone]'),car=form.locator('[name=carModel]'),plate=form.locator('[name=plate]');
 await form.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect(phone).toBeFocused();await expect(phone).toHaveAttribute('aria-invalid','true');
 await expect.poll(async()=>phone.evaluate(el=>getComputedStyle(el).borderTopColor)).toBe('rgb(185, 28, 28)');
 await expect(form.locator('.guest-field-error')).toHaveCount(3);expect(state.posts).toHaveLength(0);
 await page.screenshot({path:`artifacts/guest-screen/${info.project.name}-errors.png`,fullPage:true});
 await expect.poll(async()=>phone.evaluate(el=>{const b=el.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight;})).toBe(true);
 await phone.fill('+201012345');await expect(phone).toHaveAttribute('aria-invalid','true');
 await phone.fill('٠١٠ ١٢٣٤ ٥٦٧٨');await expect(phone).not.toHaveAttribute('aria-invalid','true');
 await form.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();await expect(car).toBeFocused();
 await plate.fill('أ ب ١٢٣');await expect(car).not.toHaveAttribute('aria-invalid','true');
 await form.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect(form.locator('[name=keys][value=yes]')).toBeFocused();
 await form.getByText(t('Still with me','لسه معايا'),{exact:true}).click();
 await expect(form.locator('[name=keys][value=no]')).toBeChecked();await expect(form.locator('.guest-field-error')).toHaveCount(0);
 await page.route('**/api/join?*',async route=>{if(route.request().method()==='POST'){const data=route.request().postDataJSON();expect(data.details.phone).toBe('+201012345678');expect(data.details.name).toBe('');expect(data.details.carModel).toBe('');expect(data.keysHandedOver).toBe(false);return route.fulfill({status:409,json:{error:'Synthetic duplicate visit'}});}return route.fallback();});
 await form.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();await expect(page.locator('.join-error')).toHaveText('Synthetic duplicate visit');await expect(plate).toHaveValue('أ ب ١٢٣');
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-screen/${info.project.name}-join.png`,fullPage:true});
});

test('handover-only entry requires explicit choice and supports keyboard selection',async({page,state,t})=>{
 state.workspace.business.returnEnabled=false;await page.goto('/join?access=synthetic');
 await page.locator('[name=phone]').fill('01112345678');await page.locator('[name=carModel]').fill('Corolla');
 await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 const choice=page.getByRole('radio');await expect(choice).toHaveCount(1);await expect(choice).toBeFocused();await expect(choice).not.toBeChecked();await choice.press('Space');await expect(choice).toBeChecked();await expect(page.locator('.guest-field-error')).toHaveCount(0);await noOverflow(page);
});

test('pickup intake uses the same field errors and first-invalid navigation',async({page,state,t})=>{
 Object.assign(state.workspace.tickets[0],{phone:undefined,carModel:undefined,plate:undefined,detailsConfirmedAt:undefined});
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 const form=page.locator('.pickup-intake form');await expect(form).toBeVisible();
 await form.getByRole('button',{name:t('Save and follow my vehicle','احفظ وتابع عربيتك')}).click();await expect(form.locator('[name=phone]')).toBeFocused();expect(state.posts).toHaveLength(0);
 await form.locator('[name=phone]').fill('01512345678');await form.getByRole('button',{name:t('Save and follow my vehicle','احفظ وتابع عربيتك')}).click();await expect(form.locator('[name=carModel]')).toBeFocused();
 await noOverflow(page);
});

test('tracking keeps status and alerts visible while optional loyalty is expandable',async({page,state,t},info)=>{
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 await expect(page.locator('.guest-status-hero')).toBeVisible();
 const loyalty=page.locator('details.guest-loyalty-invite');await expect(loyalty).toHaveCount(1);await expect(loyalty).not.toHaveAttribute('open','');
 await loyalty.locator('summary').click();await expect(loyalty.getByRole('link',{name:t('My loyalty membership','عضويتي في برنامج الولاء')})).toBeVisible();
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-screen/${info.project.name}-tracking.png`,fullPage:true});
});
