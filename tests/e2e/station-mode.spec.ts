import {test,expect,noOverflow} from './fixtures';
import {defaultStationConfig} from '../../lib/stations.ts';
import type {Guest} from '../../lib/model.ts';

// Synthetic only: W-01 is at reception with keys handed over, A-001 (fixture ticket) is at Interior.
function seed(state:{workspace:import('../../lib/model.ts').Workspace},sectionId='normal'){
 const now=Date.now();
 state.workspace.business.stations=defaultStationConfig();
 state.workspace.guests=[{id:'guest-reception',number:1,name:'',size:1,status:'waiting',createdAt:now-300000,phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:1,keysHandedOver:true,sectionId} as Guest];
 state.workspace.nextGuest=2;
 state.workspace.tickets[0].stations=[{id:'interior',name:'الداخلي',startedAt:now-60000}];
}
const shot=(name:string)=>`artifacts/station-mode/${name}-${test.info().project.name}.png`;

test('a phone set to a station shows only its cars and moves them on with one button',async({page,t,state})=>{
 state.role='counter';seed(state);await page.goto('/?view=stations');
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 const go=page.locator('.station-go');
 await expect(go).toContainText('W-01');
 await page.screenshot({path:shot('reception'),fullPage:false});
 await go.click();
 await expect.poll(()=>state.workspace.guests[0].status).toBe('in_service');
 const started=state.workspace.tickets.find(x=>x.guestId==='guest-reception')!;
 expect(started.stationId).toBe('interior');
 expect(started.employeeId).toBeUndefined();

 // Interior shows both cars; the station choice is remembered on this phone.
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Interior','الداخلي'))}).click();
 await expect(page.locator('.station-car')).toHaveCount(2);
 await page.reload();
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Interior','الداخلي'));
 await page.getByRole('combobox',{name:t('Who is working here?','مين شغال هنا؟')}).selectOption('worker-two');
 await page.locator('.station-car',{hasText:'A-001'}).click();
 await page.screenshot({path:shot('interior'),fullPage:false});
 await go.click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')?.stationId).toBe('exterior');
 expect(state.workspace.tickets.find(x=>x.id==='ticket-one')!.stations!.find(x=>x.id==='interior')!.by).toBe('worker-two');
 // A mistaken tap can be undone from the dock.
 await page.locator('.station-undo').click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')?.stationId).toBe('interior');
 await noOverflow(page);
});

test('section filter and the last station hand the car to pickup',async({page,t,state})=>{
 state.role='operator';seed(state,'vip');
 Object.assign(state.workspace.tickets[0],{stationId:'exterior'});
 await page.goto('/?view=stations');
 await page.getByRole('combobox',{name:t('Section','القسم')}).selectOption('vip');
 await expect(page.locator('.station-car')).toHaveCount(1);
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Exterior','الخارجي'))}).click();
 await expect(page.locator('.station-car')).toHaveCount(0);
 await page.getByRole('combobox',{name:t('Section','القسم')}).selectOption('');
 await expect(page.locator('.station-go')).toContainText(t('Ready for pickup','جاهزة للتسليم'));
 await page.locator('.station-go').click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('ready');
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Pickup','التسليم'))}).click();
 await page.screenshot({path:shot('pickup'),fullPage:false});
 await page.locator('.station-go').click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('collected');
 await noOverflow(page);
});

test('owners turn station mode on; locations without it keep the old board',async({page,t,state})=>{
 await page.goto('/?view=stations');
 await page.getByRole('button',{name:t('Turn on with Interior and Exterior','شغّله بالداخلي والخارجي')}).click();
 await expect.poll(()=>state.workspace.business.stations?.enabled).toBe(true);
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 await page.goto('/?view=settings-stations');
 await expect(page.getByRole('checkbox',{name:new RegExp(t('Use station mode','شغّل وضع المحطات'))})).toBeChecked();
 await page.screenshot({path:shot('settings'),fullPage:true});
 await noOverflow(page);
});
