import {test,expect,noOverflow} from './fixtures';
test('role text labels toggle every permission without closing or crashing',async({page,t,state})=>{
 state.roles[0].name=t('Custom front desk','دور استقبال مخصص');
 await page.goto('/?view=settings-team');
 const picker=page.locator('.role-select'),summary=picker.locator('summary');await summary.click();
 for(const role of state.roles.map(r=>r.id)){
  const input=picker.locator(`input[value="${role}"]`),label=picker.locator('label').filter({has:page.locator(`input[value="${role}"]`)});
  await label.click({position:{x:Math.max(45,(await label.boundingBox())!.width/2),y:22}});
  await expect(input).toBeChecked();await expect(picker).toHaveAttribute('open','');
 }
 await expect(summary).toContainText(state.roles[0].name);
 await page.getByLabel(t('Team email','إيميل الموظف'),{exact:true}).fill('staff@example.test');
 await page.getByRole('button',{name:t('Save access','احفظ الصلاحية'),exact:true}).click();
 await expect.poll(()=>state.posts.filter(p=>p.path==='/api/staff').length).toBe(1);
 expect(state.posts.find(p=>p.path==='/api/staff')!.body.roles).toEqual(state.roles.map(r=>r.id));
 await expect(page.getByText('staff@example.test',{exact:true})).toBeVisible();await summary.click();
 await expect(picker.locator('input:checked')).toHaveCount(0);await noOverflow(page);
});
test('role picker supports checkbox clicks, keyboard, Escape, Tab and outside focus',async({page,t})=>{
 await page.goto('/?view=settings-team');const picker=page.locator('.role-select'),summary=picker.locator('summary');
 await summary.click();const first=picker.locator('input').first();await first.check();await expect(first).toBeChecked();
 await first.focus();await first.press('Space');await expect(first).not.toBeChecked();await first.press('Space');
 await first.press('Escape');await expect(picker).not.toHaveAttribute('open');await expect(summary).toBeFocused();
 await summary.press('Enter');await picker.locator('input').last().focus();await page.keyboard.press('Tab');await expect(picker).not.toHaveAttribute('open');await expect(page.getByRole('button',{name:t('Save access','احفظ الصلاحية'),exact:true})).toBeFocused();
 await summary.click();await page.getByLabel(t('Team email','إيميل الموظف'),{exact:true}).click();await expect(picker).not.toHaveAttribute('open');
});
test('team save validates roles, recovers after API failure and keeps selections',async({page,t,state})=>{
 await page.goto('/?view=settings-team');await page.getByLabel(t('Team email','إيميل الموظف'),{exact:true}).fill('staff@example.test');
 const save=page.getByRole('button',{name:t('Save access','احفظ الصلاحية'),exact:true});await save.click();
 await expect(page.locator('.staff-access-panel').getByRole('alert')).toContainText(t('Choose at least one role.','اختار دور واحد على الأقل.'));expect(state.posts).toHaveLength(0);
 await page.locator('.role-select summary').click();await page.getByRole('checkbox',{name:t('Check-in','الاستقبال'),exact:true}).check();
 state.failNext='/api/staff';await save.click();await expect(page.locator('.staff-access-panel').getByRole('alert')).toContainText('Synthetic retryable failure');
 await page.locator('.role-select summary').click();await expect(page.getByRole('checkbox',{name:t('Check-in','الاستقبال'),exact:true})).toBeChecked();await save.click();
 await expect(page.locator('.staff-access-panel').getByRole('status')).toContainText(t('Access saved.','الصلاحية اتحفظت.'));await expect(save).toBeEnabled();
});
