import {test,expect,noOverflow,confirmEntranceKeys,openStage,fillPlate,selfNext,selfCheckInCar} from './fixtures';
import {applyCommand} from '../../lib/model';
import {customerWorkspace} from '../../lib/access';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const enable=(state:any)=>Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items}});
test('guest confirms details, selects multiple icon cards, sees total and submits instructions',async({page,state,t},info)=>{
 enable(state);state.workspace.tickets=[];
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 await fillPlate(page.locator('.guest-self-register'),'ABC123');await page.getByRole('combobox').fill('Toyota Corolla');await page.getByRole('option',{name:/Toyota Corolla/}).first().click();
 // A catalog model with its plate moves on by itself, as at reception.
 await expect(page.locator('.guest-self-register .qr-screen h3')).toHaveText(t('Services','الخدمات'));await expect(page.locator('.guest-self-register .qr-screen h3')).toBeFocused();await expect(page.locator('[name=keys]').first()).toBeHidden();
 await selfNext(page,t).click();await expect(page.locator('.guest-self-register').getByRole('alert')).toHaveText(t('Choose at least one service.','اختار خدمة واحدة على الأقل.'));
 await page.getByRole('checkbox',{name:/Exterior wash/}).check();await page.getByRole('checkbox',{name:/Interior detail/}).check();
 await expect(page.locator('.service-total')).toContainText('400.25');await page.locator('.service-guest-note textarea').fill('Please clean the rear seats carefully');
 await noOverflow(page);await page.screenshot({path:`artifacts/service-packages/${info.project.name}-cards.png`,fullPage:true});
 // Capture the real outgoing request without following into a second fixture flow.
 await selfNext(page,t).click();await page.locator('[name=phone]').fill('01012345678');
 let received:any;await page.route('**/api/join?*',async route=>{if(route.request().method()!=='POST')return route.fallback();received=route.request().postDataJSON();return route.fulfill({status:409,json:{error:'Captured synthetic registration'}});});
 await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();await expect.poll(()=>received?.services?.ids.length).toBe(2);expect(received.services.note).toContain('rear seats');expect(received.services).not.toHaveProperty('total');expect(received.services.revision).toBe(1);
});
test('owner creates a category and adds services in it; the menu is locked on Starter',async({page,state,t})=>{
 enable(state);await page.goto('/?view=services');
 await page.getByRole('button',{name:t('Add category','ضيف تصنيف'),exact:true}).click();
 await page.getByLabel(t('Arabic category name','اسم التصنيف بالعربي')).fill('غسيل سريع');
 await page.getByLabel(t('English name (optional)','الاسم بالإنجليزي (اختياري)')).fill('Express washes');
 await page.getByRole('button',{name:t('Create category','أنشئ التصنيف'),exact:true}).click();
 const category=page.getByRole('region',{name:t('Express washes','غسيل سريع'),exact:true});
 await category.getByRole('button',{name:t('Add service','ضيف خدمة'),exact:true}).click();
 await category.getByLabel(t('Service name','اسم الخدمة')).fill('Steam wash');
 await category.getByLabel(t('Price (EGP)','السعر (جنيه)')).fill('١٨٠.٥٠');
 // The icon is picked from one grid in the main form; a new service starts on the first icon.
 const icons=category.getByRole('group',{name:t('Icon','الأيقونة')});
 await expect(icons.getByRole('radio')).toHaveCount(10);
 await expect(icons.getByRole('radio',{name:t('Water drops','نقط مية')})).toBeChecked();
 await icons.getByRole('radio',{name:t('Steam','بخار')}).click();
 await expect(icons.getByRole('radio',{name:t('Steam','بخار')})).toBeChecked();
 await noOverflow(page);
 await page.screenshot({path:`artifacts/service-icons/create-${test.info().project.name}.png`,fullPage:false});
 // The owner's own cost is optional and sits under the extra options.
 await category.getByText(t('Service options','خيارات الخدمة'),{exact:true}).click();
 await category.getByLabel(t('Cost to you (EGP, optional)','تكلفتها عليك (جنيه، اختياري)')).fill('60.5');
 await noOverflow(page);
 await category.locator('.service-editor').screenshot({path:`artifacts/figma-reports/service-cost-${test.info().project.name}.png`});
 await category.getByRole('button',{name:t('Create service','أنشئ الخدمة'),exact:true}).click();
 await expect(category).toContainText('Steam wash');
 const saved=state.workspace.business.services!;
 expect(saved.items.find(item=>item.title==='Steam wash')).toMatchObject({
  categoryId:saved.categories![0].id, price:18050, cost:6050, icon:'steam',
 });
 await category.getByRole('button',{name:t('Edit service: Steam wash','عدّل خدمة: Steam wash')}).click();
 await category.getByLabel(t('Price (EGP)','السعر (جنيه)')).fill('200');
 // Editing shows the saved icon as the selected tile; arrow keys move the choice.
 await expect(icons.getByRole('radio',{name:t('Steam','بخار')})).toBeChecked();
 await icons.getByRole('radio',{name:t('Window','شباك')}).click();
 await icons.getByRole('radio',{name:t('Window','شباك')}).focus();
 await page.keyboard.press('ArrowDown');
 await expect(icons.getByRole('radio',{name:t('Steam','بخار')})).toBeChecked();
 await page.keyboard.press('ArrowUp');
 await expect(icons.getByRole('radio',{name:t('Window','شباك')})).toBeChecked();
 await page.screenshot({path:`artifacts/service-icons/edit-${test.info().project.name}.png`,fullPage:false});
 await category.getByRole('button',{name:t('Save service','احفظ الخدمة'),exact:true}).click();
 await expect(category).toContainText(t('200 EGP','200 ج.م'));
 expect(state.workspace.business.services!.items.find(item=>item.title==='Steam wash')).toMatchObject({price:20000,icon:'glass'});
 await noOverflow(page);
 state.selectedPlan='starter';await page.reload();await expect(page.locator('.feature-lock')).toBeVisible();await expect(page.getByRole('button',{name:t('Upgrade to unlock','رقّي الباقة لفتح الميزة'),exact:true})).toBeVisible();
});
test('guest and worker tickets preserve selections and guest instructions when feature pauses',async({page,state,t})=>{
 enable(state);state.workspace.tickets[0].services=selectServices(state.workspace.business,{revision:1,ids:items.map(i=>i.id),note:'Watch the rear seat'});state.workspace.business.servicesEnabled=false;
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');await expect(page.locator('.service-summary')).toContainText('400.25');await expect(page.locator('.service-summary')).toContainText('Watch the rear seat');
 await page.goto('/?view=shift');const inService=await openStage(page,t,'in_service');await expect(inService.locator('.service-summary')).toContainText('Watch the rear seat');await noOverflow(page);
});
test('disabled service packages leave guest steps unchanged',async({page,state,t})=>{
 state.workspace.business.servicesEnabled=false;
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);await fillPlate(page.locator('.guest-self-register'),'ABC123');await page.getByRole('combobox').fill('Corolla');await page.getByRole('option',{name:/Toyota Corolla/}).first().click();await expect(page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true})).toBeVisible();await expect(page.locator('.guest-self-register [name=phone]')).toBeVisible();await expect(page.locator('.service-choice')).toHaveCount(0);
});

test('remembered pickup details continue into services before completing legacy intake',async({page,context,state,t})=>{
 enable(state);delete state.workspace.tickets[0].phone;delete state.workspace.tickets[0].detailsConfirmedAt;
 const id='00000000-0000-4000-8000-000000000099';state.workspace.tickets[0].id=id;
 await page.route('**/api/ticket?*',async route=>{const input=route.request().method()==='POST'?route.request().postDataJSON():undefined;if(input)state.workspace=applyCommand(state.workspace,input.command,input.requestId);await route.fulfill({json:{version:input?2:1,workspace:customerWorkspace(state.workspace,{kind:'ticket',id,workspace:'synthetic-workspace',exp:Date.now()+3600000})}});});
 await context.addInitScript(()=>localStorage.setItem('ranna-guest-memory-v1',JSON.stringify({last:'+201012345678',profiles:{'+201012345678':{phone:'+201012345678',carModel:'Corolla',plate:'',savedAt:Date.now()}}})));
 await page.goto('/?view=ticket&id='+id+'&access=synthetic');await page.getByRole('button',{name:t('Confirm details','أكّد البيانات'),exact:true}).click();
 await expect(page.locator('.service-choice')).toBeVisible();await expect(page.locator('[name=phone]')).toBeHidden();
 await page.getByRole('checkbox',{name:/Exterior wash/}).check();await page.locator('.service-guest-note textarea').fill('Handle mirror carefully');
 await page.getByRole('button',{name:t('Save and follow my vehicle','احفظ وتابع عربيتك'),exact:true}).click();
 await expect.poll(()=>state.workspace.tickets[0].services?.total).toBe(15025);expect(state.workspace.tickets[0].note).toBe('Staff-only note');expect(state.workspace.tickets[0].services?.note).toBe('Handle mirror carefully');
});

test('reception reviews an updated branch quote before checking in a walk-in',async({page,state,t})=>{
 const primary='00000000-0000-4000-8000-000000000021';
 const branch='00000000-0000-4000-8000-000000000022';
 state.branches=[{id:primary,name:'Maadi'},{id:branch,name:'New Cairo'}];
 state.role='cashier';state.workspace.business.branch='New Cairo';state.workspace.tickets=[];
 enable(state);
 await page.goto('/?view=shift&branch='+branch);
 await page.getByRole('button',{name:t('More check-in options','طرق تسجيل تانية')}).click();
 await expect(page.getByRole('menuitem',{name:t('Entrance QR (guest self check-in)','كود المدخل (العميل يسجّل بنفسه)')})).toHaveAttribute('href','/?view=reception&branch='+branch);
 await page.keyboard.press('Escape');
 // Reception-led registration is the default: the primary button opens the form directly.
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 const submit=intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true});
 // The car comes first, then the required services, then the optional mobile and name.
 await fillPlate(intake,'QA123');
 await intake.locator('[name=carModel]').fill('Corolla');
 await intake.getByRole('option').first().click();
 await expect(intake.locator('.service-total')).toContainText(t('No service quote yet','لسه مفيش سعر متسجّل للخدمات'));
 await intake.getByRole('checkbox',{name:/Exterior wash/}).check();
 await intake.getByRole('checkbox',{name:/Interior detail/}).check();
 await expect(intake.locator('.service-total')).toContainText('400.25');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 const phone=intake.locator('[name=phone]');
 await expect(phone).toBeFocused();
 await phone.fill('01012345678');

 let changed=false;
 await page.route('**/api/workspace',async route=>{
  if(route.request().method()!=='POST'||changed)return route.fallback();
  expect(route.request().headers()['x-ranna-branch']).toBe(branch);
  changed=true;
  state.workspace.business.services={revision:2,items:[{...items[0],price:17500},items[1]],hiddenIds:[items[1].id]};
  return route.fulfill({status:409,json:{error:'Services or prices changed.'}});
 });
 await submit.click();
 const review=intake.getByRole('button',{name:t('Review updated quote','راجع السعر الجديد'),exact:true});
 await expect(review).toBeVisible();
 await expect(submit).toBeDisabled();
 await expect(intake.locator('[name=phone]')).toHaveValue('01012345678');
 await review.click();
 await expect(intake.getByRole('checkbox',{name:/Interior detail/})).toHaveCount(0);
 await expect(intake.locator('.service-total')).toContainText('175');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await noOverflow(page);
 await submit.click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 const card=page.locator('.shift-card').filter({hasText:'QA123'});
 await expect(card).toBeFocused();
 await expect(card.locator('.service-summary')).toContainText('175');
 expect(state.workspace.guests[0].services?.items.map(item=>item.id)).toEqual([items[0].id]);
 expect(state.posts.find(post=>post.body.command?.action==='guest.create')?.body.command.services)
  .toEqual({revision:2,ids:[items[0].id],note:''});
});

test('guest picks services category by category and can switch categories before checking in',async({page,state,t},info)=>{
 const wash='00000000-0000-4000-8000-000000000101',care='00000000-0000-4000-8000-000000000102';
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:2,categories:[{id:wash,ar:'غسيل',en:'Washing'},{id:care,ar:'عناية',en:'Care'}],items:[
  {...items[0],categoryId:wash},{id:'00000000-0000-4000-8000-000000000013',title:'Quick rinse',icon:'wash',price:8000,active:true,categoryId:wash},
  {...items[1],categoryId:care},{id:'00000000-0000-4000-8000-000000000014',title:'Ceramic coat',icon:'ceramic',price:90000,active:true,categoryId:care}]}});
 state.workspace.tickets=[];
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 await selfCheckInCar(page,t);
 const tiles=page.locator('.service-category-card');
 await expect(tiles).toHaveCount(2);await expect(page.getByRole('checkbox')).toHaveCount(0);
 await tiles.filter({hasText:t('Washing','غسيل')}).click();
 await expect(page.locator('.service-category-view h2')).toBeFocused();await expect(page.getByRole('checkbox')).toHaveCount(2);
 await page.getByRole('checkbox',{name:/Exterior wash/}).check();
 await page.getByRole('button',{name:t('All categories','كل الأقسام')}).click();
 const washTile=tiles.filter({hasText:t('Washing','غسيل')});
 await expect(washTile).toBeFocused();await expect(washTile).toHaveAttribute('data-selected','true');await expect(washTile).toContainText(t('1 of 2 selected','1 من 2 مختارة'));
 await tiles.filter({hasText:t('Care','عناية')}).click();
 await page.getByRole('checkbox',{name:/Interior detail/}).check();await page.getByRole('checkbox',{name:/Ceramic coat/}).check();
 await expect(page.locator('.service-total')).toContainText('1,300.25');
 await noOverflow(page);await page.screenshot({path:`artifacts/service-packages/${info.project.name}-categories.png`,fullPage:true});
 await selfNext(page,t).click();await page.locator('[name=phone]').fill('01012345678');
 let received:any;await page.route('**/api/join?*',async route=>{if(route.request().method()!=='POST')return route.fallback();received=route.request().postDataJSON();return route.fulfill({status:409,json:{error:'Captured synthetic registration'}});});
 await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect.poll(()=>received?.services?.ids.length).toBe(3);
 expect(received.services.ids).toEqual(expect.arrayContaining([items[0].id,items[1].id,'00000000-0000-4000-8000-000000000014']));
});

test('owner hides VIP services at the primary branch when the business has branches',async({page,state,t},info)=>{
 enable(state);state.branches=[{id:'00000000-0000-4000-8000-000000000021',name:'Main'},{id:'00000000-0000-4000-8000-000000000022',name:'VIP'}];
 await page.goto('/?view=services');
 const local=page.getByRole('region',{name:t('Services at this branch','الخدمات المتاحة في الفرع ده'),exact:true});
 await expect(local).toBeVisible();
 await expect(local.getByRole('link',{name:t('Edit the shared menu','عدّل قائمة كل الفروع')})).toHaveCount(0);
 await local.getByRole('checkbox',{name:'Interior detail'}).uncheck();
 await local.getByRole('button',{name:t('Save branch availability','احفظ الخدمات المتاحة'),exact:true}).click();
 await expect.poll(()=>state.workspace.business.services?.hiddenIds).toEqual([items[1].id]);
 await expect(local.getByRole('checkbox',{name:'Interior detail'})).not.toBeChecked();
 await noOverflow(page);await page.screenshot({path:`artifacts/service-packages/${info.project.name}-primary-hidden.png`,fullPage:true});
 // A single-branch business keeps the plain shared-menu page.
 state.branches=[state.branches[0]];await page.reload();
 await expect(page.getByRole('region',{name:t('Services at this branch','الخدمات المتاحة في الفرع ده'),exact:true})).toHaveCount(0);
});
