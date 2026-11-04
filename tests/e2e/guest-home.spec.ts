import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
test('older finished tickets open home expanded with payment and saved-only guest details',async({page,state,t},info)=>{
 const at=Date.now()-3600001;Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:at,createdAt:at-60000});state.workspace.business.payment={enabled:true,instructions:'Ask reception to confirm the amount',url:'https://ipn.eg/example'};
 await page.goto(ticket);await expect(page).toHaveURL(/\/guest\?visit=ticket%3Aticket-one/);
 await expect(page.locator('.visit-card')).toHaveAttribute('open','');await expect(page.getByText('Ask reception to confirm the amount')).toBeVisible();await expect(page.getByText('Staff-only note')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:info.outputPath('guest-home.png'),fullPage:true});await page.reload();await expect(page.getByText('Ask reception to confirm the amount')).toBeVisible();
 await page.goto(ticket);await expect(page).toHaveURL(/\/guest\?visit=/);
 await expect(page.getByRole('heading',{name:t('My visits','زياراتي')})).toBeVisible();
 const headers=await (await page.request.get('/guest')).headers();expect(headers['cache-control']).toContain('no-store');expect(headers['content-security-policy']).toContain('nonce-');
});
test('one-hour timer switches to home',async({page,state})=>{
 await page.clock.install();Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-3599000});
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
 await page.clock.fastForward(1100);await expect(page).toHaveURL(/\/guest\?visit=/);
});
test('ready tickets stay live after an hour',async({page,state})=>{
 await page.clock.install();state.workspace.tickets[0].status='ready';await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.clock.fastForward(3600001);await expect(page).toHaveURL(ticket);
});
test('return from background rechecks completion time',async({page,state})=>{
 await page.clock.install();Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()});
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.clock.setSystemTime(Date.now()+7200000);await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await expect(page).toHaveURL(/\/guest\?visit=/);
});
test('expired links retain saved payment guidance; remove and clear do not resurrect history',async({page,state,t})=>{
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});state.workspace.business.payment={enabled:true,instructions:'Saved payment instructions',url:''};
 await page.goto(ticket);await expect(page).toHaveURL(/\/guest\?visit=/);await expect(page.getByText('Saved payment instructions')).toBeVisible();
 await page.evaluate(()=>{const key='ranna-guest-visits-v1';const data=JSON.parse(localStorage.getItem(key)!);data.visits[0].link.expiresAt=Date.now()-1;localStorage.setItem(key,JSON.stringify(data));});
 await page.reload();await expect(page.getByText('Saved payment instructions')).toBeVisible();await expect(page.getByText(t('The live ticket link has expired. Saved details remain available here.','رابط التذكرة المباشر انتهى. التفاصيل المحفوظة لسه متاحة هنا.'))).toBeVisible();
 await page.getByRole('button',{name:t('Remove from this device','امسح الزيارة من الجهاز')}).click();await page.reload();await expect(page.getByRole('heading',{name:t('No saved visits yet','مفيش زيارات محفوظة لسه')})).toBeVisible();
});
test('active ticket links and My visits navigation remain available',async({page,t})=>{
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.getByRole('link',{name:t('My visits','زياراتي')}).click();await expect(page).toHaveURL('/guest?tab=visits');
 await page.locator('.visit-card summary').focus();await page.keyboard.press('Enter');await expect(page.locator('.visit-card')).toHaveAttribute('open','');await page.getByRole('link',{name:t('Open live ticket','افتح التذكرة المباشرة')}).click();await expect(page).toHaveURL(ticket);await noOverflow(page);
});

test('finished Home Screen launch opens guest home without a redirect loop',async({page,state,context,t})=>{
 await context.addInitScript(()=>{const media=window.matchMedia.bind(window);window.matchMedia=(q:string)=>q.includes('standalone')?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>false} as MediaQueryList:media(q);});
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});await page.goto(ticket);await expect(page).toHaveURL(/\/guest\?visit=/);await page.goto('/');await expect(page).toHaveURL('/guest');await page.getByRole('button',{name:t('Previous visits','الزيارات السابقة'),exact:true}).click();await expect(page.locator('.visit-card')).toHaveCount(1);
});
test('unavailable local storage keeps the live ticket usable',async({page,state,context,t})=>{
 await context.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new Error('Storage disabled');};});
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await expect(page).toHaveURL(ticket);
});
test('offline refresh keeps saved guidance and clearing history leaves an empty home',async({page,state,t})=>{
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});state.workspace.business.payment={enabled:true,instructions:'Offline guidance',url:''};
 await page.goto(ticket);await expect(page).toHaveURL(/\/guest\?visit=/);await expect(page.getByText('Offline guidance')).toBeVisible();state.failNext='/api/ticket';await page.reload();await expect(page.getByText('Offline guidance')).toBeVisible();await expect(page.locator('.visit-saved').first()).toContainText(t('Saved on this device','محفوظة على الجهاز ده'));
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:t('Clear visit history','امسح سجل الزيارات')}).click();await page.reload();await expect(page.locator('.visit-card')).toHaveCount(0);
});
