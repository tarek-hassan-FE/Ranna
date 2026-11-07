import {test,expect,noOverflow} from './fixtures';

test('Starter ignores a contradictory premium flag and Growth unlocks only its capabilities',async({page,state,t})=>{
 state.selectedPlan='starter';state.premium=true;
 await page.goto('/?view=settings-promotions');
 await expect(page.getByRole('button',{name:t('Upgrade to unlock','رقّي الباقة لفتح الميزة'),exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:t('Save offers','احفظ العروض'),exact:true})).not.toBeVisible();
 await noOverflow(page);
 state.selectedPlan='growth';
 await page.reload();await expect(page.getByRole('button',{name:t('Save offers','احفظ العروض'),exact:true})).toBeVisible();
 await page.goto('/?view=settings-loyalty');await expect(page.getByRole('button',{name:t('Save loyalty program','احفظ برنامج الولاء'),exact:true})).toBeVisible();
 await page.goto('/?view=reports');await expect(page.getByRole('heading',{name:t('Monthly records on Business','سجل شهري مع باقة الأعمال')})).toBeVisible();
 expect(state.posts.filter(p=>p.path==='/api/reports')).toHaveLength(0);await noOverflow(page);
 state.selectedPlan='business';await page.reload();await expect(page.getByRole('heading',{name:t('Download your records','نزّل سجلاتك')})).toBeVisible();await noOverflow(page);
});

test('package cards describe implemented features and setup requirements without support promises',async({page,t})=>{
 await page.goto('/?view=settings-plan');
 const cards=page.locator('.pricing-card');await expect(cards).toHaveCount(3);
 await expect(cards.nth(0)).toContainText(t('3 team logins + owner','3 حسابات للفريق + صاحب النشاط'));
 await expect(cards.nth(0)).toContainText(t('Guest directory & payment instructions','دليل العملاء وتعليمات الدفع'));
 await expect(cards.nth(0)).not.toContainText(t('Verified-account loyalty','ولاء بحساب عميل'));
 await expect(cards.nth(1)).toContainText(t('Employee assignment, shifts & rotation','تعيين الموظفين، الورديات وترتيب الدور'));
 await expect(cards.nth(2)).toContainText(t('setup required','محتاج إعداد'));
 await expect(cards.nth(2)).not.toContainText('priority support');
 await noOverflow(page);
});
