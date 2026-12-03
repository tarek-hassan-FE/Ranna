import {test,expect,noOverflow,finishSetupAtCounter,openStage} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';

test('staff receives keys from a returning guest without needing the guest phone',async({page,t,state})=>{
 const id='00000000-0000-4000-8000-000000000091';state.role='counter';state.workspace.tickets=[];
 state.workspace.guests=[{id,number:1,name:'Guest',size:1,status:'called',createdAt:Date.now()-120000,phone:'+201012345678',carModel:'Corolla',plate:'ABC123',keysHandedOver:false,queueOrder:1,calledAt:Date.now()-30000,deadlineAt:Date.now()+300000,skipMode:'auto'}];
 await page.goto('/?view=shift');await openStage(page,t,'called');
 const card=page.locator('#shift-visit-'+id),received=card.getByRole('button',{name:t('Keys received','استلمنا المفتاح'),exact:true});
 await expect(card).toContainText(t('Waiting for guest’s keys','مستني العميل يسلّم المفتاح'));
 const question=page.getByRole('alertdialog');
 // Escape, the backdrop and "Go back" all mean no.
 for(const dismiss of [()=>page.keyboard.press('Escape'),()=>page.mouse.click(4,4),()=>question.getByRole('button',{name:t('Go back','رجوع')}).click()]){
  await received.click();await expect(question).toBeVisible();await expect(question).toHaveCSS('direction',t('ltr','rtl'));
  await dismiss();await expect(question).toHaveCount(0);
 }
 expect(state.posts).toHaveLength(0);
 await received.click();await question.getByRole('button',{name:t('Yes, received','أيوه، استلمته')}).click();
 await expect.poll(()=>state.workspace.guests[0].keysHandedOver).toBe(true);
 expect(state.workspace.guests[0].queueOrder).toBe(1);expect(state.workspace.guests[0].deadlineAt).toBeUndefined();
 await expect(received).toHaveCount(0);
 await card.getByRole('button',{name:t('Start → أحمد','ابدأ ← أحمد'),exact:true}).click();
 await expect.poll(()=>state.workspace.guests[0].status).toBe('in_service');await noOverflow(page);
});

test('generic waiting guests see queue stages and never see car keys or an arrival deadline',async({page,t,state})=>{
 state.workspace.business.type='generic';state.workspace.business.loyalty=false;
 const id='00000000-0000-4000-8000-000000000092';state.workspace.guests=[{id,number:2,name:'Guest',size:1,status:'waiting',createdAt:Date.now()}];let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 for(const status of ['waiting','called','seated'] as const){
  state.workspace.guests[0].status=status;await page.goto('/?view=guest&id='+id+'&access=synthetic');
  await expect(page.locator('.guest-status-hero h1')).toHaveText(status==='waiting'?t('Your place is saved','دورك محفوظ'):status==='called'?t('It’s your turn','الدور عليك دلوقتي'):t('All done. See you next time!','خلصت زيارتك. نشوفك قريب!'));
  await expect(page.locator('.guest-keys')).toHaveCount(0);await expect(page.locator('.guest-journey li')).toHaveCount(status==='seated'?0:3);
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
  await expect(page.locator('.guest-journey li')).toHaveCount(status==='collected'?0:4);await expect(page.locator('.guest-keys')).toHaveCount(0);await noOverflow(page);
 }
});


test('self-run setup with counter prices opens branch check-in and QR actions', async ({page,t,state}) => {
 state.branches=[{id:'00000000-0000-4000-8000-000000000021',name:'Egypt'}];
 Object.assign(state.workspace.business,{configured:false,name:'Your business',nameAr:'نشاطك',branch:'Egypt',joinEnabled:undefined});
 await page.goto('/?view=overview');
 const setup=page.locator('.onboarding-content');
 // f579fd9 (PR #106) opens setup on a welcome screen before the name step.
 await setup.getByRole('button',{name:t('Start setup','ابدأ الإعداد'),exact:true}).click();
 const name=setup.getByLabel(t('Display name','الاسم اللي هيظهر للعملاء'),{exact:true});
 await expect(name).toBeVisible();
 await setup.locator('.onboarding-next').click();
 expect(state.posts).toHaveLength(0);
 await name.fill('بلو باي');
 await expect(setup.locator('.onboarding-preview')).toContainText('بلو باي');
 await setup.locator('.onboarding-next').click();
 const branch=setup.getByLabel(t('Branch name','اسم الفرع'),{exact:true});
 await expect(branch).toBeVisible();
 expect(state.workspace.business.name).toBe('Your business');
 await page.reload();
 await expect(branch).toBeVisible();
 await setup.locator('.onboarding-back').click();
 await expect(name).toHaveValue('بلو باي');
 await setup.locator('.onboarding-next').click();
 await branch.fill('Maadi');
 state.failNext='/api/workspace';
 await setup.locator('.onboarding-next').click();
 await expect(setup.getByRole('alert')).toBeVisible();
 await expect(branch).toHaveValue('Maadi');
 await noOverflow(page);
 await setup.locator('.onboarding-next').click();
 await finishSetupAtCounter(page,t);
 await expect(page.locator(".page-heading")).toContainText("Maadi");
 expect(state.workspace.business).toMatchObject({configured:true,joinEnabled:true,returnEnabled:false,name:'بلو باي',nameAr:'',branch:'Maadi'});
 const branchId = state.branches[0].id;
 await page.goto(`/?view=reception&branch=${branchId}`);
 await expect(page.getByRole("heading",{name:t("Entrance check-in QR","كود التسجيل عند المدخل")})).toBeVisible();
 await page.goto(`/?view=shift&id=check-in&branch=${branchId}`);
 await expect(page.locator('#shift-intake')).toBeVisible();
});

// f579fd9 (PR #106) moved team assignment to Settings and replaced the review and "Ready for your
// first car" screens with a single Finish setup step, so setup no longer creates reception staff.
test('first-day setup provisions one priced wash and the reviewed policy, including retry', async ({page,t,state}) => {
 const primary="00000000-0000-4000-8000-000000000021";
 state.branches=[{id:primary,name:"Cairo"}];
 state.workspace.business.configured=false;
 let policyAttempts=0;
 await page.route("**/api/place-policy",async route=>{
  if (++policyAttempts === 1) return route.fulfill({status:503,json:{error:"Try publishing again"}});
  const input=route.request().postDataJSON();
  state.workspace.business.placePolicy={...input,version:crypto.randomUUID()};
  await route.fulfill({json:{policy:state.workspace.business.placePolicy}});
 });
 await page.goto("/?view=overview");
 const setup=page.locator(".onboarding-content");
 const next=setup.locator(".onboarding-next");
 const title=setup.getByRole("heading",{level:1});
 await expect(title).toHaveText(t("Which branch are you setting up?","بتجهّز أنهي فرع؟"));
 await next.click();
 await expect(title).toHaveText(t("Where should customers collect?","العملاء يستلموا منين؟"));
 await setup.getByRole("radio",{name:t("Reception","الاستقبال"),exact:true}).check();
 await next.click();
 await setup.getByRole("radio",{name:new RegExp(t("In Ranna","في رنّة"))}).check();
 await next.click();
 await setup.locator('[name=serviceName]').fill("Exterior wash");
 await next.click();
 await setup.locator('[name=servicePrice]').fill("١٥٠٫٥٠");
 await next.click();
 await expect(title).toHaveText(t("Do customers need to accept a center policy before check-in?","هل العميل لازم يأكّد إنه قرأ سياسة المركز قبل التسجيل؟"));
 // Saved progress survives a reload.
 await page.reload();
 await expect(title).toHaveText(t("Do customers need to accept a center policy before check-in?","هل العميل لازم يأكّد إنه قرأ سياسة المركز قبل التسجيل؟"));
 await setup.getByRole("radio",{name:new RegExp(t("Yes, show our policy","أيوه، اعرض سياسة المركز"))}).check();
 await next.click();
 await setup.locator('[name=policyText]').fill("يرجى تسليم المفتاح للاستقبال.");
 await next.click();
 await expect(title).toHaveText(t("How long does service usually take?","الخدمة عندك بتاخد وقت قد إيه؟"));
 await next.click();
 await setup.getByLabel(t("Payment instructions","تعليمات الدفع"),{exact:true}).fill("Pay in cash at reception.");
 expect(state.workspace.business.configured).toBe(false);
 expect(state.workspace.business.services).toBeUndefined();
 const finish=setup.getByRole("button",{name:t("Finish setup","خلّص الإعداد"),exact:true});
 await finish.click();
 await expect(setup.getByRole("alert")).toContainText("Try publishing again");
 expect(state.workspace.business.configured).toBe(false);
 await finish.click();
 await expect(page.getByRole("heading",{name:t("You’re all set","كله جاهز")})).toBeVisible();
 // Retrying after the policy failure must not create the wash twice.
 expect(state.workspace.business.services?.items).toHaveLength(1);
 expect(state.workspace.business.services?.items[0].price).toBe(15050);
 expect(state.workspace.business.placePolicy?.ar).toBe("يرجى تسليم المفتاح للاستقبال.");
 expect(state.workspace.business.configured).toBe(true);
 expect(state.members).toHaveLength(0);
 expect(state.posts.filter(post=>post.path==="/api/staff")).toHaveLength(0);
 await noOverflow(page);
});
