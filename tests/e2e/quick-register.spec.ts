import {test,expect,noOverflow} from './fixtures';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');
const stations={enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'trucks',ar:'نقل',en:'Trucks'}],stations:[{id:'interior',ar:'الداخلي',en:'Interior'}],routes:{}};

const shot=(name:string)=>`artifacts/registration-flow/${name}-${test.info().project.name}.png`;
const cats=[{id:'00000000-0000-4000-8000-0000000000c1',ar:'غسيل',en:'Wash'},{id:'00000000-0000-4000-8000-0000000000c2',ar:'تلميع',en:'Polish'}];
const grouped=[{...items[0],categoryId:cats[0].id},{...items[1],categoryId:cats[0].id},{id:'00000000-0000-4000-8000-000000000013',title:'Wax coat',icon:'polish' as const,price:30000,active:true,categoryId:cats[1].id}];
const open=async(page:any,t:any)=>{await page.goto('/?view=shift');await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();return page.locator('#shift-intake');};
const heading=(intake:any,t:any,en:string,ar:string)=>intake.getByRole('heading',{name:t(en,ar),exact:true});
const mona=(state:any,id:string)=>{
 state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,size:1,name:'Mona',status:'completed',createdAt:Date.now()-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''}),sectionId:'trucks'}];state.workspace.nextGuest=2;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'}]};
};

test('one screen per question that moves on by itself: mobile, car, section, then services',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await expect(intake.locator('[name=phone]')).toBeFocused();
 await next.click();await expect(intake.getByRole('alert')).toBeVisible();
 await page.screenshot({path:shot('1-phone'),fullPage:false});
 // A new number moves on to the car screen by itself, after "New guest" is shown; no confirmation.
 await intake.locator('[name=phone]').fill('01011112222');
 await expect(intake.getByText(t('New guest','عميل جديد'))).toBeVisible();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(intake.locator('[name=plate]')).toBeFocused();
 await next.click();await expect(intake.getByRole('alert')).toBeVisible();
 await intake.getByLabel(t('Name (optional)','الاسم (اختياري)')).fill('Sara');
 await intake.locator('[name=plate]').fill('QA123');
 // A catalog model with the plate already in moves on to the section screen.
 await intake.locator('[name=carModel]').fill('corolla');
 await page.screenshot({path:shot('2-car'),fullPage:false});
 await intake.getByRole('option').first().click();
 await expect(heading(intake,t,'Section','القسم')).toBeVisible();
 await page.screenshot({path:shot('3-section'),fullPage:false});
 await intake.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
 // Services shows only the services, with the car as one compact line at the top.
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.getByRole('button',{name:t('Next','التالي')})).toHaveCount(0);
 await expect(intake.locator('[name=phone]')).toHaveCount(0);
 const card=intake.locator('.qr-card');
 await expect(card).toContainText(t('Toyota Corolla','تويوتا كورولا'));
 await expect(card).toContainText('QA123');await expect(card).toContainText(t('Trucks','نقل'));
 expect((await card.boundingBox())!.height).toBeLessThan(64);
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await expect(intake.locator('.service-total')).toContainText('150.25');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Sara',phone:'+201011112222',plate:'QA123',carModel:'Toyota Corolla',sectionId:'trucks',services:{ids:[items[0].id]}});
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 await expect(page.locator('.shift-card').filter({hasText:'QA123'})).toContainText(t('Toyota Corolla','تويوتا كورولا'));
});

test('a plate typed after the model moves on when the field is left; a free-text model waits for Next',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=carModel]').fill('Handmade Racer');
 await intake.locator('[name=plate]').fill('FREE1');
 await intake.locator('[name=plate]').blur();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await next.click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 // Back to the car: choose a catalog model, then fix the plate and leave the field.
 await intake.locator('.qr-card').click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await intake.locator('[name=carModel]').fill('corolla');
 await intake.getByRole('option').first().click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await intake.locator('.qr-card').click();
 await intake.locator('[name=plate]').fill('FREE2');
 await intake.locator('[name=plate]').press('Tab');
 // Tabbing to the next field stays; leaving the form moves on.
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await intake.locator('[name=plate]').fill('FREE3');
 // Taps inside the form just before the blur count as moving within it, so wait past that window.
 await page.waitForTimeout(700);
 await intake.locator('[name=plate]').evaluate((el:HTMLElement)=>el.blur());
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.locator('.qr-card')).toContainText('FREE3');
});

test('going back never bounces forward, and the step dots and the car line jump back with answers kept',async({page,t,state})=>{
 Object.assign(state.workspace.business,{stations});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=phone]').fill('01033334444');
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 await expect(heading(intake,t,'Guest mobile (optional)','موبايل العميل (اختياري)')).toBeVisible();
 await page.waitForTimeout(900);
 await expect(heading(intake,t,'Guest mobile (optional)','موبايل العميل (اختياري)')).toBeVisible();
 await expect(intake.locator('[name=phone]')).toHaveValue('01033334444');
 await next.click();
 await intake.locator('[name=plate]').fill('DOT12');
 await next.click();
 await intake.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 // Earlier steps are buttons; the current and later ones are not.
 await expect(intake.locator('.qr-dots button')).toHaveCount(3);
 const dot=intake.getByRole('button',{name:t('Step 2: Car','خطوة 2: العربية')});
 expect((await dot.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await dot.click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.locator('[name=plate]')).toHaveValue('DOT12');
 await intake.locator('[name=plate]').fill('DOT34');
 await next.click();
 // The section answer is kept and the flow continues forward.
 await expect(intake.getByRole('button',{name:t('Trucks','نقل'),exact:true})).toHaveAttribute('aria-pressed','true');
 await intake.getByRole('button',{name:t('Step 1: Mobile','خطوة 1: الموبايل')}).click();
 await expect(intake.locator('[name=phone]')).toHaveValue('01033334444');
 await page.waitForTimeout(900);
 await expect(heading(intake,t,'Guest mobile (optional)','موبايل العميل (اختياري)')).toBeVisible();
 await next.click();await next.click();
 await intake.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
 await expect(intake.locator('.qr-card')).toContainText('DOT34');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({phone:'+201033334444',plate:'DOT34',sectionId:'trucks'});
});

test('a number already in the queue stays on the mobile screen',async({page,t,state})=>{
 state.workspace.tickets=[];
 state.workspace.guests=[{id:'00000000-0000-4000-8000-0000000000b9',number:1,size:1,name:'Q',status:'waiting',createdAt:Date.now(),phone:'+201055556666',plate:'Q1'}];state.workspace.nextGuest=2;
 state.lookup={name:'Q',visits:1,cars:[{carModel:'',plate:'Q1'}]};
 const intake=await open(page,t);
 await intake.locator('[name=phone]').fill('01055556666');
 await expect(intake.getByText(t('Already in the queue','موجود في الطابور'))).toBeVisible();
 await page.waitForTimeout(900);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(heading(intake,t,'Guest mobile (optional)','موبايل العميل (اختياري)')).toBeVisible();
});

test('a returning guest is confirmed in a modal that opens by itself, then an empty services screen',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 mona(state,'00000000-0000-4000-8000-0000000000b1');
 const intake=await open(page,t);
 await intake.locator('[name=phone]').fill('01012345678');
 const dialog=page.getByRole('dialog',{name:t('Is this the guest?','هو ده العميل؟')});
 await expect(dialog).toBeVisible();
 await expect(intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')})).toHaveCount(0);
 await expect(dialog).toContainText('Mona');
 await expect(dialog).toContainText(t('3 visits','3 زيارات'));
 await expect(dialog).toContainText(t('Kia Cerato','كيا سيراتو'));
 await expect(dialog).toContainText('ABC123');
 await expect(dialog).toContainText(t('Trucks','نقل'));
 const yes=dialog.getByRole('button',{name:t("Yes, that's them",'أيوه، هو ده')});
 await expect(yes).toBeFocused();
 await page.keyboard.press('Tab');await page.keyboard.press('Tab');
 await expect(yes).toBeFocused();
 await noOverflow(page);
 await page.screenshot({path:shot('confirm-modal'),fullPage:false,animations:'disabled'});
 await yes.click();
 await expect(dialog).toHaveCount(0);
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).not.toBeChecked();
 await expect(intake.getByRole('checkbox',{name:/Exterior wash/})).not.toBeChecked();
 await expect(intake.locator('.qr-card')).toContainText('ABC123');
 await expect(intake.locator('.qr-card')).toContainText('Mona');
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await noOverflow(page);
 // Back from services after "Yes" returns to the car, with their car still chosen.
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.getByRole('button',{name:/ABC123/})).toHaveAttribute('aria-pressed','true');
 await intake.getByRole('button',{name:/ABC123/}).click();
 await intake.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
 await expect(intake.getByRole('checkbox',{name:/Exterior wash/})).toBeChecked();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',plate:'ABC123',carModel:'Kia Cerato',sectionId:'trucks',services:{ids:[items[0].id]}});
});

test('declining the confirmation (or Escape) collects the details as for a new guest',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 mona(state,'00000000-0000-4000-8000-0000000000b4');
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=phone]').fill('01012345678');
 const dialog=page.getByRole('dialog');
 await expect(dialog).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await intake.getByRole('button',{name:t('Back','رجوع')}).click();
 // Returning to the mobile does not reopen the modal by itself; Next does.
 await page.waitForTimeout(900);
 await expect(dialog).toHaveCount(0);
 await next.click();
 await dialog.getByRole('button',{name:t('No, enter details','لأ، دخّل البيانات')}).click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.getByRole('button',{name:/ABC123/})).toHaveAttribute('aria-pressed','false');
 await intake.getByRole('button',{name:t('Another car','عربية تانية')}).click();
 await intake.locator('[name=plate]').fill('NEW77');
 await intake.getByLabel(t('Name (optional)','الاسم (اختياري)')).fill('Omar');
 await next.click();
 await intake.getByRole('button',{name:t('Normal','عادي'),exact:true}).click();
 await expect(intake.locator('.qr-card')).toContainText('NEW77');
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
 const intake=await open(page,t);
 await intake.locator('[name=phone]').fill('01012345678');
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

test('services start from category tiles; the worker picks from two categories and the total adds up',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items:grouped,categories:cats}});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=plate]').fill('CAT12');await next.click();
 const tiles=intake.getByRole('list',{name:t('Service categories','أقسام الخدمات')});
 await expect(tiles.getByRole('button')).toHaveCount(2);
 await expect(intake.getByRole('checkbox')).toHaveCount(0);
 await expect(intake.locator('.service-total')).toContainText(t('No service quote yet','لسه مفيش سعر متسجّل للخدمات'));
 await noOverflow(page);
 await page.screenshot({path:shot('4-service-categories'),fullPage:false});
 await tiles.getByRole('button',{name:new RegExp(t('Wash','غسيل'))}).click();
 await expect(intake.getByRole('heading',{name:t('Wash','غسيل'),exact:true})).toBeFocused();
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await intake.getByRole('checkbox',{name:/Interior detail/}).check();
 await expect(intake.locator('.service-total')).toContainText('400.25');
 await noOverflow(page);
 await page.screenshot({path:shot('5-service-tiles'),fullPage:false});
 await intake.getByRole('button',{name:t('All categories','كل الأقسام')}).click();
 const wash=tiles.getByRole('button',{name:new RegExp(t('Wash','غسيل'))});
 await expect(wash).toHaveAttribute('data-selected','true');
 await expect(wash.locator('.service-category-count')).toHaveText('2');
 await tiles.getByRole('button',{name:new RegExp(t('Polish','تلميع'))}).click();
 await intake.getByRole('checkbox',{name:/Wax coat/}).check();
 await expect(intake.locator('.service-total')).toContainText('700.25');
 await intake.getByRole('button',{name:t('All categories','كل الأقسام')}).click();
 // Earlier picks are kept when switching categories.
 await expect(wash.locator('.service-category-count')).toHaveText('2');
 await page.screenshot({path:shot('6-service-categories-picked'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({plate:'CAT12',services:{ids:[grouped[0].id,grouped[1].id,grouped[2].id]}});
});

test('the mobile is optional: reception can skip it and still give the guest a tracking QR',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t);
 await expect(heading(intake,t,'Guest mobile (optional)','موبايل العميل (اختياري)')).toBeVisible();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.getByRole('alert')).toContainText(t('Skip','تخطّي'));
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=plate]').fill('NOPH1');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.locator('.qr-card')).toContainText(t('No mobile','من غير موبايل'));
 await expect(intake.locator('.qr-no-menu')).toBeVisible();
 await page.screenshot({path:shot('services-no-menu'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 const created=state.workspace.guests.at(-1)!;
 expect(created.plate).toBe('NOPH1');expect(created.phone).toBeUndefined();
 await noOverflow(page);
});

test('a tapped service or category tile shows its selected state but no focus ring; the keyboard still gets one',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items:grouped,categories:cats}});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=plate]').fill('RING1');await next.click();
 const ring=(el:Element)=>{const s=getComputedStyle(el);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0;};
 const wash=intake.locator('.service-category-card').first();
 await wash.click();
 const card=intake.locator('.service-choice-card').first();
 await card.click();
 await expect(card).toHaveAttribute('data-selected','true');
 await page.screenshot({path:shot(`tile-focus-${process.env.TILE_SHOT??'after'}`),fullPage:false,animations:'disabled'});
 expect(await card.evaluate(ring)).toBe(false);
 await intake.getByRole('button',{name:t('All categories','كل الأقسام')}).click();
 expect(await wash.evaluate(ring)).toBe(false);
 await wash.click();
 // Keyboard users still see where they are.
 // WebKit skips checkboxes on Tab without Full Keyboard Access, so the keyboard check runs in Chromium.
 if(test.info().project.use.browserName==='webkit')return;
 await page.keyboard.press('Shift');
 await intake.getByRole('checkbox',{name:/Exterior wash/}).focus();
 await expect(intake.getByRole('checkbox',{name:/Exterior wash/})).toBeFocused();
 expect(await card.evaluate(ring)).toBe(true);
});
