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

test('letters and numbers build the plate from the device keyboard, with soft warnings only',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await openCar(page,t),letters=intake.locator('[name=plateLetters]'),numbers=intake.locator('[name=plateDigits]');
 await expect(letters).toBeFocused();
 // The phone's own keyboard opens: no on-screen letter keys, and nothing suppresses it.
 await letters.click();
 await expect(intake.getByRole('group',{name:t('Letter keys','مفاتيح الحروف')})).toHaveCount(0);
 await expect(letters).not.toHaveAttribute('inputmode','none');
 await expect(letters).toHaveAttribute('enterkeyhint','next');
 await expect(numbers).toHaveAttribute('inputmode','numeric');
 await noOverflow(page);await page.screenshot({path:shot('0-letters')});
 await letters.pressSequentially('صنب');
 // The third letter moves on to the numbers, and the fourth number on to the car model.
 await expect(numbers).toBeFocused();
 await numbers.pressSequentially('١٢٣٤');
 await expect(intake.locator('[name=carModel]')).toBeFocused();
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
 const intake=await openCar(page,t),other=intake.getByRole('button',{name:t('Type a different plate','اكتب لوحة مش مصرية')}),next=intake.getByRole('button',{name:t('Next','التالي')});
 await other.click();await expect(intake.getByRole('button',{name:t('Use an Egyptian plate','ارجع للوحة المصرية')})).toBeVisible();
 const free=intake.locator('input[name=plate]');await expect(free).toBeFocused();
 await free.fill('CD 12/34');await expect(intake.locator('.plate-warning')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('3-other')});
 await intake.locator('[name=carModel]').fill('Test Car');
 await next.click();
 // Coming back keeps the free text.
 await intake.getByRole('button',{name:t('Back','رجوع'),exact:true}).click();await expect(free).toHaveValue('CD 12/34');
});

test('a returning car is offered by its plate and never fills anything by itself',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 state.knownCar={plate:'أ ن ب 1234',carModel:'Toyota Corolla',name:'Mona',phone:'+201012345678'};
 const intake=await openCar(page,t),model=intake.locator('[name=carModel]');
 const offer=page.getByRole('dialog',{name:t('This car came before','العربية دي جت قبل كده')}),letters=intake.locator('[name=plateLetters]'),numbers=intake.locator('[name=plateDigits]');
 await letters.fill('انب');await numbers.fill('1234');
 // A modal, not a card: it asks before anything is filled, with focus on its heading rather than a button.
 await expect(offer).toBeVisible();await expect(offer).toContainText('Mona');await expect(model).toHaveValue('');
 await expect(offer.getByRole('heading')).toBeFocused();
 await noOverflow(page);await page.screenshot({path:shot('4-returning')});
 // Dismissed for this plate, it stays away.
 await offer.getByRole('button',{name:t('Enter new details','ادخل بيانات جديدة')}).click();await expect(offer).toHaveCount(0);
 await numbers.fill('123');await numbers.fill('1234');await page.waitForTimeout(600);await expect(offer).toHaveCount(0);
 // A plate still being typed never interrupts, even when it already matches a car.
 state.knownCar={plate:'س ط 77',carModel:'Toyota Corolla',name:'Mona',phone:'+201012345678'};
 await letters.fill('سط');await numbers.fill('77');await page.waitForTimeout(600);await expect(offer).toHaveCount(0);
 // Finished with Enter, it asks. Escape is the same as entering new details.
 await numbers.press('Enter');await expect(offer).toBeVisible();
 await page.keyboard.press('Escape');await expect(offer).toHaveCount(0);await expect(model).toHaveValue('');
 // Use: the model, mobile and name are filled and only the services are left, checked in from that screen.
 state.knownCar={plate:'س ط 78',carModel:'Toyota Corolla',name:'Mona',phone:'+201012345678'};
 await numbers.fill('78');await numbers.press('Enter');
 await offer.getByRole('button',{name:t('Use these details','استخدم البيانات')}).click();
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await expect(intake.getByRole('button',{name:t('Next','التالي')})).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('6-services'),fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect.poll(()=>created(state)[0]).toMatchObject({name:'Mona',phone:'+201012345678',carModel:'Toyota Corolla',plate:'س ط 78'});
});

test('keyboard keys move between the plate boxes and on to the car model',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 const intake=await openCar(page,t),letters=intake.locator('[name=plateLetters]'),numbers=intake.locator('[name=plateDigits]'),model=intake.locator('[name=carModel]');
 // A two-letter plate: the keyboard's Next key goes to the numbers without submitting the form.
 await letters.pressSequentially('سط');await letters.press('Enter');
 await expect(numbers).toBeFocused();await expect(intake.getByRole('alert')).toHaveCount(0);
 // Deleting past the start of the numbers goes back to the letters.
 await numbers.press('Backspace');
 await expect(letters).toBeFocused();
 await letters.press('Backspace');await expect(letters).toHaveValue('س');
 await letters.press('Enter');await numbers.pressSequentially('77');
 await expect(numbers).toBeFocused();
 await numbers.press('Enter');
 await expect(model).toBeFocused();await expect(intake.getByRole('alert')).toHaveCount(0);
 // Next with the model still empty says so and puts the caret there.
 await letters.focus();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await expect(intake.getByRole('alert')).toContainText(t('Enter the car make and model.','اكتب ماركة وموديل العربية.'));
 await expect(model).toBeFocused();
 // A phone left on an English keyboard is told to switch, and nothing is blocked.
 await letters.fill('');await letters.pressSequentially('ab');
 await expect(intake.locator('.plate-warning')).toContainText(t('Switch the keyboard to Arabic','حوّل الكيبورد عربي'));
});
