import {test,expect,noOverflow,openStage} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';

test('the guest ticket counts up from the start of the service, without an estimate',async({page,t,state},info)=>{
 await page.clock.install();Object.assign(state.workspace.tickets[0],{createdAt:Date.now()-12*60000,detailsConfirmedAt:undefined,phone:'+201012345678'});
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic-capability');
 if(info.project.name==='chromium-en-desktop')await page.setViewportSize({width:1440,height:900});
 const elapsed=page.locator('.guest-elapsed');await expect(elapsed).toHaveText(t('Started 12 min ago','بقالها 12 دقيقة'));
 await expect(page.locator('.wait-estimate')).toHaveCount(0);await noOverflow(page);
 await page.screenshot({animations:'disabled',path:`artifacts/elapsed-time/guest-${info.project.name}.png`});
 await page.clock.runFor(60000);await expect(elapsed).toHaveText(t('Started 13 min ago','بقالها 13 دقيقة'));
});
test('staff service timer excludes time spent waiting for pickup QR intake',async({page,t,state})=>{
 state.role='operator';state.workspace.guests=[];
 Object.assign(state.workspace.tickets[0],{createdAt:Date.now()-90*60000,detailsConfirmedAt:Date.now()-2*60000});
 await page.goto('/?view=shift');await openStage(page,t,'in_service');
 const card=page.locator('#shift-visit-ticket-one');
 // The redesigned card shows the stage and its minutes in the status band.
 await expect(card.locator('.shift-status')).toHaveText(t('In service','في الخدمة'));
 await expect(card.locator('.shift-time')).toHaveText(t('Started 2 min ago','بقالها دقيقتين'));
 await page.screenshot({animations:'disabled',path:`artifacts/elapsed-time/staff-${test.info().project.name}.png`});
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
  await expect(estimate).toContainText(t('Approx. wait','انتظار تقريبي'));
  await expect(page.locator('.guest-stats-note')).toContainText(t('it can change','ممكن يتغيّر'));
 }
 await noOverflow(page);
});
