import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
// The logo opens the guest hub (center discovery); visit history is one tap away in its tab bar.
test('the Ranna logo opens the guest hub and the active ticket can be reopened from visit history',async({page,t})=>{
 await page.goto(ticket);const number=page.locator('.customer-ticket').getByText('A-001',{exact:true});await expect(number).toBeVisible();
 await page.locator('.customer-page .ranna-brand').click();await expect(page).toHaveURL('/guest');
 await page.getByRole('button',{name:t('Previous visits','الزيارات السابقة')}).click();await expect(page.getByRole('heading',{name:t('My visits','زياراتي')})).toBeVisible();
 await page.locator('.visit-card summary').click();await page.getByRole('link',{name:t('Open live ticket','افتح التذكرة المباشرة')}).click();await expect(page).toHaveURL(ticket);await expect(number).toBeVisible();
 await page.goto('/');const back=page.getByRole('link',{name:t('Back to ticket A-001','ارجع لتذكرة A-001')});await expect(back).toBeVisible();
 await back.click();await expect(page).toHaveURL(ticket);await expect(number).toBeVisible();await noOverflow(page);
});
test('the Home Screen app reopens the remembered ticket without an in-app scanner',async({page,t,context})=>{
 await context.addInitScript(()=>{const media=window.matchMedia.bind(window);window.matchMedia=(q:string)=>q.includes('standalone')?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>false} as MediaQueryList:media(q);});
 await page.goto(ticket);await expect(page.locator('.customer-ticket').getByText('A-001',{exact:true})).toBeVisible();
 await page.goto('/');await expect(page).toHaveURL(ticket);
 await expect(page.getByRole('button',{name:t('Scan QR','امسح الكود')})).toHaveCount(0);
 await expect(page.getByRole('button',{name:t('Connect notifications','توصيل التنبيهات')})).toHaveCount(0);
});
