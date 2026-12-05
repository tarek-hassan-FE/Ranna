import {test,expect,noOverflow,fillPlate} from './fixtures';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');
const stations={enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'trucks',ar:'نقل',en:'Trucks'}],stations:[{id:'interior',ar:'الداخلي',en:'Interior'}],routes:{}};
const oneSection={enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'}],stations:[],routes:{}};

const shot=(name:string)=>`artifacts/registration-flow/${name}-${test.info().project.name}.png`;
const cats=[{id:'00000000-0000-4000-8000-0000000000c1',ar:'غسيل',en:'Wash'},{id:'00000000-0000-4000-8000-0000000000c2',ar:'تلميع',en:'Polish'}];
const grouped=[{...items[0],categoryId:cats[0].id},{...items[1],categoryId:cats[0].id},{id:'00000000-0000-4000-8000-000000000013',title:'Wax coat',icon:'polish' as const,price:30000,active:true,categoryId:cats[1].id}];
const open=async(page:any,t:any)=>{await page.goto('/?view=shift');await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();return page.locator('#shift-intake');};
const heading=(intake:any,t:any,en:string,ar:string)=>intake.getByRole('heading',{name:t(en,ar),exact:true});
const selectModel=async(intake:any,query='corolla')=>{
 await intake.locator('[name=carModel]').fill(query);
 await intake.getByRole('option').first().click();
};
const mona=(state:any,id:string)=>{
 state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,size:1,name:'Mona',status:'completed',createdAt:Date.now()-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''}),sectionId:'trucks'}];state.workspace.nextGuest=2;
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'}]};
};

test('car first: plate and model are required, then services, then an optional mobile and name',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations:oneSection});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 // The plate is the first thing staff see and type into.
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.locator('[name=plateLetters]')).toBeFocused();
 await expect(intake.locator('[name=phone]')).toHaveCount(0);
 await page.screenshot({path:shot('1-car'),fullPage:false});
 // Both plate and make/model are required.
 await next.click();await expect(intake.getByRole('alert')).toContainText(t('Enter the plate number.','اكتب رقم اللوحة.'));
 await fillPlate(intake,'QA123');
 await next.click();await expect(intake.getByRole('alert')).toContainText(t('Enter the car make and model.','اكتب ماركة وموديل العربية.'));
 // A catalog model with the plate in moves on to the services by itself.
 await selectModel(intake);
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.locator('.qr-dots li')).toHaveCount(3);
 await expect(intake.locator('.qr-card')).toContainText(t('Toyota Corolla','تويوتا كورولا'));
 await expect(intake.locator('.qr-card')).toContainText('QA123');
 // At least one service is required when the center has a menu.
 await next.click();await expect(intake.getByRole('alert')).toContainText(t('Choose at least one service.','اختار خدمة واحدة على الأقل.'));
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await expect(intake.locator('.service-total')).toContainText('150.25');
 await page.screenshot({path:shot('2-services'),fullPage:false});
 await next.click();
 // The last screen is the customer's mobile and name, both optional.
 await expect(heading(intake,t,'Customer mobile and name (optional)','موبايل العميل والاسم (اختياري)')).toBeVisible();
 await expect(intake.locator('[name=phone]')).toBeFocused();
 await expect(intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')})).toHaveCount(0);
 await page.screenshot({path:shot('3-contact'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'',plate:'QA123',carModel:'Toyota Corolla',services:{ids:[items[0].id]}});
 expect(created(state)[0].phone).toBeUndefined();
 expect(created(state)[0].sectionId).toBeUndefined();
 await noOverflow(page);
});

test('a free-text model waits for Next; a catalog model and plate move on by themselves',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;
 state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'FREE1');
 await intake.locator('[name=carModel]').fill('Handmade Racer');
 await intake.locator('[name=plate]').blur();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await next.click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.locator('.qr-card')).toContainText('FREE1');
 // Back to the car: pick a catalog model and the car moves on again.
 await intake.locator('.qr-card').click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.locator('[name=plate]')).toHaveValue('FREE1');
 await selectModel(intake);
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await noOverflow(page);
});

test('going back never bounces forward, and the step dots keep every answer',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'DOT12');
 await selectModel(intake);
 // Two sections add one step between the car and the services.
 await expect(heading(intake,t,'Section','القسم')).toBeVisible();
 await intake.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 // Earlier steps are 44px buttons that jump back with answers kept.
 await expect(intake.locator('.qr-dots button')).toHaveCount(2);
 const dot=intake.getByRole('button',{name:t('Step 2: Section','خطوة 2: القسم')});
 expect((await dot.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await dot.click();
 await expect(intake.getByRole('button',{name:t('Trucks','نقل'),exact:true})).toHaveAttribute('aria-pressed','true');
 await next.click();
 await intake.getByRole('button',{name:t('Step 1: Car','خطوة 1: العربية')}).click();
 await expect(intake.locator('[name=plate]')).toHaveValue('DOT12');
 await fillPlate(intake,'DOT34');
 await next.click();
 await expect(intake.getByRole('button',{name:t('Trucks','نقل'),exact:true})).toHaveAttribute('aria-pressed','true');
 await next.click();
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.locator('.qr-card')).toContainText('DOT34');
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await expect(intake.locator('.qr-dots button')).toHaveCount(2);
 await next.click();
 await expect(heading(intake,t,'Customer mobile and name (optional)','موبايل العميل والاسم (اختياري)')).toBeVisible();
 await expect(intake.locator('.qr-dots button')).toHaveCount(3);
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({plate:'DOT34',sectionId:'trucks'});
});

test('the last screen accepts a mobile and name; a returning number fills the name and says so',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations:oneSection});
 mona(state,'00000000-0000-4000-8000-0000000000b1');
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'NEW77');
 await selectModel(intake);
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await next.click();
 const phone=intake.locator('[name=phone]'),name=intake.locator('.qr-name input[name=name]');
 await phone.fill('01012345678');
 await expect(intake.getByText(t('Returning · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await expect(name).toHaveValue('Mona');
 await name.fill('Omar');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Omar',phone:'+201012345678',plate:'NEW77',services:{ids:[items[0].id]}});
});

test('a number already in the queue is flagged on the last screen without blocking check-in',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];
 state.workspace.guests=[{id:'00000000-0000-4000-8000-0000000000b9',number:1,size:1,name:'Q',status:'waiting',createdAt:Date.now(),phone:'+201055556666',plate:'Q1'}];state.workspace.nextGuest=2;
 state.lookup={name:'Q',visits:1,cars:[{carModel:'',plate:'Q1'}]};
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'QUEUE1');await selectModel(intake);
 await next.click();
 await intake.locator('[name=phone]').fill('01055556666');
 await expect(intake.getByText(t('Already in the queue','موجود في الطابور'))).toBeVisible();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await noOverflow(page);
});

test('without a service menu the services step is still shown and check-in continues',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'NOPH1');await selectModel(intake);
 expect(await intake.locator('.qr-no-menu').isVisible()).toBe(true);
 await expect(intake.locator('.qr-dots li')).toHaveCount(3);
 await next.click();
 await expect(heading(intake,t,'Customer mobile and name (optional)','موبايل العميل والاسم (اختياري)')).toBeVisible();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0].services).toBeUndefined();
 expect(created(state)[0].phone).toBeUndefined();
});

test('services start from category tiles; picks from two categories add up',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items:grouped,categories:cats},stations:oneSection});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await fillPlate(intake,'CAT12');await selectModel(intake);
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
 await next.click();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({plate:'CAT12',services:{ids:[grouped[0].id,grouped[1].id,grouped[2].id]}});
});

test('a tapped service or category tile shows its selected state but no focus ring; the keyboard still gets one',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items:grouped,categories:cats},stations:oneSection});
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t);
 await fillPlate(intake,'RING1');await selectModel(intake);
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

test('a plate typed after the model moves on when the field is left, but not when tabbing within the form',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t),car=heading(intake,t,'Which car?','أنهي عربية؟'),services=heading(intake,t,'Services','الخدمات');
 await selectModel(intake);
 await fillPlate(intake,'FREE2');
 await intake.locator('[name=plate]').press('Tab');
 // Tabbing to the next field stays; leaving the form moves on.
 await expect(car).toBeVisible();
 await fillPlate(intake,'FREE3');
 // Taps inside the form just before the blur count as moving within it, so wait past that window.
 await page.waitForTimeout(700);
 await intake.locator('[name=plate]').evaluate((el:HTMLElement)=>el.blur());
 await expect(services).toBeVisible();
 await expect(intake.locator('.qr-card')).toContainText('FREE3');
});

const toContact=async(intake:any,t:any,plate:string)=>{
 await fillPlate(intake,plate);await selectModel(intake);
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
};

test('staff notes and reference are saved, and a looked-up name goes when the mobile changes',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 state.lookup={name:'Mona',visits:3,cars:[]};
 const intake=await open(page,t);
 await fillPlate(intake,'NOTE1');await selectModel(intake);
 await intake.getByText(t('Notes and reference','ملاحظات ومرجع')).click();
 await intake.locator('[name=note]').fill('Scratch on the door');
 await intake.locator('[name=reference]').fill('R-7');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 const phone=intake.locator('[name=phone]'),name=intake.locator('.qr-name input[name=name]');
 await phone.fill('01012345678');
 await expect(name).toHaveValue('Mona');
 state.lookup=null;
 await phone.fill('01011112222');
 await expect(intake.getByText(t('New guest','عميل جديد'))).toBeVisible();
 await expect(name).toHaveValue('');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'',phone:'+201011112222',note:'Scratch on the door',reference:'R-7'});
});

test('a typed car stays on screen after a returning mobile, and an incomplete known car opens its fields',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'',plate:'OLD1'}]};
 const intake=await open(page,t);
 await toContact(intake,t,'NEW77');
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.locator('.qr-name input[name=name]')).toHaveValue('Mona');
 await intake.getByRole('button',{name:t('Step 1: Car','خطوة 1: العربية')}).click();
 await expect(intake.locator('[name=plate]')).toHaveValue('NEW77');
 await expect(intake.locator('[name=carModel]')).not.toHaveValue('');
 // The older visit has no model, so its tile stays here for staff to add one.
 await intake.getByRole('button',{name:/OLD1/}).click();
 await expect(heading(intake,t,'Which car?','أنهي عربية؟')).toBeVisible();
 await expect(intake.locator('[name=plate]')).toHaveValue('OLD1');
 await expect(intake.locator('[name=carModel]')).toHaveValue('');
});

test('check-in waits for a returning name, and the direct pickup ticket is offered on the first screen',async({page,t,state})=>{
 state.workspace.business.servicesEnabled=false;state.workspace.business.stations=oneSection;
 state.workspace.tickets=[];state.workspace.guests=[];
 state.lookup={name:'Mona',visits:3,cars:[]};
 let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
 await page.route(url=>url.pathname==='/api/guests/lookup'&&url.searchParams.has('phone'),async route=>{await held;await route.fallback();});
 const intake=await open(page,t);
 await expect(intake.getByText(t('Create a direct pickup ticket','إنشاء تذكرة استلام مباشرة'))).toBeVisible();
 await toContact(intake,t,'SLOW1');
 const submit=intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true});
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(submit).toBeDisabled();
 release();
 await submit.click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona'});
});

test('the services step offers nothing from earlier visits',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},stations:oneSection});
 // The same car was washed twice with the same service, enough to have been suggested before.
 const past=(id:string,number:number)=>({id,number,size:1,name:'Mona',status:'completed' as const,createdAt:Date.now()-number*86_400_000,carModel:'Toyota Corolla',plate:'QA123',services:selectServices(state.workspace.business,{revision:1,ids:[items[1].id],note:''})});
 state.workspace.tickets=[];state.workspace.guests=[past('00000000-0000-4000-8000-0000000000d1',1),past('00000000-0000-4000-8000-0000000000d2',2)];state.workspace.nextGuest=3;
 const intake=await open(page,t);
 await fillPlate(intake,'QA123');await selectModel(intake);
 await expect(heading(intake,t,'Services','الخدمات')).toBeVisible();
 await expect(intake.getByRole('group',{name:t('One tap','بضغطة واحدة')})).toHaveCount(0);
 await expect(intake.getByRole('checkbox',{checked:true})).toHaveCount(0);
 await expect(intake.locator('.service-total')).toContainText(t('No service quote yet','لسه مفيش سعر متسجّل للخدمات'));
 await page.screenshot({path:shot('7-services-no-history'),fullPage:false});
});

test('car suggestions are not cut off by the registration panel',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await open(page,t);
 await intake.locator('[name=carModel]').fill(t('toyota','تويوتا'));
 await expect(intake.getByRole('listbox')).toBeVisible();
 await expect(intake.locator('.quick-register')).toHaveCSS('overflow','visible');
 await noOverflow(page);
});
