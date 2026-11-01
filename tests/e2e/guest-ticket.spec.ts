import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
test('the Ranna logo keeps the guest on their ticket and the landing page links back to it',async({page,t})=>{
 await page.goto(ticket);const number=page.locator('.customer-ticket').getByText('A-001',{exact:true});await expect(number).toBeVisible();
 await page.locator('.customer-page .ranna-brand').click();await expect(page).toHaveURL(ticket);await expect(number).toBeVisible();
 await page.goto('/');const back=page.getByRole('link',{name:t('Back to ticket A-001','ارجع لتذكرة A-001')});await expect(back).toBeVisible();
 await back.click();await expect(page).toHaveURL(ticket);await expect(number).toBeVisible();await noOverflow(page);
});
test('the Home Screen app reopens the remembered ticket and can open a scanned or pasted visit',async({page,t,context})=>{
 await context.addInitScript(()=>{const media=window.matchMedia.bind(window);window.matchMedia=(q:string)=>q.includes('standalone')?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>false} as MediaQueryList:media(q);});
 await page.goto(ticket);await expect(page.locator('.customer-ticket').getByText('A-001',{exact:true})).toBeVisible();
 await page.goto('/');await expect(page).toHaveURL(ticket);
 await context.grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>location.origin+'/join?access=synthetic-join'}}));
 await page.getByRole('button',{name:t('Scan QR','امسح الكود')}).click();const dialog=page.getByRole('dialog',{name:t('Scan a Ranna QR code','امسح كود رنّة')});await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:t('Paste ticket link','الصق رابط التذكرة')}).click();await expect(page).toHaveURL(/\/join\?access=synthetic-join$/);
});
