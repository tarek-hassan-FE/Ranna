import {test,expect,noOverflow} from './fixtures';
import type {Guest} from '../../lib/model.ts';
// Synthetic roster from the fixture: أحمد (worker-one) and منى (worker-two); ticket-one is in service.
const cairoTime=(offsetMinutes:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(Date.now()+offsetMinutes*60000);

test("today's team strip shows who is free and toggles a break in one tap",async({page,t,state})=>{
 state.role='operator';await page.goto('/?view=shift');
 await page.getByText(t("Team availability","حالة الفريق"),{exact:true}).click();
 const strip=page.getByRole('region',{name:t("Today's team",'فريق النهارده')});
 await expect(strip).toContainText(t('2/2 free','2/2 فاضي'));
 await strip.getByRole('button',{name:/أحمد/}).click();
 await expect.poll(()=>state.workspace.employees!.find(e=>e.id==='worker-one')!.availability).toBe('break');
 await expect(strip.getByRole('button',{name:/أحمد/})).toContainText(t('Break','استراحة'));
 expect(state.posts.at(-1)!.body.command).toEqual({action:'employee.status',id:'worker-one',availability:'break'});
 await noOverflow(page);
});

test('handover banner suggests the shift that started and the manager confirms or snoozes it',async({page,t,state})=>{
 const morning={id:'00000000-0000-4000-8000-0000000000b1',name:'Morning',start:cairoTime(-600),end:cairoTime(-120)};
 const current={id:'00000000-0000-4000-8000-0000000000b2',name:'Evening',start:cairoTime(-30),end:cairoTime(180)};
 state.workspace.shifts=[morning,current];state.workspace.business.rotation={mode:'round_robin',shiftId:morning.id};
 state.workspace.employees![0].shiftIds=[morning.id];state.workspace.employees![1].shiftIds=[current.id];
 await page.goto('/?view=shift');
 const banner=page.getByRole('status',{name:t('Shift change','تغيير الوردية')});
 await expect(banner).toContainText(t('Arriving: ','جايين: ')+'منى');await expect(banner).toContainText(t('Leaving: ','ماشيين: ')+'أحمد');
 await banner.getByRole('button',{name:t('Not now','مش دلوقتي')}).click();await expect(banner).toHaveCount(0);
 // Wait for the board to load after each reload so no workspace read is cut off by the next navigation.
 const team=page.getByRole('region',{name:t("Today's team",'فريق النهارده')});
 await page.reload();await page.getByText(t("Team availability","حالة الفريق"),{exact:true}).click();await expect(team).toBeVisible();await expect(page.locator('.handover-banner')).toHaveCount(0);
 await page.evaluate(()=>sessionStorage.clear());await page.reload();await page.getByText(t("Team availability","حالة الفريق"),{exact:true}).click();await expect(team).toBeVisible();
 await page.getByRole('button',{name:t('Start Evening','ابدأ Evening'),exact:true}).click();
 await expect.poll(()=>state.workspace.business.rotation?.shiftId).toBe(current.id);
 await expect(page.locator('.handover-banner')).toHaveCount(0);await noOverflow(page);
});

test('a linked worker filters to their own cars',async({page,t,state})=>{
 state.role='counter';state.self={memberId:'00000000-0000-4000-8000-0000000000c1',employeeId:'worker-two'};
 state.workspace.employees![1].memberId=state.self.memberId;state.workspace.tickets[0].employeeId='worker-one';
 const g:Guest={id:'guest-mine',number:1,status:'in_service',name:'',size:1,createdAt:Date.now()-60000,phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',employeeId:'worker-two',ticketId:'ticket-mine'};
 state.workspace.guests=[g];state.workspace.tickets.push({...state.workspace.tickets[0],id:'ticket-mine',number:2,guestId:g.id,employeeId:'worker-two',plate:'KIA111',carModel:'Kia Rio',phone:g.phone});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:new RegExp(t('In service','في الخدمة'))}).click();
 await expect(page.locator('.shift-card')).toHaveCount(2);
 await page.getByLabel(t('Only my cars','عربياتي بس')).check();
 await expect(page.locator('.shift-card')).toHaveCount(1);await expect(page.locator('.shift-card')).toContainText('KIA111');
 await expect(page.getByRole('region',{name:t("Today's team",'فريق النهارده')}).getByRole('button',{name:/منى/})).toContainText(t(' (you)',' (إنت)'));
});

test('owner adds a person once: login, rotation worker and link in one flow',async({page,t,state})=>{
 // f579fd9 (PR #106) replaced the team tabs with a sequential team setup guide.
 await page.goto('/?view=settings-team&id=team-setup');
 const guide=page.getByRole('list',{name:t('Team setup progress','تقدّم إعداد الفريق')});
 await expect(guide.getByRole('listitem').filter({hasText:t('People & logins','الناس والحسابات')})).toHaveAttribute('aria-current','step');
 await expect(page.locator('.staff-seats')).toContainText(t('0 of 25','0 من 25'));
 await page.getByLabel(t('Also add to the car rotation as (optional)','ضيفه كمان لدور العربيات باسم (اختياري)')).fill('Karim');
 await page.getByLabel(t('Team email','إيميل الموظف'),{exact:true}).fill('karim@example.test');
 await page.locator('.role-select summary').click();await page.getByRole('checkbox',{name:t('Service team','فريق الخدمة'),exact:true}).check();
 await page.getByRole('button',{name:t('Save access','احفظ الصلاحية'),exact:true}).click();
 await expect.poll(()=>state.workspace.employees!.find(e=>e.name==='Karim')?.memberId).toBe(state.members[0].id);
 await expect(page.locator('.staff-list')).toContainText(t('Worker: Karim','الموظف: Karim'));
 await expect(page.locator('.staff-list')).toContainText(t('Not signed in yet','لسه ما سجّلش دخول'));
 await page.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();
 await expect(page).toHaveURL(/view=settings-shifts/);
 await expect(guide.getByRole('listitem').filter({hasText:t('Workers & shifts','الموظفين والورديات')})).toHaveAttribute('aria-current','step');await noOverflow(page);
});
