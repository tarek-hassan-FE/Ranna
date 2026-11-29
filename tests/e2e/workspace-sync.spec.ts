import {test,expect} from './fixtures';
async function emit(page:import('@playwright/test').Page,event:string){
 await page.evaluate(event=>{for(const stream of (window as any).__eventStreams)if(!stream.closed)stream.dispatchEvent(new Event(event));},event);
}
test('operational screens refresh on invalidation without idle polling, and coalesce bursts',async({page,state})=>{
 let reads=0;page.on('request',req=>{if(new URL(req.url()).pathname==='/api/workspace'&&req.method()==='GET')reads++;});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:/In service|في الخدمة/}).click();await expect(page.locator('.shift-card')).toHaveCount(1);
 await page.waitForTimeout(400);const before=reads;await page.waitForTimeout(5500);expect(reads).toBe(before);
 state.workspace.tickets[0].plate='NEW-123';await emit(page,'changed');await emit(page,'changed');await emit(page,'changed');
 await expect(page.locator('.shift-card')).toContainText('NEW-123');expect(reads).toBe(before+1);
 await emit(page,'access');await expect.poll(()=>reads).toBe(before+2);
});
test('onboarding/settings open no event streams and perform no idle workspace refresh',async({page,state})=>{
 state.workspace.business.configured=false;state.workspace.business.onboarding={step:6,waitlist:true,completed:false};
 let reads=0;page.on('request',req=>{if(new URL(req.url()).pathname==='/api/workspace'&&req.method()==='GET')reads++;});
 await page.goto('/?view=overview');await expect(page.locator('.onboarding-fields input')).toHaveCount(1);
 expect(await page.evaluate(()=>(window as any).__eventStreams.length)).toBe(0);const before=reads;await page.waitForTimeout(5500);expect(reads).toBe(before);
 state.workspace.business.configured=true;await page.goto('/?view=settings-roles');await expect(page.locator('.roles-card')).toHaveCount(3);
 expect(await page.evaluate(()=>(window as any).__eventStreams.length)).toBe(0);
});

test('page-hide blocks late focus refreshes and page-show restores synchronization',async({page})=>{
 let reads=0;page.on('request',req=>{if(new URL(req.url()).pathname==='/api/workspace'&&req.method()==='GET')reads++;});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:/In service|في الخدمة/}).click();await expect(page.locator('.shift-card')).toHaveCount(1);await page.waitForTimeout(400);
 const before=reads;
 await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new Event('focus'));});
 await page.waitForTimeout(400);expect(reads).toBe(before);
 expect(await page.evaluate(()=>(window as any).__eventStreams.every((s:any)=>s.closed))).toBe(true);
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
 await expect.poll(()=>reads).toBe(before+1);
});

test('navigation start cancels a pending invalidation before page-hide',async({page})=>{
 let reads=0;page.on('request',req=>{if(new URL(req.url()).pathname==='/api/workspace'&&req.method()==='GET')reads++;});
 await page.goto('/?view=shift');await page.getByRole('tab',{name:/In service|في الخدمة/}).click();await expect(page.locator('.shift-card')).toHaveCount(1);await page.waitForTimeout(400);
 const before=reads;
 await page.evaluate(()=>{
  for(const stream of (window as any).__eventStreams)if(!stream.closed)stream.dispatchEvent(new Event('changed'));
  window.dispatchEvent(new Event('beforeunload'));window.dispatchEvent(new Event('focus'));
 });
 await page.waitForTimeout(400);expect(reads).toBe(before);
 expect(await page.evaluate(()=>(window as any).__eventStreams.every((s:any)=>s.closed))).toBe(true);
 await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});
 await expect.poll(()=>reads).toBe(before+1);
});
