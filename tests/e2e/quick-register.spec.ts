import {test,expect,noOverflow} from './fixtures';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');
const stations={enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}],stations:[{id:'interior',ar:'الداخلي',en:'Interior'}],routes:{}};

const shot=(name:string)=>`artifacts/returning-guest/${name}-${test.info().project.name}.png`;
const mona=(state:any,id:string)=>{
 state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,size:1,name:'Mona',status:'completed',createdAt:Date.now()-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''}),sectionId:'vip'}];state.workspace.nextGuest=2;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'}]};
};

test('one screen per question: mobile, car and name, section, then services where the car is registered',async({page,t,state})=>{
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
 // A new number never opens the returning-guest confirmation.
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(intake.getByRole('heading',{name:t('Which car?','أنهي عربية؟')})).toBeVisible();
 await expect(intake.locator('[name=plate]')).toBeFocused();
 await next.click();await expect(intake.getByRole('alert')).toBeVisible();
 await intake.locator('[name=plate]').fill('QA123');
 // Catalog models are offered and shown in Arabic in the Arabic app.
 await intake.locator('[name=carModel]').fill('corolla');
 await intake.getByRole('option').first().click();
 await expect(intake.locator('[name=carModel]')).toHaveValue(t('Toyota Corolla','تويوتا كورولا'));
 await intake.getByLabel(t('Name (optional)','الاسم (اختياري)')).fill('Sara');
 await next.click();
 await intake.getByRole('button',{name:'VIP',exact:true}).click();
 // Services is the last screen: a summary, the menu and the register button.
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await expect(intake.getByRole('button',{name:t('Next','التالي')})).toHaveCount(0);
 await expect(intake.locator('.qr-summary')).toContainText(t('Toyota Corolla','تويوتا كورولا'));
 await expect(intake.locator('.qr-summary')).toContainText('VIP');
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await expect(intake.locator('.service-total')).toContainText('150.25');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Sara',phone:'+201011112222',plate:'QA123',carModel:'Toyota Corolla',sectionId:'vip',services:{ids:[items[0].id]}});
 // The board shows the stored catalog model in the app language.
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 await expect(page.locator('.shift-card').filter({hasText:'QA123'})).toContainText(t('Toyota Corolla','تويوتا كورولا'));
});

test('a returning guest is confirmed in a modal and goes straight to an empty services screen',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 mona(state,'00000000-0000-4000-8000-0000000000b1');
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake'),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 // No fast-lane buttons on the first screen any more, and Skip goes once the number is complete.
 await expect(intake.getByRole('button',{name:t('Check in like last time','سجّل زي آخر مرة')})).toHaveCount(0);
 await expect(intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')})).toHaveCount(0);
 await next.click();
 const dialog=page.getByRole('dialog',{name:t('Is this the guest?','هو ده العميل؟')});
 await expect(dialog).toBeVisible();
 await expect(dialog).toContainText('Mona');
 await expect(dialog).toContainText(t('3 visits','3 زيارات'));
 await expect(dialog).toContainText(t('Kia Cerato','كيا سيراتو'));
 await expect(dialog).toContainText('ABC123');
 await expect(dialog).toContainText('VIP');
 const yes=dialog.getByRole('button',{name:t("Yes, that's them",'أيوه، هو ده')});
 await expect(yes).toBeFocused();
 // Focus stays inside the modal.
 await page.keyboard.press('Tab');await page.keyboard.press('Tab');
 await expect(yes).toBeFocused();
 await noOverflow(page);
 await page.screenshot({path:shot('confirm-modal'),fullPage:false,animations:'disabled'});
 await yes.click();
 await expect(dialog).toHaveCount(0);
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 // Services are chosen fresh every visit: nothing from last time is checked.
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).not.toBeChecked();
 await expect(intake.getByRole('checkbox',{name:/Exterior wash/})).not.toBeChecked();
 await expect(intake.getByRole('button',{name:new RegExp(t('Same as last time','زي آخر مرة'))})).toHaveCount(0);
 await expect(intake.locator('.qr-summary')).toContainText('ABC123');
 await expect(intake.locator('.qr-summary')).toContainText('Mona');
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await noOverflow(page);
 await page.screenshot({path:shot('services-step'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'ABC123',carModel:'Kia Cerato',sectionId:'vip',services:{ids:[items[0].id]}});
});

test('declining the confirmation (or Escape) collects the details as for a new guest',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 mona(state,'00000000-0000-4000-8000-0000000000b4');
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake'),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await next.click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);
 await expect(intake.getByRole('heading',{name:t('Which car?','أنهي عربية؟')})).toBeVisible();
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 await next.click();
 await dialog.getByRole('button',{name:t('No, enter details','لأ، دخّل البيانات')}).click();
 await expect(intake.getByRole('heading',{name:t('Which car?','أنهي عربية؟')})).toBeVisible();
 // Their known car is offered but not chosen; a different car is entered here.
 await expect(intake.getByRole('button',{name:/ABC123/})).toHaveAttribute('aria-pressed','false');
 await intake.getByRole('button',{name:t('Another car','عربية تانية')}).click();
 await intake.locator('[name=plate]').fill('NEW77');
 await intake.getByLabel(t('Name (optional)','الاسم (اختياري)')).fill('Omar');
 await next.click();
 await intake.getByRole('button',{name:t('Normal','عادي'),exact:true}).click();
 await expect(intake.locator('.qr-summary')).toContainText('NEW77');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Omar',plate:'NEW77',sectionId:'normal'});
 expect(created(state)[0].services).toBeUndefined();
});

test('after confirming, Back reaches the car screen for another known car and a one-tap bundle',async({page,t,state})=>{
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
 const intake=page.locator('#shift-intake');
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 // The most recent car is the one shown in the modal.
 await expect(page.getByRole('dialog')).toContainText('ABC123');
 await page.getByRole('dialog').getByRole('button',{name:t("Yes, that's them",'أيوه، هو ده')}).click();
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 await expect(intake.getByLabel(t('Name (optional)','الاسم (اختياري)'))).toHaveValue('Mona');
 await intake.getByRole('button',{name:/XYZ9/}).click();
 await intake.getByRole('button',{name:'Exterior wash + Interior detail'}).click();
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).toBeChecked();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'XYZ9',carModel:'BMW X5',services:{ids:items.map(i=>i.id)}});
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
 // Without a service menu the services screen still comes last, with a short line instead of the menu.
 await expect(intake.locator('.qr-summary')).toContainText(t('No mobile','من غير موبايل'));
 await expect(intake.locator('.qr-no-menu')).toBeVisible();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 const created=state.workspace.guests.at(-1)!;
 expect(created.plate).toBe('NOPH1');expect(created.phone).toBeUndefined();
 await noOverflow(page);
});
