import {test,expect,noOverflow} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';

test('staff service timer excludes time spent waiting for pickup QR intake',async({page,t,state})=>{
 state.role='operator';state.workspace.guests=[];
 Object.assign(state.workspace.tickets[0],{createdAt:Date.now()-90*60000,detailsConfirmedAt:Date.now()-2*60000});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:t('In service','في الخدمة'),exact:false}).click();
 const card=page.locator('#shift-visit-ticket-one');
 await expect(card).toContainText(t('In service 2 min','في الخدمة من 2 د'));
 await expect(card).not.toContainText(t('Service running long','الخدمة طوّلت'));
 await noOverflow(page);
});

test('guest sees confirmation instead of a false numeric wait until keys are handed over',async({page,t,state})=>{
 const id='00000000-0000-4000-8000-000000000093';state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,name:'Synthetic guest',size:1,status:'waiting',createdAt:Date.now(),keysHandedOver:false,phone:'+12025550100',carModel:'Sedan',plate:'TEST'}];
 let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 await page.goto('/?view=guest&id='+id+'&access=synthetic');
 await expect(page.locator('.wait-estimate')).toHaveText(t('Reception will confirm your expected wait.','الاستقبال هيأكد لك وقت الانتظار المتوقع.'));
 state.workspace.guests[0].keysHandedOver=true;await page.reload();
 await expect(page.locator('.wait-estimate')).toContainText(t('Estimated service start','بداية الخدمة تقريبًا'));
 await noOverflow(page);
});
