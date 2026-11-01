import {test,expect,noOverflow} from './fixtures';
import {settingsPages} from '../../lib/settings-pages';
// The roles editor explains permissions inline; the other settings expose help dialogs.
for(const setting of settingsPages.filter(setting=>setting.view!=='settings-roles'))test(`settings help: ${setting.view} opens, traps focus and restores it`,async({page})=>{
 await page.goto('/?view='+setting.view);const trigger=page.locator('.main-content .settings-info').first();
 // Some layouts use main instead of the historical main-content wrapper.
 const help=await trigger.count()?trigger:page.locator('.settings-info').first();
 await help.click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('heading')).toBeVisible();expect((await dialog.innerText()).length).toBeGreaterThan(50);
 for(const key of ['Tab','Tab','Tab','Shift+Tab']){await page.keyboard.press(key);expect(await dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true);}
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(help).toBeFocused();await noOverflow(page);
});
test('positive fields normalize Arabic digits and reject zero/out-of-range before save',async({page,t,state})=>{
 await page.goto('/?view=settings-timing');const minutes=page.locator('input[name="serviceMinutes"]');
 await minutes.fill('a١٢b');await expect(minutes).toHaveValue('12');
 const save=page.getByRole('button',{name:t('Save timing settings','احفظ إعدادات المدد'),exact:true});
 for(const value of ['0','241','']){await minutes.fill(value);await save.click();expect(state.posts).toHaveLength(0);expect(await minutes.evaluate((el:HTMLInputElement)=>el.checkValidity())).toBe(false);}
 await minutes.fill('15');await save.click();await expect.poll(()=>state.posts.length).toBe(1);expect(state.posts[0].body.command).toMatchObject({action:'operations.configure',policy:{serviceMinutes:15}});
});
test('loyalty toggle changes state and controlled milestone fields track the target',async({page,t,state})=>{
 await page.goto('/?view=settings-loyalty');const toggle=page.getByRole('switch',{name:t('Enable loyalty program','تفعيل برنامج الولاء'),exact:true});await expect(toggle).toHaveAttribute('aria-checked','true');await toggle.click();await expect(toggle).toHaveAttribute('aria-checked','false');
 expect(state.posts[0].body.command).toMatchObject({action:'module.toggle',module:'loyalty',enabled:false});
 const target=page.getByLabel(t('Completed visits per cycle','عدد الزيارات في كل دورة'),{exact:true});await target.fill('3');
 for(let i=1;i<=3;i++)await expect(page.getByLabel(t(`Visit ${i} note`,`ملاحظة الزيارة ${i}`),{exact:true})).toBeVisible();
 await expect(page.getByLabel(t('Visit 4 note','ملاحظة الزيارة 4'),{exact:true})).toHaveCount(0);await noOverflow(page);
});
test('guest directory filters start closed; paging, filtering and reset stay consistent',async({page,t})=>{
 await page.goto('/?view=guests');const filters=page.locator('.directory-filter-toggle');await expect(filters).not.toHaveAttribute('open');
 await page.getByRole('button',{name:t('Next','اللي جاي'),exact:true}).click();await expect(page.getByRole('cell',{name:'Guest 24',exact:true})).toBeVisible();
 await filters.locator('summary').click();await page.getByLabel(t('Name','الاسم'),{exact:true}).fill('Guest 2');await expect(page.getByRole('cell',{name:'Guest 2',exact:true})).toBeVisible();
 await expect(page.getByRole('navigation',{name:t('Pagination','التنقل بين الصفحات'),exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:t('Clear filters','امسح الفلاتر'),exact:true}).click();await expect(page.getByRole('cell',{name:'Guest 0',exact:true})).toBeVisible();await noOverflow(page);
});
test('plan gates support tap help and monthly usage starts at exactly eighty percent',async({page,t,state})=>{
 state.premium=false;state.used=599;await page.goto('/?view=settings-loyalty');await expect(page.getByRole('switch',{name:t('Enable loyalty program','تفعيل برنامج الولاء')})).toHaveCount(0);
 const upgrade=page.getByRole('button',{name:t('Upgrade to unlock','رقّي الباقة لفتح الميزة'),exact:true});await upgrade.click();await expect(upgrade).toHaveAttribute('aria-expanded','true');await expect(page.getByRole('tooltip')).toBeVisible();
 await page.goto('/?view=cashier');await expect(page.getByRole('button',{name:t('Create ticket','إنشاء التذكرة'),exact:true})).toBeVisible();await expect(page.locator('.plan-usage')).toHaveCount(0);state.used=600;await page.reload();await expect(page.locator('.plan-usage')).toContainText('600 / 750');await noOverflow(page);
});
test('shift and employee forms save overnight rosters and label-selected membership',async({page,t,state})=>{
 await page.goto('/?view=settings-shifts');
 const shift=page.locator('details.employee-add').filter({has:page.locator('input[name="start"]')});await shift.locator('summary').click();
 await shift.getByLabel(t('Shift name','اسم الوردية'),{exact:true}).fill('Night');await shift.locator('input[name="start"]').fill('20:00');await shift.locator('input[name="end"]').fill('04:00');
 await shift.getByRole('button',{name:t('Save shift','احفظ الوردية'),exact:true}).click();await expect.poll(()=>state.workspace.shifts?.length).toBe(1);
 const employee=page.locator('details.employee-add').filter({has:page.locator('input[name="shiftIds"]')});await employee.locator('summary').click();await employee.getByLabel(t('Employee name','اسم الموظف'),{exact:true}).fill('Worker Three');
 await employee.locator('label').filter({hasText:'Night'}).click();await expect(employee.getByRole('checkbox',{name:'Night',exact:true})).toBeChecked();
 await employee.getByRole('button',{name:t('Add to roster','أضف لقائمة الموظفين'),exact:true}).click();await expect.poll(()=>state.workspace.employees?.length).toBe(3);
 expect(state.workspace.employees?.find(e=>e.name==='Worker Three')?.shiftIds).toEqual([state.workspace.shifts![0].id]);await noOverflow(page);
});
