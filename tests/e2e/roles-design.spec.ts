import {test,expect,noOverflow, finishSetupAtCounter } from './fixtures';
test('roles editor selects access groups, preserves failed edits and updates a saved role',async({page,t,state},info)=>{
 await page.goto('/?view=settings-roles');
 await expect(page.locator('.roles-card')).toHaveCount(3);
 await page.getByRole('button',{name:t('New role','دور جديد'),exact:true}).click();
 await page.getByLabel(t('Role name','اسم الدور'),{exact:true}).fill('Evening team');
 const save=page.getByRole('button',{name:t('Save role','احفظ الدور'),exact:true});
 await save.click();await expect(page.locator('.roles-error')).toBeVisible();
 await page.locator('.roles-permission').nth(0).click();await page.locator('.roles-permission').nth(1).click();
 state.failNext='/api/roles';await save.click();await expect(page.locator('.roles-error')).toContainText('Synthetic retryable failure');
 await expect(page.locator('.roles-permission input:checked')).toHaveCount(2);await save.click();
 await expect(page.locator('.roles-card')).toHaveCount(4);
 const card=page.locator('.roles-card').filter({has:page.getByRole('heading',{name:'Evening team',exact:true})});
 await card.getByRole('button',{name:t('Edit','تعديل'),exact:true}).click();
 await page.getByLabel(t('Role name','اسم الدور'),{exact:true}).fill('Evening reception');
 await page.locator('.roles-permission').nth(1).click();await save.click();
 expect(state.roles.find(r=>r.name==='Evening reception')?.permissions).toEqual(['cashier']);
 await noOverflow(page);await page.screenshot({path:info.outputPath('roles.png'),fullPage:true});
});

test('finishing legacy setup preserves existing roles without assigning or creating staff',async({page,t,state})=>{
 state.workspace.business.configured=false;
 state.workspace.business.onboarding={step:6,waitlist:true,completed:false,rolePresets:['reception','service']};
 const roles=structuredClone(state.roles);
 await page.goto('/?view=overview');
 await expect(page.getByRole('heading',{name:t('Which branch are you setting up?','بتجهّز أنهي فرع؟')})).toBeVisible();
 await page.locator('.onboarding-next').click();
 await finishSetupAtCounter(page,t);
 await expect(page.locator('.app-shell')).toBeVisible();
 expect(state.roles).toEqual(roles);
 expect(state.members).toHaveLength(0);
 expect(state.posts.filter(p=>p.path==='/api/roles')).toHaveLength(0);
});
