import {test,expect,noOverflow} from './fixtures';
const shot=(name:string)=>`artifacts/structured-plate/${name}-${test.info().project.name}.png`;
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');
const openCar=async(page:any,t:any)=>{
 await page.goto('/?view=shift');await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 return page.locator('#shift-intake');
};
const continueToContact=async(intake:any,t:any)=>{
 await intake.locator('[name=carModel]').fill('Test Car');
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
};

test('letters and numbers build the plate, with keys and soft warnings only',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await openCar(page,t),letters=intake.locator('[name=plateLetters]'),numbers=intake.locator('[name=plateDigits]');
 await expect(letters).toBeFocused();
 const keys=intake.getByRole('group',{name:t('Letter keys','مفاتيح الحروف')});
 await noOverflow(page);await page.screenshot({path:shot('0-keys')});
 for(const key of ['ص','ن','ب'])await keys.getByRole('button',{name:key,exact:true}).click();
 // The third letter moves on to the numbers, and the letter keys make room.
 await expect(numbers).toBeFocused();await expect(keys).toHaveCount(0);
 await numbers.fill('١٢٣٤');
 await expect(letters).toHaveValue('ص ن ب');await expect(numbers).toHaveValue('1234');
 // The boxes are the plate: what staff type is the preview.
 await expect(intake.locator('.plate-boxes .plate-band')).toBeVisible();await expect(intake.locator('.plate-preview')).toHaveCount(0);
 await expect(intake.locator('.plate-warning')).toBeEmpty();
 expect((await intake.locator('.plate-other').boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await noOverflow(page);await intake.locator('.plate-field').scrollIntoViewIfNeeded();await page.screenshot({path:shot('1-field')});
 // A fifth number warns and nothing is blocked.
 await numbers.fill('12345');
 await expect(intake.locator('.plate-warning')).toContainText(t('More than 4 numbers','أكتر من 4 أرقام'));
 await letters.fill('');await numbers.fill('1234');
 await expect(intake.locator('.plate-warning')).toContainText(t('Letters are missing','الحروف ناقصة'));
 await page.screenshot({path:shot('2-warning')});
 await continueToContact(intake,t);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0].plate).toBe('1234');
});

test('a whole plate typed in one box is shared out, and staff screens show it as a plate',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await openCar(page,t),next=intake.getByRole('button',{name:t('Next','التالي')});
 await intake.locator('[name=plateLetters]').fill('ط-ع-ر ٩٠١');
 await expect(intake.locator('[name=plateDigits]')).toHaveValue('901');
 await intake.locator('[name=carModel]').fill('Test Car');
 await next.click();
 await expect(intake.locator('.qr-card .plate')).toHaveText('ط ع ر 901');
 await next.click();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect.poll(()=>created(state)[0]?.plate).toBe('ط ع ر 901');
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 const card=page.locator('.shift-card').filter({hasText:'ط ع ر'});
 await expect(card.locator('.plate')).toHaveText('ط ع ر 901');
 await card.scrollIntoViewIfNeeded();await noOverflow(page);await page.screenshot({path:shot('5-my-shift')});
});

test('any other plate is free text',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await openCar(page,t),other=intake.getByRole('button',{name:t('Other plate','لوحة تانية')}),next=intake.getByRole('button',{name:t('Next','التالي')});
 await other.click();await expect(other).toHaveAttribute('aria-pressed','true');
 const free=intake.locator('input[name=plate]');await expect(free).toBeFocused();
 await free.fill('CD 12/34');await expect(intake.locator('.plate-warning')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('3-other')});
 await intake.locator('[name=carModel]').fill('Test Car');
 await next.click();
 await expect(intake.locator('.qr-card .plate-text')).toHaveText('CD 12/34');
 // Coming back keeps the free text.
 await intake.locator('.qr-card').click();await expect(free).toHaveValue('CD 12/34');
});

test('a returning car is offered by its plate and never fills anything by itself',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 state.knownCar={plate:'أ ن ب 1234',carModel:'Toyota Corolla',name:'Mona',phone:'+201012345678'};
 const intake=await openCar(page,t),model=intake.locator('[name=carModel]');
 const offer=intake.locator('.qr-known'),letters=intake.locator('[name=plateLetters]'),numbers=intake.locator('[name=plateDigits]');
 await letters.fill('انب');await numbers.fill('1234');
 await expect(offer).toContainText('Mona');await expect(model).toHaveValue('');
 await noOverflow(page);await offer.scrollIntoViewIfNeeded();await page.screenshot({path:shot('4-returning')});
 // Dismissed for this plate, it stays away.
 await offer.getByRole('button',{name:t('Ignore','تجاهل')}).click();await expect(offer).toHaveCount(0);
 await numbers.fill('123');await numbers.fill('1234');await page.waitForTimeout(600);await expect(offer).toHaveCount(0);
 // Use: the model and the customer's mobile and name are offered, and the car moves on.
 state.knownCar={plate:'س ط 77',carModel:'Toyota Corolla',name:'Mona',phone:'+201012345678'};
 await letters.fill('سط');await numbers.fill('77');
 await offer.getByRole('button',{name:t('Use these details','استخدم البيانات')}).click();
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 const name=intake.locator('.qr-name input[name=name]');
 await expect(intake.locator('[name=phone]')).toHaveValue('+201012345678');
 await expect(name).toHaveValue('Mona');
 await name.fill('Omar');
 await noOverflow(page);await page.screenshot({path:shot('6-contact'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect.poll(()=>created(state)[0]).toMatchObject({name:'Omar',phone:'+201012345678',carModel:'Toyota Corolla',plate:'س ط 77'});
});
