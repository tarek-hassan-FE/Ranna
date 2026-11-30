import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';

test('after reception registers the car, the guest sees the belongings reminder once before live tracking',async({page,t,state})=>{
 delete state.workspace.business.belongingsReminder;
 await page.goto(ticket);
 await expect(page.getByRole('heading',{name:t('Take your belongings','خد حاجاتك المهمة')})).toBeVisible();
 await expect(page.getByText(t('Before you leave your car','قبل ما تسيب عربيتك'),{exact:false})).toBeVisible();
 await noOverflow(page);
 await page.getByRole('button',{name:t('Got it, follow my car','تمام، تابع عربيتي')}).click();
 const number=page.locator('.customer-ticket').getByText('A-001',{exact:true});
 await expect(number).toBeVisible();
 await page.reload();await expect(number).toBeVisible();
 await expect(page.getByRole('heading',{name:t('Take your belongings','خد حاجاتك المهمة')})).toHaveCount(0);
});

test('managers edit the belongings reminder from waiting and check-in settings',async({page,t,state})=>{
 delete state.workspace.business.belongingsReminder;
 await page.goto('/?view=settings-waiting');
 const panel=page.locator('.belongings-settings');
 await expect(panel.getByRole('checkbox')).toBeChecked();
 await panel.getByLabel(t('Reminder in Arabic','التذكير بالعربي')).fill('خد المفاتيح الاحتياطي والموبايل.');
 await panel.getByRole('button',{name:t('Save reminder','احفظ التذكير')}).click();
 await expect.poll(()=>state.workspace.business.belongingsReminder?.ar).toBe('خد المفاتيح الاحتياطي والموبايل.');
 await noOverflow(page);
});
