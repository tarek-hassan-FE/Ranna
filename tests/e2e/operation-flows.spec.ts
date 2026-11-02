import {test,expect,noOverflow} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';

test('staff receives keys from a returning guest without needing the guest phone',async({page,t,state})=>{
 const id='00000000-0000-4000-8000-000000000091';state.role='counter';state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,name:'Guest',size:1,status:'called',createdAt:Date.now()-120000,phone:'+201012345678',carModel:'Corolla',plate:'ABC123',keysHandedOver:false,queueOrder:1,calledAt:Date.now()-30000,deadlineAt:Date.now()+300000,skipMode:'auto'}];
 await page.goto('/?view=shift');await page.getByRole('tab',{name:new RegExp(t('Called','اتنادى'))}).click();
 const card=page.locator('#shift-visit-'+id),received=card.getByRole('button',{name:t('Keys received','استلمنا المفتاح'),exact:true});
 await expect(card).toContainText(t('Waiting for the guest to return and hand over their keys','مستني العميل يرجع ويسلّم المفتاح'));
 page.once('dialog',dialog=>dialog.dismiss());await received.click();expect(state.posts).toHaveLength(0);
 page.once('dialog',dialog=>dialog.accept());await received.click();
 await expect.poll(()=>state.workspace.guests[0].keysHandedOver).toBe(true);
 expect(state.workspace.guests[0].queueOrder).toBe(1);expect(state.workspace.guests[0].deadlineAt).toBeUndefined();
 await expect(received).toHaveCount(0);
 await card.getByRole('button',{name:t('Start service → أحمد','ابدأ الخدمة ← أحمد'),exact:true}).click();
 await expect.poll(()=>state.workspace.guests[0].status).toBe('in_service');await noOverflow(page);
});

test('generic waiting guests see queue stages and never see car keys or an arrival deadline',async({page,t,state})=>{
 state.workspace.business.type='generic';state.workspace.business.loyalty=false;
 const id='00000000-0000-4000-8000-000000000092';state.workspace.guests=[{id,number:2,name:'Guest',size:1,status:'waiting',createdAt:Date.now()}];let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 for(const status of ['waiting','called','seated'] as const){
  state.workspace.guests[0].status=status;await page.goto('/?view=guest&id='+id+'&access=synthetic');
  await expect(page.locator('.guest-status-hero h1')).toHaveText(status==='waiting'?t('Your place is saved','دورك محفوظ'):status==='called'?t('It’s your turn','الدور عليك دلوقتي'):t('All done. See you next time!','خلصت زيارتك. نشوفك قريب!'));
  await expect(page.locator('.guest-keys')).toHaveCount(0);await expect(page.locator('.guest-journey li')).toHaveCount(3);
  await expect(page.locator('.guest-status-hero')).not.toContainText(t('vehicle','العربية'));
  if(status==='called')await expect(page.locator('.guest-status-hero')).toContainText(t('Please go to the service desk','اتوجّه لمكتب الخدمة'));
  await noOverflow(page);
 }
});

test('generic pickup tickets describe orders through preparing, ready and collection',async({page,t,state})=>{
 state.workspace.business.type='generic';state.workspace.business.loyalty=false;
 Object.assign(state.workspace.tickets[0],{phone:undefined,plate:undefined,carModel:undefined});
 for(const status of ['preparing','ready','collected'] as const){
  Object.assign(state.workspace.tickets[0],{status,readyAt:status==='ready'?Date.now():undefined});
  await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
  await expect(page.locator('.guest-status-hero h1')).toHaveText(status==='preparing'?t('We’re preparing your order','بنجهّز طلبك'):status==='ready'?t('Your order is ready','طلبك جاهز للاستلام'):t('All done. See you next time!','خلصت زيارتك. نشوفك قريب!'));
  await expect(page.locator('.guest-journey li')).toHaveCount(4);await expect(page.locator('.guest-keys')).toHaveCount(0);await noOverflow(page);
 }
});

test('vehicle setup keeps the queue available and explains independent QR and direct ticket controls',async({page,t,state})=>{
 state.workspace.business.configured=false;state.workspace.business.onboarding={step:2,waitlist:false,joinEnabled:false,completed:false};
 await page.goto('/?view=overview');
 await expect(page.locator('.onboarding-content')).toContainText(t('Private tickets for every visit','تذكرة خاصة لكل زيارة'));
 await expect(page.locator('.onboarding-content')).not.toContainText(t('Check-in is always available','الاستقبال متاح دايمًا'));
 await page.locator('.onboarding-next').click();
 await expect(page.getByRole('heading',{name:t('How should guests check in?','العملاء يسجّلوا إزاي؟')})).toBeVisible();
 await expect(page.locator('.onboarding-content')).toContainText(t('The internal queue stays available','طابور الانتظار الداخلي متاح'));
 const qr=page.getByRole('checkbox');await expect(qr).toHaveCount(1);await expect(qr).toBeEnabled();await qr.check();await page.locator('.onboarding-next').click();
 await expect.poll(()=>state.workspace.business.onboarding?.joinEnabled).toBe(true);expect(state.workspace.business.onboarding?.waitlist).toBe(true);
 await page.reload();await page.locator('.onboarding-back').click();await expect(page.getByRole('checkbox')).toBeChecked();await noOverflow(page);
});
