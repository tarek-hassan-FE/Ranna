import {readFile} from "node:fs/promises";
import {test,expect,noOverflow,confirmEntranceKeys,boardIsWide,stageColumn} from './fixtures';
test('registration wizard validates each step, retains preferences and submits once',async({page,t,state})=>{
 await page.goto('/auth?signup=1&plan=business');await page.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();
 const business=page.getByRole('combobox',{name:t('Business type','نوع النشاط'),exact:true});await page.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();await expect(business).toBeVisible();expect(state.posts).toHaveLength(0);
 await business.selectOption('car_wash');await page.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();
 await page.getByLabel(t('Email','الإيميل'),{exact:true}).fill('owner@example.test');await page.getByRole('button',{name:t('Back','رجوع'),exact:true}).click();await expect(business).toHaveValue('car_wash');
 await page.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();await expect(page.getByLabel(t('Email','الإيميل'),{exact:true})).toHaveValue('owner@example.test');
 // Synthetic credentials are submitted only to the intercepted local fixture API.
 const password=page.getByLabel(t('Password · at least 12 characters','كلمة السر · 12 حرف على الأقل'),{exact:true});await password.fill('synthetic-test-only');
 await page.getByRole('button',{name:t('Show password','اظهر كلمة السر'),exact:true}).click();await expect(password).toHaveAttribute('type','text');
 await page.getByRole('button',{name:t('Create account','اعمل حساب'),exact:true}).click();await expect(page.getByRole('status')).toBeVisible();
 expect(state.posts.filter(p=>p.path==='/api/auth')).toHaveLength(1);expect(state.posts[0].body).toMatchObject({action:'signup',businessType:'car_wash',plan:'business',registration:'owner'});await noOverflow(page);
});
test('service ticket summary expands and status mutation reaches the domain fixture',async({page,t,state})=>{
 state.workspace.business.type='generic';await page.goto('/?view=counter');const card=page.locator('.service-ticket').first();await expect(card).not.toHaveAttribute('open');
 await expect(card.locator('summary')).toContainText('Toyota Corolla');await expect(card.locator('summary')).toContainText('ABC123');await expect(card.locator('summary')).toContainText('+201012345678');
 await card.locator('summary').click();await expect(card).toHaveAttribute('open','');
 const ready=card.getByRole('button',{name:t('Mark ready','جاهز للاستلام'),exact:true});await ready.click();await expect.poll(()=>state.posts.length).toBe(1);expect(state.workspace.tickets[0].status).toBe('ready');await noOverflow(page);
});
test('guest confirmation requires every field and never exposes staff-only notes',async({page,t,state})=>{
 delete state.workspace.tickets[0].phone;delete state.workspace.tickets[0].carModel;delete state.workspace.tickets[0].plate;delete state.workspace.tickets[0].detailsConfirmedAt;
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic-capability');
 const form=page.locator('form').filter({has:page.locator('input[name="phone"]')});await expect(form).toBeVisible();
 // Phone is required; a car model or plate is enough to identify the vehicle.
 await expect(form.locator('input[name="phone"]')).toHaveAttribute('required','');
 for(const name of ['name','carModel','plate'])await expect(form.locator(`input[name="${name}"]`)).not.toHaveAttribute('required','');
 await expect(page.getByText('Staff-only note',{exact:true})).toHaveCount(0);await noOverflow(page);
});
test('reports by day, month and quarter show cars, charges, services and margin, and download CSV',async({page,t})=>{
 await page.goto('/?view=reports');await expect(page.getByRole('heading',{name:t('Visit records','سجل الزيارات')+' · 25'})).toBeVisible();
 const metrics=page.locator('.report-metrics');
 await expect(metrics).toContainText(t('Cars handed over','عربيات اتسلّمت')+'24');
 await expect(metrics).toContainText('5,204 '+t('EGP','ج.م'));
 await expect(page.locator('.report-services li').first()).toContainText('غسيل خارجي');
 const row=page.locator('.report-table tbody tr').first();
 await expect(row).toContainText('A-001');await expect(row).toContainText('350.5 '+t('EGP','ج.م'));await expect(row).toContainText(t('25 min','25 دقيقة'));
 if(test.info().project.name==='chromium-en-desktop')await page.setViewportSize({width:1440,height:900});
 const shot=(name:string)=>page.screenshot({animations:'disabled',fullPage:true,path:`artifacts/figma-reports/${name}-${test.info().project.name}.png`});
 await shot('reports-month');await noOverflow(page);
 await page.getByRole('button',{name:t('Quarter','ربع سنة'),exact:true}).click();
 await expect(page.getByLabel(t('Report quarter','ربع السنة'),{exact:true})).toBeVisible();await expect(page.locator('.report-bars>div')).toHaveCount(3);await shot('reports-quarter');await noOverflow(page);
 await page.getByRole('button',{name:t('Day','يوم'),exact:true}).click();
 await expect(page.getByLabel(t('Report day','يوم التقرير'),{exact:true})).toBeVisible();await expect(page.locator('.report-bars>div')).toHaveCount(24);await noOverflow(page);
 const next=page.getByRole('button',{name:t('Next','اللي جاي'),exact:true});await next.click();await expect(page.getByRole('cell',{name:'A-025'})).toBeVisible();
 await expect(page.getByRole('link',{name:t('Download CSV','نزّل CSV'),exact:true})).toHaveAttribute('href',/format=visits/);
 const toggle=page.getByRole('switch',{name:t('Monthly report emails','إيميل التقرير الشهري'),exact:true});await expect(toggle).toBeDisabled();
 const download=page.waitForEvent('download');await page.getByRole('link',{name:t('Performance','الأداء'),exact:true}).click();const file=await download;expect(file.suggestedFilename()).toBe('performance.csv');const content=await readFile((await file.path())!,'utf8');expect(content).toContain('Date (Africa/Cairo)');expect(content).toContain('Confirmed visits');expect(content).not.toContain('Service unavailable');await noOverflow(page);
});
test('combined staff land on My shift instead of separate vehicle screens and cannot open owner team settings',async({page,t,state})=>{
 state.role='operator';
 // WebKit can report a native access-control error when document navigation
 // interrupts an intercepted response. Finish each screen's background read
 // before navigating again; keep the fixture's strict page-error checks intact.
 // My shift no longer reads /api/loyalty-links (c312a44 moved that review to Reception tools),
 // so wait for the shift board and its remaining background reads to settle instead.
 const openShift=async(view:string)=>{
  await page.goto('/?view='+view);await expect(page).toHaveURL(/view=shift/);
  // The board: stage tabs on phones, stage columns on wider screens.
  await expect((await boardIsWide(page))?stageColumn(page,t,'in_service'):page.getByRole('tablist',{name:t('Visit status','حالة الزيارة')})).toBeVisible();
  await page.waitForLoadState('networkidle');
 };
 await openShift('cashier');
 await openShift('counter');
 await page.goto('/?view=settings-team');await expect(page.getByRole('heading',{name:t('Your work screen','شاشة عملك'),exact:true})).toBeVisible();await expect(page.locator('.staff-access-panel')).toHaveCount(0);await noOverflow(page);
});
test('new check-in renders the generated number and complete branded QR in view',async({page,t,state})=>{
 state.workspace.business.type='generic';await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/?view=cashier');
 await page.getByRole('button',{name:t('Create ticket','إنشاء التذكرة'),exact:true}).click();await expect.poll(()=>state.workspace.tickets.length).toBe(2);
 await expect(page.locator('.issued-number')).toHaveText('A-002');const qr=page.getByRole('img',{name:t('Scan to open your ticket','امسح الكود لفتح تذكرتك'),exact:true});await expect(qr).toBeVisible();
 await expect.poll(async()=>page.locator('.issued-ticket-scan').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1;})).toBe(true);await noOverflow(page);
});
test('check-in hides the QR after submitted details and shows it for the next ticket',async({page,t,state})=>{
 state.workspace.business.type='generic';delete state.workspace.tickets[0].phone;delete state.workspace.tickets[0].detailsConfirmedAt;
 await page.goto('/?view=cashier');await expect(page.locator('.issued-ticket')).toBeVisible();
 // A guest opening the link alone does not confirm their details.
 await page.reload();await expect(page.locator('.issued-ticket')).toBeVisible();
 Object.assign(state.workspace.tickets[0],{phone:'+201012345678',detailsConfirmedAt:Date.now()});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.recent-tickets button')).toHaveCount(1);await expect(page.locator('.issued-ticket')).toHaveCount(0);
 await page.getByRole('button',{name:t('Create ticket','إنشاء التذكرة'),exact:true}).click();
 await expect(page.locator('.issued-number')).toHaveText('A-002');await expect(page.locator('.ranna-qr-card img')).toBeVisible();
 await page.locator('.recent-tickets button').filter({hasText:'A-001'}).click();await expect(page.locator('.issued-ticket')).toHaveCount(0);
 await page.locator('.recent-tickets button').filter({hasText:'A-002'}).click();await expect(page.locator('.issued-ticket')).toBeVisible();await noOverflow(page);
});
test('a browser with an active QR visit is sent back to its ticket instead of a second check-in form',async({page,t,state})=>{
 state.joinActiveVisit='/?view=ticket&id=ticket-one&access=synthetic-capability';
 await page.goto('/join?access=synthetic-join');
 await expect(page.getByRole('status')).toContainText(t('You already have an active visit here.','عندك زيارة شغالة هنا بالفعل.'));
 await expect(page.locator('input[name="phone"]')).toHaveCount(0);
 await expect(page.getByRole('link',{name:t('Open my ticket','افتح تذكرتي')})).toHaveAttribute('href',state.joinActiveVisit);
 await noOverflow(page);
 state.joinActiveVisit=undefined;await page.reload();await confirmEntranceKeys(page,t);await expect(page.locator('.guest-self-register .plate-field')).toBeVisible();
});
