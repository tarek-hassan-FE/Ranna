import {test,expect,noOverflow} from './fixtures';
import {selectServices} from '../../lib/service-packages';
const items=[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash' as const,price:15025,active:true},{id:'00000000-0000-4000-8000-000000000012',title:'Interior detail',icon:'interior' as const,price:25000,active:true}];
const created=(state:any)=>state.posts.map((p:any)=>p.body.command).filter((c:any)=>c?.action==='guest.create');

test('a returning number fills in the guest and their car, so reception checks in with one tap',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 state.lookup={name:'Mona',visits:3,cars:[{carModel:'Kia Cerato',plate:'ABC123'},{carModel:'BMW X5',plate:'XYZ9'}]};
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await expect(intake.locator('[name=phone]')).toBeFocused();
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.getByText(t('Returning guest · 3 visits','عميل راجع · 3 زيارات'))).toBeVisible();
 await expect(intake.locator('.quick-register > form [name=name]')).toHaveValue('Mona');
 await expect(intake.locator('[name=plate]')).toHaveValue('ABC123');
 // A second known car is one tap away.
 await intake.getByRole('button',{name:/XYZ9/}).click();
 await expect(intake.locator('[name=plate]')).toHaveValue('XYZ9');
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({name:'Mona',phone:'+201012345678',plate:'XYZ9',carModel:'BMW X5'});
});

test('a new number shows as new; missing car details are flagged on the plate field',async({page,t,state})=>{
 state.workspace.tickets=[];state.workspace.guests=[];
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await intake.locator('[name=phone]').fill('01011112222');
 await expect(intake.getByText(t('New guest','عميل جديد'))).toBeVisible();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(intake.getByRole('alert')).toBeVisible();
 await expect(intake.locator('[name=plate]')).toBeFocused();
 expect(created(state)).toHaveLength(0);
});

test('same-as-last-time services, popular bundles and the section are single taps',async({page,t,state})=>{
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items},
  stations:{enabled:true,sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}],stations:[{id:'interior',ar:'الداخلي',en:'Interior'}],routes:{}}});
 const both=selectServices(state.workspace.business,{revision:1,ids:items.map(i=>i.id),note:''});
 const now=Date.now();
 state.workspace.tickets=[];
 state.workspace.guests=[
  {id:'00000000-0000-4000-8000-0000000000b1',number:1,size:1,name:'Mona',status:'completed',createdAt:now-86_400_000,phone:'+201012345678',carModel:'Kia Cerato',plate:'ABC123',services:selectServices(state.workspace.business,{revision:1,ids:[items[0].id],note:''}),sectionId:'vip'},
  {id:'00000000-0000-4000-8000-0000000000b2',number:2,size:1,name:'A',status:'completed',createdAt:now-2*86_400_000,phone:'+201000000001',plate:'P1',services:both},
  {id:'00000000-0000-4000-8000-0000000000b3',number:3,size:1,name:'B',status:'completed',createdAt:now-3*86_400_000,phone:'+201000000002',plate:'P2',services:both},
 ];state.workspace.nextGuest=4;
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await intake.locator('[name=phone]').fill('01012345678');
 await expect(intake.locator('[name=plate]')).toHaveValue('ABC123');
 await expect(intake.getByRole('button',{name:'VIP',exact:true})).toHaveAttribute('aria-pressed','true');
 const repeat=intake.getByRole('button',{name:new RegExp(t('Same as last time','زي آخر مرة'))});
 await repeat.click();await expect(repeat).toHaveAttribute('aria-pressed','true');
 await expect(intake.getByRole('checkbox',{name:/Exterior wash/})).toBeChecked();
 const bundle=intake.getByRole('button',{name:'Exterior wash + Interior detail'});
 await bundle.click();await expect(intake.getByRole('checkbox',{name:/Interior detail/})).toBeChecked();
 await intake.getByRole('button',{name:t('Normal','عادي'),exact:true}).click();
 await noOverflow(page);
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(created(state)[0]).toMatchObject({sectionId:'normal',services:{ids:items.map(i=>i.id)}});
});
