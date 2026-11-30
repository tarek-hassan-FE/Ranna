import {test,expect,noOverflow} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';

test('staff service timer excludes time spent waiting for pickup QR intake',async({page,t,state})=>{
 state.role='operator';state.workspace.guests=[];
 Object.assign(state.workspace.tickets[0],{createdAt:Date.now()-90*60000,detailsConfirmedAt:Date.now()-2*60000});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:t('In service','في الخدمة'),exact:false}).click();
 const card=page.locator('#shift-visit-ticket-one');
 // The redesigned card shows the stage and its minutes in the status band.
 await expect(card.locator('.shift-status')).toHaveText(t('In service','في الخدمة'));
 await expect(card.locator('.shift-time')).toHaveText(t('2 min','2 د'));
 await expect(card).not.toContainText(t('Service running long','الخدمة طوّلت'));
 await noOverflow(page);
});

test('waiting vehicle guests see a hedged approximate queue wait before and after key handover',async({page,t,state})=>{
 const id='00000000-0000-4000-8000-000000000093';state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,name:'Synthetic guest',size:1,status:'waiting',createdAt:Date.now(),keysHandedOver:false,phone:'+12025550100',carModel:'Sedan',plate:'TEST'}];
 let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 await page.goto('/?view=guest&id='+id+'&access=synthetic');
 const estimate=page.locator('.wait-estimate');
 for(const keys of [false,true]){
  // WebKit reports an access-control error when a reload interrupts an intercepted ticket poll;
  // let in-flight reads finish first, as journeys.spec.ts does, keeping the strict error check.
  await page.waitForLoadState('networkidle');
  state.workspace.guests[0].keysHandedOver=keys;await page.reload();
  await expect(estimate).toContainText(t('Approximate wait before your turn','انتظار تقريبي قبل دورك'));
  await expect(estimate).toContainText(t('may change it','ممكن يغيّروه'));
 }
 await noOverflow(page);
});
