import {test,expect,noOverflow} from './fixtures';
import type {Guest} from '../../lib/model.ts';

// Synthetic visits: W-01 waiting, W-02 called with an expired allowance, plus the fixture's in-service ticket A-001.
function seed(state:{workspace:import('../../lib/model.ts').Workspace}){
 const now=Date.now(),guest=(g:Partial<Guest>&Pick<Guest,'id'|'number'|'status'>):Guest=>({name:'',size:1,createdAt:now-600000,...g});
 state.workspace.guests=[
  guest({id:'guest-called',number:2,status:'called',phone:'+201198765432',carModel:'Hyundai Elantra',plate:'XYZ789',queueOrder:1,calledAt:now-600000,deadlineAt:now-60000,skipMode:'manual'}),
  guest({id:'guest-waiting',number:1,status:'waiting',phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:2}),
 ];state.workspace.nextGuest=3;
}

test('the overview leads with three live numbers: waiting (with called), in service and ready',async({page,t,state})=>{
 seed(state);await page.goto('/?view=overview');
 const now=page.getByRole('region',{name:t('Branch right now','الفرع دلوقتي')});
 const tiles=now.getByRole('button');
 await expect(tiles).toHaveCount(3);
 await expect(tiles.nth(0)).toHaveText(new RegExp('^'+t('Waiting','مستنيين')+'\\s*2$'));
 await expect(tiles.nth(1)).toHaveText(new RegExp('^'+t('In service','في الخدمة')+'\\s*1$'));
 await expect(tiles.nth(2)).toHaveText(new RegExp('^'+t('Ready','جاهزة')+'\\s*0$'));
 // Large, tabular numbers and readable labels.
 await expect(tiles.nth(0).locator('b')).toHaveCSS('font-variant-numeric','tabular-nums');
 expect(parseFloat(await tiles.nth(0).locator('b').evaluate(el=>getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(36);
 expect(parseFloat(await tiles.nth(0).locator('span').evaluate(el=>getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
 // The numbers come first; the needs-attention list sits right below them, before the daily summary.
 const order=await page.locator('.workspace-content').evaluate(root=>[...root.querySelectorAll('.overview-now,.overview-attention,.overview-metrics')].map(el=>el.className.split(' ').find(c=>c.startsWith('overview-'))));
 expect(order.slice(0,3)).toEqual(['overview-now','overview-attention','overview-metrics']);
 await tiles.nth(1).click();
 await expect(page).toHaveURL(/view=shift&id=in_service/);
 await expect(page.locator('#shift-visit-ticket-one')).toBeVisible();
 await noOverflow(page);
});

test('an attention item on the overview opens that car on the shift board',async({page,t,state})=>{
 seed(state);await page.goto('/?view=overview');
 const attention=page.getByRole('region',{name:new RegExp('^'+t('Needs attention','محتاج متابعة'))});
 const item=attention.getByRole('button',{name:/W-02/});
 await expect(attention.getByRole('button')).toHaveCount(1);
 await expect(item).toContainText(t('Arrival allowance expired','مهلة الوصول خلصت'));
 await item.click();
 await expect(page).toHaveURL(/view=shift&id=visit%3Aguest-called|view=shift&id=visit:guest-called/);
 await expect(page.locator('.shift-card')).toHaveCount(1);
 await expect(page.locator('#shift-visit-guest-called')).toBeVisible();
 await expect(page.getByRole('button',{name:t('Show all stages','اعرض كل المراحل')})).toBeVisible();
});

test('the overview says when nothing needs attention',async({page,t,state})=>{
 state.workspace.guests=[];await page.goto('/?view=overview');
 const attention=page.getByRole('region',{name:new RegExp('^'+t('Needs attention','محتاج متابعة'))});
 await expect(attention).toContainText(t('Nothing needs attention','مفيش حاجة محتاجة متابعة'));
 await expect(attention.getByRole('button')).toHaveCount(0);
});

test('advanced settings start collapsed at their defaults and still save the same values',async({page,t,state})=>{
 await page.goto('/?view=settings-waiting');
 const advanced=page.locator('details.settings-advanced');
 await expect(advanced).toHaveCount(1);await expect(advanced).not.toHaveAttribute('open');
 const allowance=page.getByLabel(t('Arrival allowance after call (minutes)','مهلة الوصول بعد النداء (دقائق)'),{exact:true});
 await expect(allowance).toBeHidden();
 await page.getByRole('button',{name:t('Save waiting rules','احفظ قواعد الانتظار'),exact:true}).click();
 await expect.poll(()=>state.posts.at(-1)?.body.command).toMatchObject({action:'waiting.configure',policy:{graceMinutes:5,mode:'manual'}});
 await advanced.locator('summary').click();await expect(allowance).toBeVisible();
 await allowance.fill('12');
 await page.getByRole('button',{name:t('Save waiting rules','احفظ قواعد الانتظار'),exact:true}).click();
 await expect.poll(()=>state.workspace.business.waitPolicy?.graceMinutes).toBe(12);
 await noOverflow(page);
});

test('an advanced section opens by itself when a value inside is not the default',async({page,t,state})=>{
 state.workspace.business.waitPolicy={graceMinutes:10,mode:'auto'};
 state.workspace.business.rotation={mode:'manual',shiftId:null};
 await page.goto('/?view=settings-waiting');
 const waiting=page.locator('details.settings-advanced');
 await expect(waiting).toHaveAttribute('open','');
 await expect(waiting.locator('summary')).toContainText(t('Changed from default','متغيّر عن الافتراضي'));
 await expect(page.getByLabel(t('Arrival allowance after call (minutes)','مهلة الوصول بعد النداء (دقائق)'),{exact:true})).toHaveValue('10');
 await page.goto('/?view=settings-shifts');
 const rotation=page.locator('details.settings-advanced');
 await expect(rotation).toHaveAttribute('open','');
 await expect(rotation.getByRole('combobox',{name:t('Rotation method','نظام الدور'),exact:true})).toHaveValue('manual');
 // Loyalty cycles: dates and card validity are advanced; visits per cycle stays visible.
 state.workspace.business.program={version:1,target:5,milestones:[],startAt:null,endAt:null,validityDays:90};
 await page.goto('/?view=settings-loyalty');
 await expect(page.getByLabel(t('Completed visits per cycle','عدد الزيارات في كل دورة'),{exact:true})).toBeVisible();
 await expect(page.locator('details.settings-advanced')).toHaveAttribute('open','');
 await expect(page.getByLabel(t('Card validity in days from first earned visit','صلاحية الكارت بالأيام من أول زيارة خلصت'),{exact:true})).toHaveValue('90');
});
