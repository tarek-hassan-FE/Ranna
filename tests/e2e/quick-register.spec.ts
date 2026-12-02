import {test,expect,noOverflow} from './fixtures';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');
const stations={enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}],stations:[{id:'interior',ar:'الداخلي',en:'Interior'}],routes:{}};

test('one screen per question: mobile, car, section, services, then confirm',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 state.workspace.tickets=[];state.workspace.guests=[];
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake'),next=intake.getByRole('button',{name:t('Next','التالي')});
 await expect(intake.locator('[name=phone]')).toBeFocused();
 await next.click();await expect(intake.getByRole('alert')).toBeVisible();
 await intake.locator('[name=phone]').fill('01011112222');
 await expect(intake.getByText(t('New guest','عميل جديد'))).toBeVisible();
 await next.click();
 await expect(intake.getByRole('heading',{name:t('Which car?','أنهي عربية؟')})).toBeVisible();
 await expect(intake.locator('[name=plate]')).toBeFocused();
 await next.click();await expect(intake.getByRole('alert')).toBeVisible();
 await intake.locator('[name=plate]').fill('QA123');
 // Catalog models are offered and shown in Arabic in the Arabic app.
 await intake.locator('[name=carModel]').fill('corolla');
 await intake.getByRole('option').first().click();
 await expect(intake.locator('[name=carModel]')).toHaveValue(t('Toyota Corolla','تويوتا كورولا'));
 await next.click();
 await intake.getByRole('button',{name:'VIP',exact:true}).click();
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await noOverflow(page);
 await next.click();
 await expect(intake.locator('.qr-summary')).toContainText(t('Toyota Corolla','تويوتا كورولا'));
 await expect(intake.locator('.qr-total')).toContainText('150.25');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({phone:'+201011112222',plate:'QA123',carModel:'Toyota Corolla',sectionId:'vip',services:{ids:[items[0].id]}});
 // The board shows the stored catalog model in the app language.
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 await expect(page.locator('.shift-card').filter({hasText:'QA123'})).toContainText(t('Toyota Corolla','تويوتا كورولا'));
});

test('a returning guest checks in like last time from the first screen',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 state.workspace.tickets=[];
 state.workspace.guests=[{id:'00000000-0000-4000-8000-0000000000b1',number:1,size:1,name:'Mona',status:'completed',createdAt:Date.now()-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''}),sectionId:'vip'}];state.workspace.nextGuest=2;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'}]};
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await expect(intake.locator('.qr-fast')).toContainText(t('Kia Cerato','كيا سيراتو'));
 await expect(intake.locator('.qr-fast')).toContainText('Interior detail');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in like last time','سجّل زي آخر مرة')}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'ABC123',carModel:'Kia Cerato',sectionId:'vip',services:{ids:[items[1].id]}});
});

test('a returning guest goes on to choose this visit\'s services',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 state.workspace.tickets=[];
 state.workspace.guests=[{id:'00000000-0000-4000-8000-0000000000b4',number:1,size:1,name:'Mona',status:'completed',createdAt:Date.now()-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''}),sectionId:'vip'}];state.workspace.nextGuest=2;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'}]};
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.locator('.qr-fast')).toContainText(t('Kia Cerato','كيا سيراتو'));
 // A known number does not hide the way on: the skip button goes, the services button takes its place.
 await expect(intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')})).toHaveCount(0);
 await intake.getByRole('button',{name:t("Choose this visit's services",'اختار خدمات الزيارة دي')}).click();
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 // Last visit's services are offered, not preselected.
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).not.toBeChecked();
 await expect(intake.getByRole('button',{name:/Interior detail/})).toBeVisible();
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.locator('.qr-summary')).toContainText('ABC123');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'ABC123',carModel:'Kia Cerato',sectionId:'vip',services:{ids:[items[0].id]}});
});

test('a returning guest can pick another known car and a one-tap bundle',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items}});
 const both=selectServices(state.workspace.business,{revision:1,ids:items.map(i=>i.id),note:''}),now=Date.now();
 state.workspace.tickets=[];
 state.workspace.guests=[
  {id:'00000000-0000-4000-8000-0000000000b2',number:1,size:1,name:'A',status:'completed',createdAt:now-2*86_400_000,phone:'+201000000001',plate:'P1',services:both},
  {id:'00000000-0000-4000-8000-0000000000b3',number:2,size:1,name:'B',status:'completed',createdAt:now-3*86_400_000,phone:'+201000000002',plate:'P2',services:both},
 ];state.workspace.nextGuest=3;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'},{carModel:'BMW X5',plate:'XYZ9'}]};
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake'),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await intake.getByRole('button',{name:t("Choose this visit's services",'اختار خدمات الزيارة دي')}).click();
 // Back reaches the car screen for a different car.
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 await intake.getByRole('button',{name:/XYZ9/}).click();
 await intake.getByRole('button',{name:'Exterior wash + Interior detail'}).click();
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).toBeChecked();
 await next.click();
 await expect(intake.locator('.qr-summary [name=name], .qr-name input')).toHaveValue('Mona');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'XYZ9',carModel:'BMW X5'});
});

test('the mobile is optional: reception can skip it and still give the guest a tracking QR',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await expect(intake.getByRole('heading',{name:t('Guest mobile (optional)','موبايل العميل (اختياري)')})).toBeVisible();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.getByRole('alert')).toContainText(t('Skip','تخطّي'));
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=plate]').fill('NOPH1');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.locator('.qr-summary')).toContainText(t('No mobile','من غير موبايل'));
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 const created=state.workspace.guests.at(-1)!;
 expect(created.plate).toBe('NOPH1');expect(created.phone).toBeUndefined();
 await noOverflow(page);
});
