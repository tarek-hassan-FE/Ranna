import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
const standalone=()=>{const media=window.matchMedia.bind(window);window.matchMedia=(q:string)=>q.includes('standalone')?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>false} as MediaQueryList:media(q);};

test('finished ticket stays open through time, foreground and pageshow; next app launch opens home and latest card reopens ticket',async({page,state,context,t},info)=>{
 await context.addInitScript(standalone);await page.clock.install();
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now(),createdAt:Date.now()-60000});
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
 await page.clock.fastForward(7200000);await page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});await expect(page).toHaveURL(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
 // Let the center list settle first: WebKit reports a fetch cancelled by navigation as a page error.
 const centers=page.waitForResponse(r=>r.url().includes('/api/centers?'));
 await page.goto('/');await expect(page).toHaveURL('/guest');await centers;const card=page.locator('.latest-visit-card');await expect(card).toContainText(t('Latest visit','آخر زيارة'));await expect(card).toContainText(t('Collected','اتسلّم'));await expect(card).toHaveAttribute('href',ticket);await noOverflow(page);await page.screenshot({path:info.outputPath('latest-visit-card.png'),fullPage:true});
 await card.click();await expect(page).toHaveURL(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.reload();await expect(page).toHaveURL(ticket);
});

test('a visit finished during the current session stays on its ticket until the next launch',async({page,state,context})=>{
 await context.addInitScript(standalone);await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()});await page.evaluate(()=>{for(const stream of (window as any).__eventStreams)if(!stream.closed)stream.dispatchEvent(new Event('changed'));});
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('ranna-guest-visits-v1')||'{}').visits?.[0]?.status)).toBe('collected');await expect(page).toHaveURL(ticket);
 await page.goto('/');await expect(page).toHaveURL('/guest');await expect(page.locator('.latest-visit-card')).toBeVisible();
});

test('launch refreshes stale active memory before choosing home',async({page,state,context})=>{
 await context.addInitScript(standalone);await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()});await page.goto('/');await expect(page).toHaveURL('/guest');await expect(page.locator('.latest-visit-card')).toBeVisible();
});

test('paired launch discovers a finished ticket even without local history',async({page,state,context})=>{
 await context.addInitScript(standalone);Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()});
 await page.route('**/api/alerts/pair',route=>route.fulfill({json:{paired:true,enabled:true,ticketUrl:ticket}}));await page.goto('/');await expect(page).toHaveURL('/guest');await expect(page.locator('.latest-visit-card')).toHaveAttribute('href',ticket);
});

test('active and ready visits resume on app launch',async({page,state,context})=>{
 await context.addInitScript(standalone);state.workspace.tickets[0].status='ready';await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.goto('/');await expect(page).toHaveURL(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
});

test('finished ticket links and saved payment guidance remain available in visit history',async({page,state,t})=>{
 const at=Date.now()-7200000;Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:at,createdAt:at-60000});state.workspace.business.payment={enabled:true,instructions:'Saved payment instructions',url:''};
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.goto('/guest?visit=ticket%3Aticket-one');await expect(page.locator('.visit-card')).toHaveAttribute('open','');await expect(page.getByText('Saved payment instructions')).toBeVisible();await expect(page.getByText('Staff-only note')).toHaveCount(0);
 await page.getByRole('link',{name:t('Open live ticket','افتح التذكرة المباشرة')}).click();await expect(page).toHaveURL(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();
});

test('expired latest visit opens saved details and clearing removes the compact card',async({page,state,t})=>{
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});state.workspace.business.payment={enabled:true,instructions:'Saved payment instructions',url:''};
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.evaluate(()=>{const key='ranna-guest-visits-v1';const data=JSON.parse(localStorage.getItem(key)!);data.visits[0].link.expiresAt=Date.now()-1;localStorage.setItem(key,JSON.stringify(data));});
 await page.goto('/guest');const card=page.locator('.latest-visit-card');await expect(card).toContainText(t('Saved details','التفاصيل المحفوظة'));await card.click();await expect(page.getByText('Saved payment instructions')).toBeVisible();await expect(page.getByText(t('The live ticket link has expired. Saved details remain available here.','رابط التذكرة المباشر انتهى. التفاصيل المحفوظة لسه متاحة هنا.'))).toBeVisible();
 await page.getByRole('button',{name:t('Remove from this device','امسح الزيارة من الجهاز')}).click();await page.goto('/guest');await expect(page.locator('.latest-visit-card')).toHaveCount(0);
});

test('latest visit follows arrival time even when an older visit is active',async({page,context,t})=>{
 await context.addInitScript(()=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{kind:'ticket',id:'old',number:'A-001',status:'preparing',visitAt:Date.now()-60000,updatedAt:Date.now()+1,business:{name:'Older active center',branch:'',pickup:''}},{kind:'guest',id:'latest',number:'W-002',status:'completed',visitAt:Date.now()-30000,updatedAt:Date.now(),completedAt:Date.now(),business:{name:'Latest center',branch:'',pickup:''}}]}));});
 await page.goto('/guest');await expect(page.locator('.latest-visit-card')).toContainText('Latest center');await expect(page.locator('.latest-visit-card')).not.toContainText('Older active center');await noOverflow(page);
});

test('active ticket links and My visits navigation remain available',async({page,t})=>{
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.getByRole('link',{name:t('My visits','زياراتي')}).click();await expect(page).toHaveURL('/guest?tab=visits');
 await page.locator('.visit-card summary').focus();await page.keyboard.press('Enter');await expect(page.locator('.visit-card')).toHaveAttribute('open','');await page.getByRole('link',{name:t('Open live ticket','افتح التذكرة المباشرة')}).click();await expect(page).toHaveURL(ticket);await noOverflow(page);
});

test('unavailable local storage keeps the finished ticket usable',async({page,state,context})=>{
 await context.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new Error('Storage disabled');};});Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await expect(page).toHaveURL(ticket);
});

test('offline refresh keeps saved guidance and clearing history leaves an empty home',async({page,state,t})=>{
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-7200000,createdAt:Date.now()-7201000});state.workspace.business.payment={enabled:true,instructions:'Offline guidance',url:''};
 await page.goto(ticket);await expect(page.locator('.customer-ticket')).toBeVisible();await page.goto('/guest?visit=ticket%3Aticket-one');await expect(page.getByText('Offline guidance')).toBeVisible();state.failNext='/api/ticket';await page.reload();await expect(page.getByText('Offline guidance')).toBeVisible();await expect(page.locator('.visit-saved').first()).toContainText(t('Saved on this device','محفوظة على الجهاز ده'));
 await page.getByRole('button',{name:t('Clear visit history','امسح سجل الزيارات')}).click();await page.getByRole('alertdialog').getByRole('button',{name:t('Clear visits','امسح الزيارات')}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);await page.reload();await expect(page.locator('.visit-card')).toHaveCount(0);
});

test('installed app offers sign-in from the guest home when signed out',async({page,context,t})=>{
 await context.addInitScript(standalone);await page.goto('/');await expect(page).toHaveURL('/guest');
 const signIn=page.locator('.guest-session-action');await expect(signIn).toHaveText(t('Sign in','تسجيل الدخول'));await expect(signIn).toHaveAttribute('href','/auth');
 await noOverflow(page);
});

test('installed app opens a center team member straight into the workspace',async({page,state,context})=>{
 await context.addInitScript(standalone);state.session={signedIn:true,destination:'/?view=overview'};
 await page.goto('/');await expect(page).toHaveURL(/\/\?view=overview/);
});

test('installed app keeps a signed-in guest on the guest home with sign-out',async({page,state,context,t})=>{
 await context.addInitScript(standalone);state.session={signedIn:true,destination:'/guest'};
 await page.goto('/');await expect(page).toHaveURL('/guest');await expect(page.locator('.guest-session-action')).toHaveText(t('Sign out','تسجيل الخروج'));
});
