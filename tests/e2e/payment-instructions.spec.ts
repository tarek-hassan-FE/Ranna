import {test,expect,noOverflow, finishSetupAtCounter, setupPaymentInstructions } from './fixtures';
const link='https://ipn.eg/S/shine/instapay/abc123';
test('owner saves payment instructions and guests see them only once the ticket is finished',async({page,t,state},info)=>{
 await page.goto('/?view=settings-payments');
 const instructions=page.locator('textarea[name="paymentInstructions"]');
 const save=page.getByRole('button',{name:t('Save payment instructions','احفظ تعليمات الدفع'),exact:true});
 await page.getByLabel(t('Show payment instructions on finished tickets','اعرض تعليمات الدفع على التذاكر اللي خلصت')).check();
 await save.click();await expect(page.locator('.form-error')).toBeVisible();
 await page.locator('input[name="paymentUrl"]').fill('http://ipn.eg/S/shine');await save.click();
 await expect(page.locator('.form-error')).toContainText('HTTPS');
 await page.locator('input[name="paymentUrl"]').fill(link);await instructions.fill('InstaPay to shine@instapay\nor cash at reception');
 await expect(page.locator('.customer-payment')).toBeVisible();
 await save.click();await expect(page.locator('.form-error')).toHaveCount(0);
 await expect.poll(()=>state.workspace.business.payment).toEqual({enabled:true,instructions:'InstaPay to shine@instapay\nor cash at reception',url:link});
 await noOverflow(page);await page.screenshot({path:info.outputPath('payment-settings.png'),fullPage:true});
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic-capability');
 await expect(page.locator('.customer-ticket')).toBeVisible();await expect(page.locator('.customer-payment')).toHaveCount(0);
 state.workspace.tickets[0].status='ready';state.workspace.tickets[0].readyAt=Date.now();
 await page.reload();const card=page.locator('.customer-payment');await expect(card).toBeVisible();
 await expect(card).toContainText('shine@instapay');
 const pay=card.getByRole('link',{name:t('Pay with InstaPay','ادفع بإنستاباي')});
 await expect(pay).toHaveAttribute('href',link);await expect(pay).toHaveAttribute('rel','noopener noreferrer');
 await noOverflow(page);await page.screenshot({path:info.outputPath('payment-guest.png'),fullPage:true});
 state.workspace.business.payment={...state.workspace.business.payment!,enabled:false};
 await page.reload();await expect(page.locator('.customer-ticket')).toBeVisible();await expect(page.locator('.customer-payment')).toHaveCount(0);
});

test('finishing legacy setup retains saved payment instructions',async({page,state,t})=>{
 state.workspace.business.configured=false;
 state.workspace.business.onboarding={step:8,waitlist:true,completed:false,payment:{enabled:true,instructions:'',url:link}};
 await page.goto('/?view=overview');
 await page.locator('.onboarding-next').click();
 await finishSetupAtCounter(page,t);
 await expect(page.locator('.app-shell')).toBeVisible();
 // Payment instructions became required in f579fd9 (PR #106), so setup fills them; the saved link is kept.
 expect(state.workspace.business.payment).toEqual({enabled:true,instructions:setupPaymentInstructions,url:link});
});
