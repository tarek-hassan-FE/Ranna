import {test,expect,noOverflow,confirmEntranceKeys} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';
import type {Page} from '@playwright/test';
import {applyCommand} from '../../lib/model.ts';

const next=(page:Page,t:(en:string,ar:string)=>string)=>page.getByRole('button',{name:t('Continue','كمّل'),exact:true});

test('steps validate their own fields, focus the first input, preserve back navigation and reject duplicates',async({page,t,state},info)=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/join?access=synthetic');
 await page.getByRole('radio',{name:t('Still with me','لسه معايا'),exact:true}).check();
 await expect(page.locator('.guest-key-step')).toContainText(t('Return when it’s your turn.','ارجع لما نناديك.'));
 await next(page,t).click();
 const form=page.locator('.guest-intake-form'),phone=form.locator('[name=phone]'),car=form.locator('[name=carModel]'),plate=form.locator('[name=plate]');
 await expect(phone).toBeFocused();await expect(car).toBeHidden();await expect(form.locator('[name=keys]').first()).toBeHidden();
 await next(page,t).click();await expect(phone).toBeFocused();await expect(phone).toHaveAttribute('aria-invalid','true');
 const field = form.locator('.guest-field').filter({has: page.locator('[name=phone]')});
 await expect(phone).toHaveCSS('min-height', '48px');
 await expect(phone).toHaveCSS('border-radius', '12px');
 await expect(field).toHaveCSS('row-gap', '8px');
 await expect(field.locator('.guest-field-hint')).toBeVisible();
 const errorColor = await field.locator('.guest-field-error').evaluate(el => getComputedStyle(el).color);
 await expect(phone).toHaveCSS('border-top-color', errorColor);
 await expect(form.locator('.guest-field-error')).toHaveCount(1);expect(state.posts).toHaveLength(0);
 await expect.poll(async()=>phone.evaluate(el=>{const b=el.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight;})).toBe(true);
 await phone.fill('+201012345');await expect(phone).toHaveAttribute('aria-invalid','true');
 await phone.fill('٠١٠ ١٢٣٤ ٥٦٧٨');await expect(phone).not.toHaveAttribute('aria-invalid','true');
 await next(page,t).click();await expect(car).toBeFocused();await expect(phone).toBeHidden();
 // 9d93b0b asks about keys first, so the vehicle step is the last details step and submits the visit.
 await page.getByRole('button',{name:t('Join the queue','احجز دورك'),exact:true}).click();await expect(car).toHaveAttribute('aria-invalid','true');await expect(car).toBeFocused();expect(state.posts).toHaveLength(0);
 await plate.fill('أ ب ١٢٣');await expect(car).not.toHaveAttribute('aria-invalid','true');
 await page.getByRole('button',{name:t('Back','رجوع'),exact:true}).click();await expect(form.locator('h1')).toBeFocused();await expect(phone).toHaveValue('٠١٠ ١٢٣٤ ٥٦٧٨');
 await next(page,t).click();await expect(plate).toHaveValue('أ ب ١٢٣');
 await page.route('**/api/join?*',async route=>{if(route.request().method()==='POST'){const data=route.request().postDataJSON();expect(data.details.phone).toBe('+201012345678');expect(data.details.name).toBe('');expect(data.details.carModel).toBe('');expect(data.keysHandedOver).toBe(false);return route.fulfill({status:409,json:{error:'Synthetic duplicate visit'}});}return route.fallback();});
 await page.getByRole('button',{name:t('Join the queue','احجز دورك'),exact:true}).click();await expect(page.locator('.join-error')).toHaveText('Synthetic duplicate visit');
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-steps/${info.project.name}-keys.png`,fullPage:true});
});


test('handover-only QR confirms the keys before collecting guest details',async({page,state,t})=>{
 state.workspace.business.returnEnabled=false;
 await page.goto('/join?access=synthetic');
 const confirm=page.getByRole('button',{name:t('I’ve handed over my keys','سلّمت المفتاح'),exact:true});
 await expect(page.locator('.guest-key-step h1')).toBeFocused();
 await expect(page.locator('[name=phone]')).toHaveCount(0);
 await expect(page.getByRole('radio')).toHaveCount(0);
 await confirm.press('Enter');
 await expect(page.locator('[name=phone]')).toBeFocused();
 await noOverflow(page);
});

test('a change to required handover preserves the guest’s entered details',async({page,state,t})=>{
 await page.route('**/api/join?*',async route=>{
  if(route.request().method()!=='POST')return route.fallback();
  state.workspace.business.returnEnabled=false;
  return route.fulfill({status:409,json:{code:'keys_required',error:'Hand over your keys before joining.'}});
 });
 await page.goto('/join?access=synthetic');
 await page.getByRole('radio',{name:t('Still with me','لسه معايا')}).check();
 await next(page,t).click();
 await page.locator('[name=phone]').fill('01012345678');
 await next(page,t).click();
 await page.locator('[name=plate]').fill('ABC123');
 await page.getByRole('button',{name:t('Join the queue','احجز دورك')}).click();
 await expect(page.locator('.guest-key-step h1')).toBeFocused();
 await confirmEntranceKeys(page,t);
 await expect(page.locator('[name=plate]')).toBeVisible();
 await expect(page.locator('[name=plate]')).toHaveValue('ABC123');
 await expect(page.locator('[name=phone]')).toHaveValue('01012345678');
 await expect(page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true})).toBeVisible();
});

test('pickup steps save before optional notification setup, which can be skipped without another mutation',async({page,state,t},info)=>{
 const id='00000000-0000-4000-8000-000000000098';let version=1;
 Object.assign(state.workspace.tickets[0],{id,phone:undefined,carModel:undefined,plate:undefined,detailsConfirmedAt:undefined});
 await page.route('**/api/ticket?*',async route=>{
  if(route.request().method()==='POST'){const body=route.request().postDataJSON();state.posts.push({path:'/api/ticket',body});state.workspace=applyCommand(state.workspace,body.command,body.requestId);version++;}
  return route.fulfill({json:{version,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'ticket',exp:Date.now()+60000})}});
 });
 await page.goto('/?view=ticket&id='+id+'&access=synthetic');
 const form=page.locator('.pickup-intake form');await expect(form.locator('[name=phone]')).toBeFocused();
 await next(page,t).click();await expect(form.locator('[name=phone]')).toBeFocused();expect(state.posts).toHaveLength(0);
 await form.locator('[name=phone]').fill('01512345678');await next(page,t).click();await expect(form.locator('[name=carModel]')).toBeFocused();
 await form.getByRole('button',{name:t('Save and follow my vehicle','احفظ وتابع عربيتك')}).click();await expect(form.locator('[name=carModel]')).toBeFocused();
 await page.evaluate(()=>{const event=new Event('beforeinstallprompt',{cancelable:true});Object.assign(event,{prompt:async()=>{},userChoice:Promise.resolve({outcome:'dismissed'})});window.dispatchEvent(event);});
 await form.locator('[name=carModel]').fill('Corolla');await page.getByRole('option',{name:/Toyota Corolla/}).first().click();await form.getByRole('button',{name:t('Save and follow my vehicle','احفظ وتابع عربيتك')}).click();
 await expect(page.locator('.guest-notification-step')).toBeVisible();await expect(page.locator('.guest-notification-step h1')).toBeFocused();
 await expect(page.locator('.guest-notification-options')).toBeHidden();
 await page.getByRole('button',{name:t('Set up notifications','فعّل التنبيهات'),exact:true}).click();
 await expect(page.getByRole('button',{name:t('Install Ranna','ثبّت رنّة'),exact:true})).toBeVisible();
 expect(state.posts.filter(p=>p.path==='/api/ticket')).toHaveLength(1);expect(state.workspace.tickets[0].phone).toBe('+201512345678');expect(state.workspace.tickets[0].carModel).toBe('Toyota Corolla');await expect(page).toHaveURL(/setup=notifications/);
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-steps/${info.project.name}-optional.png`,fullPage:true});
 await page.getByRole('button',{name:t('Not now','مش دلوقتي')}).click();await expect(page.locator('.guest-status-hero')).toBeVisible();await expect(page).not.toHaveURL(/setup=/);
 expect(state.posts.filter(p=>p.path==='/api/ticket')).toHaveLength(1);
});

test('entrance check-in reaches optional setup using the newly issued private ticket',async({page,state,t})=>{
 const id='00000000-0000-4000-8000-000000000099';let joins=0;state.workspace.tickets=[];
 await page.route('**/api/join?*',async route=>{if(route.request().method()!=='POST')return route.fallback();const data=route.request().postDataJSON();joins++;state.workspace=applyCommand(state.workspace,{action:'guest.join',...data.details,id,keysHandedOver:data.keysHandedOver},data.requestId);return route.fulfill({json:{url:'/?view=guest&id='+id+'&access=synthetic-new-ticket'}});});
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:1,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);await page.locator('[name=phone]').fill('01012345678');await next(page,t).click();await page.locator('[name=plate]').fill('ABC123');await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect(page.locator('.guest-notification-step')).toBeVisible();await expect(page).toHaveURL(/access=synthetic-new-ticket/);expect(joins).toBe(1);expect(state.workspace.guests[0].status).toBe('waiting');
 await page.reload();await expect(page.locator('.guest-notification-step')).toBeVisible();expect(joins).toBe(1);
 await page.getByRole('button',{name:t('Not now','مش دلوقتي')}).click();await expect(page.locator('.guest-status-hero')).toBeVisible();expect(joins).toBe(1);await noOverflow(page);
});

test('native install is tap-only; dismissal never blocks the ticket',async({page,t,state})=>{
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic&setup=notifications');await expect(page.locator('.guest-notification-step')).toBeVisible();
 await page.evaluate(()=>{const event=new Event('beforeinstallprompt',{cancelable:true});Object.assign(event,{prompt:async()=>{(window as any).installCalls=((window as any).installCalls||0)+1;},userChoice:Promise.resolve({outcome:'dismissed'})});window.dispatchEvent(event);});
 await page.getByRole('button',{name:t('Set up notifications','فعّل التنبيهات'),exact:true}).click();
 const install=page.getByRole('button',{name:t('Install Ranna','ثبّت رنّة'),exact:true});await expect(install).toBeVisible();expect(await page.evaluate(()=>(window as any).installCalls||0)).toBe(0);await install.click();
 expect(await page.evaluate(()=>(window as any).installCalls)).toBe(1);await expect(page.locator('.guest-install')).toContainText(t('Installation skipped.','تخطّيت التثبيت.'));await page.getByRole('button',{name:t('Not now','مش دلوقتي')}).click();await expect(page.locator('.guest-status-hero')).toBeVisible();expect(state.posts.filter(p=>p.path==='/api/ticket')).toHaveLength(0);
});

test('iPhone setup uses existing Home Screen pairing and remains optional',async({page,t,context})=>{
 await context.addInitScript(()=>{Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});});
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic&setup=notifications');await page.getByRole('button',{name:t('Set up notifications','فعّل التنبيهات'),exact:true}).click();await expect(page.locator('.notification-pairing')).toBeVisible();await expect(page.getByRole('button',{name:t('Copy connection code','انسخ كود التوصيل')})).toBeVisible();await expect(page.locator('.notification-pairing')).toContainText(t('Add to Home Screen','إضافة للشاشة الرئيسية'));
 await page.getByRole('button',{name:t('Not now','مش دلوقتي')}).click();await expect(page.locator('.guest-status-hero')).toBeVisible();await noOverflow(page);
});

test('ready tickets bypass optional setup so collection stays prominent',async({page,state,t})=>{
 state.workspace.tickets[0].status='ready';state.workspace.tickets[0].readyAt=Date.now();await page.goto('/?view=ticket&id=ticket-one&access=synthetic&setup=notifications');await expect(page.locator('.guest-notification-step')).toHaveCount(0);await expect(page.locator('.guest-status-hero h1')).toHaveText(t('Your vehicle is ready','عربيتك جاهزة للاستلام'));await expect(page).not.toHaveURL(/setup=/);
});

test('step transitions respect reduced motion and preserve the draft through language changes',async({page,t},info)=>{
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);await page.locator('[name=phone]').fill('01012345678');await next(page,t).click();const car=page.locator('[name=carModel]');await expect(car).toBeFocused();
 const panel=page.locator('[data-step-panel="1"]');expect(await panel.evaluate(el=>getComputedStyle(el).animationName)).toBe('guest-step-forward');await car.fill('Corolla');
 await page.getByRole('button',{name:t('العربية','English'),exact:true}).click();await expect(car).toHaveValue('Corolla');await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(async()=>panel.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-steps/${info.project.name}-vehicle.png`,fullPage:true});
 await page.locator('.guest-step-actions button[type=button]').click();await expect(page.locator('.guest-step-heading h1')).toBeFocused();expect(await page.locator('[data-step-panel="0"]').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});


test('car search starts at two characters, suggests models, and submits the canonical model',async({page,t})=>{
 await page.goto('/join?access=synthetic');
 await confirmEntranceKeys(page,t);
 await page.locator('[name=phone]').fill('01012345678');
 await next(page,t).click();
 const car=page.getByRole('combobox');
 const list=page.getByRole('listbox');
 // An empty dir=auto field resolves to left-to-right, so the placeholder has to follow the page.
 await expect(car).toHaveCSS('direction',t('ltr','rtl'));
 await car.fill('Corolla');await expect(car).toHaveCSS('direction','ltr');
 await car.fill(t('N','ن'));
 await expect(list).toBeHidden();
 await car.fill('zzzz');
 await expect(page.getByRole('status').filter({hasText:t('No suggestions','مفيش اقتراحات')})).toBeVisible();
 await expect(car).not.toHaveAttribute('aria-invalid','true');
 await car.fill(t('cor','كور'));
 await expect(list.getByRole('option',{name:/Toyota Corolla/}).first()).toBeVisible();
 await car.fill(t('sun','صني'));
 await expect(list.getByRole('option',{name:/Nissan Sunny/})).toBeVisible();
 await expect(list.getByRole('option',{name:/Toyota Corolla/})).toHaveCount(0);
 await car.press('ArrowDown');
 await car.press('Enter');
 await expect(car).toHaveValue(t('Nissan Sunny','نيسان صني'));
 await expect(car).not.toHaveAttribute('aria-invalid','true');
 await expect(list).toBeHidden();
 let model;
 await page.route('**/api/join?*',async route=>{
  if(route.request().method()!=='POST')return route.fallback();
  model=route.request().postDataJSON().details.carModel;
  return route.fulfill({status:409,json:{error:'Captured registration'}});
 });
 await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect(page.locator('.join-error')).toHaveText('Captured registration');
 expect(model).toBe('Nissan Sunny');
});

test('car suggestions sit under their make with its logo',async({page,t},info)=>{
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 await page.locator('[name=phone]').fill('01012345678');await next(page,t).click();
 const car=page.getByRole('combobox'),list=page.getByRole('listbox');
 await car.fill(t('toyota','تويوتا'));
 const group=list.getByRole('group',{name:/Toyota|تويوتا/});await expect(group).toHaveCount(1);
 await expect(group.getByRole('option')).toHaveCount(17);
 const logo=group.locator('img');await expect(logo).toHaveAttribute('src','/car-logos/toyota.webp');
 await expect.poll(()=>logo.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(64);
 await noOverflow(page);await page.screenshot({path:`artifacts/car-make-picker/${info.project.name}-make.png`});
 // Arrow keys walk the models only, wrapping from the first to the last.
 await car.press('ArrowUp');await expect(list.getByRole('option').last()).toHaveAttribute('aria-selected','true');await expect(list.getByRole('option').last()).toBeInViewport();
 await car.press('ArrowDown');await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected','true');
 await car.fill(t('corolla','كورولا'));
 await expect(list.getByRole('option')).toHaveCount(2);await expect(list.getByRole('group')).toHaveCount(1);
 await page.screenshot({path:`artifacts/car-make-picker/${info.project.name}-model.png`});
 await car.fill(t('lanos','لانوس'));await expect(list.getByRole('group')).toHaveCount(2);
});

test('tapping a suggested car model selects it on touch phones',async({page,t})=>{
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 await page.locator('[name=phone]').fill('01012345678');await next(page,t).click();
 const car=page.getByRole('combobox'),list=page.getByRole('listbox');
 await car.pressSequentially('corol',{delay:30});
 const option=list.getByRole('option',{name:/Toyota Corolla/}).first();await expect(option).toBeVisible();
 if(test.info().project.use.hasTouch)await option.tap();else await option.click();
 await expect(car).toHaveValue(t('Toyota Corolla','تويوتا كورولا'));await expect(car).not.toHaveAttribute('aria-invalid','true');await expect(list).toBeHidden();
 // A tap outside closes suggestions without changing the typed value.
 await car.fill('Toyota Cor');await expect(list).toBeVisible();
 await page.locator('.guest-vehicle-fields > p').click();await expect(list).toBeHidden();await expect(car).toHaveValue('Toyota Cor');
});

test('a car model typed by hand is accepted and submitted as entered',async({page,t})=>{
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 await page.locator('[name=phone]').fill('01012345678');await next(page,t).click();
 const car=page.getByRole('combobox');await car.fill('Lada 2107 Classic');
 let model;
 await page.route('**/api/join?*',async route=>{
  if(route.request().method()!=='POST')return route.fallback();
  model=route.request().postDataJSON().details.carModel;
  return route.fulfill({status:409,json:{error:'Captured registration'}});
 });
 await page.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect(car).not.toHaveAttribute('aria-invalid','true');
 await expect(page.locator('.join-error')).toHaveText('Captured registration');
 expect(model).toBe('Lada 2107 Classic');
});

test('the center policy shown before check-in uses a large, readable font',async({page,state,t},info)=>{
 state.workspace.business.placePolicy={ar:'يرجى تسليم المفتاح للاستقبال.\nخد حاجتك المهمة معاك.\n'.repeat(25).trim(),en:'Please hand your key to reception.\nTake your valuables with you.\n'.repeat(25).trim(),assisted:false,version:'00000000-0000-4000-8000-0000000000aa'};
 await page.goto('/join?access=synthetic');
 const copy=page.locator('.place-policy-prompt .place-policy-copy');await expect(copy).toContainText(t('Please hand your key','يرجى تسليم المفتاح'));
 expect(await copy.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(28);
 const heading=page.getByRole('heading',{name:t('Center policy','سياسة المركز')});
 expect(await heading.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(36);
 await noOverflow(page);
 await page.screenshot({path:`artifacts/place-policy/${info.project.name}-prompt.png`});
 await page.getByRole('button',{name:t('I’ve read the policy. Continue','قرأت سياسة المركز، كمّل')}).click();
 await expect(page.locator('.guest-key-step')).toBeVisible();
});
