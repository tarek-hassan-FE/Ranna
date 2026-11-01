import {test,expect,noOverflow} from './fixtures';
import type {Guest} from '../../lib/model.ts';
// Synthetic visits: W-01 waiting (next), W-02 called with an expired allowance,
// plus the fixture's legacy in-service ticket A-001.
function seed(state:{workspace:import('../../lib/model.ts').Workspace}){
 const now=Date.now(),guest=(g:Partial<Guest>&Pick<Guest,'id'|'number'|'status'>):Guest=>({name:'',size:1,createdAt:now-600000,...g});
 state.workspace.guests=[
  guest({id:'guest-called',number:2,status:'called',phone:'+201198765432',carModel:'Hyundai Elantra',plate:'XYZ789',queueOrder:1,calledAt:now-600000,deadlineAt:now-60000,skipMode:'manual'}),
  guest({id:'guest-waiting',number:1,status:'waiting',phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:2}),
 ];state.workspace.nextGuest=3;
}
test('operator finds a vehicle, sees its status and does the next step from one screen',async({page,t,state})=>{
 state.role='operator';seed(state);await page.goto('/?view=shift');
 const tabs=page.getByRole('tablist',{name:t('Visit status','حالة الزيارة')});
 await expect(tabs.getByRole('tab',{name:new RegExp(t('Waiting','مستني'))})).toContainText('1');
 await expect(tabs.getByRole('tab',{name:new RegExp(t('Called','اتنادى'))})).toContainText('1');
 // Search spans every stage by plate, phone (Arabic digits) or ticket number.
 const search=page.getByRole('searchbox',{name:t('Find a visit','دوّر على زيارة')});
 await search.fill('abc 123');await expect(page.locator('.shift-card')).toHaveCount(1);await expect(page.locator('.shift-card')).toContainText('A-001');
 await search.fill('٠١٠٥٥٥');await expect(page.locator('.shift-card')).toContainText('W-01');
 await search.fill('w2');await expect(page.locator('.shift-card')).toContainText('XYZ789');
 await page.getByRole('button',{name:t('Clear search','امسح البحث')}).click();
 // Needs attention jumps to the called visit with the expired allowance.
 const strip=page.getByRole('region',{name:t('Needs attention','محتاج متابعة')});
 await strip.getByRole('button',{name:/W-02/}).click();
 await expect(tabs.getByRole('tab',{name:new RegExp(t('Called','اتنادى'))})).toHaveAttribute('aria-selected','true');
 const called=page.locator('#shift-visit-guest-called');await expect(called).toBeFocused();
 await expect(called).toContainText(t('Arrival allowance expired','مهلة الوصول خلصت'));
 // Roster exists and nobody is assigned: the operator sees the queue-ordered dropdown.
 await expect(called).toContainText(t('Awaiting manager assignment','مستني تعيين المدير'));
 await expect(called.getByRole('combobox',{name:t('Employee in rotation order','الموظف حسب ترتيب الدور')})).toBeVisible();
 await called.getByRole('button',{name:t('Assign to this car/order','عيّن للعربية / الطلب')}).click();
 await expect.poll(()=>state.workspace.guests.find(g=>g.id==='guest-called')?.employeeId).toBe('worker-one');
 await expect(called).toContainText(t('Assigned: ','الموظف: ')+'أحمد');
 await called.getByRole('button',{name:t('Start service','ابدأ الخدمة'),exact:true}).click();
 await expect.poll(()=>state.workspace.guests.find(g=>g.id==='guest-called')?.status).toBe('in_service');
 // Selected tab survives a reload.
 await page.reload();await expect(tabs.getByRole('tab',{name:new RegExp(t('Called','اتنادى'))})).toHaveAttribute('aria-selected','true');
 await noOverflow(page);
});
test('handover shows the vehicle identity first and keeps acknowledgement separate from arrival',async({page,t,state})=>{
 state.role='operator';Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:Date.now()-60000,acknowledgedAt:Date.now()-30000});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:new RegExp(t('Ready','جاهزة'))}).click();
 const card=page.locator('.shift-card').first();
 await expect(card).toContainText(t('Customer saw the alert. Arrival is not confirmed.','العميل شاف التنبيه. الوصول لسه مش مؤكد.'));
 await card.getByRole('button',{name:t('Hand over','سلّم العربية'),exact:true}).click();expect(state.posts).toHaveLength(0);
 const confirm=card.getByRole('group',{name:t('Confirm handover','تأكيد التسليم')});
 await expect(confirm).toContainText('ABC123');await expect(confirm).toContainText('Toyota Corolla');await expect(confirm).toContainText('…5678');
 await confirm.getByRole('button',{name:t('Confirm handover','أكّد التسليم'),exact:true}).click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('collected');await noOverflow(page);
});
test('service-only staff cannot assign; reception-only staff see status without actions',async({page,t,state})=>{
 seed(state);state.role='counter';await page.goto('/?view=shift');await page.getByRole('tab',{name:new RegExp(t('Called','اتنادى'))}).click();
 const called=page.locator('#shift-visit-guest-called');await expect(called.locator('.shift-waiting-note')).toHaveText(t('Awaiting manager assignment','مستني تعيين المدير'));
 await expect(called.getByRole('combobox',{name:t('Employee in rotation order','الموظف حسب ترتيب الدور')})).toHaveCount(0);
 state.role='cashier';await page.reload();await page.getByRole('tab',{name:new RegExp(t('Waiting','مستني'))}).click();
 await expect(page.locator('#shift-visit-guest-waiting .shift-primary')).toHaveCount(0);await noOverflow(page);
});
