import {test,expect,noOverflow} from './fixtures';
import {publicCenter} from '../../lib/center-discovery';
const id='00000000-0000-4000-8000-000000000010',visit='00000000-0000-4000-8000-000000000020';

test('browse centers and ratings without registration, search, inspect live wait and switch to previous visits',async({page,state,t},info)=>{
 let searches:string[]=[];
 const center=publicCenter({id,data:state.workspace,selected_plan:'business',access_mode:'pilot',trial_ends_at:null,rating:4.6,review_count:12,reviews:[{rating:5,comment:'A smooth visit',createdAt:new Date().toISOString()}]});
 await page.route('**/api/centers?**',route=>{const p=new URL(route.request().url()).searchParams;searches.push(p.get('search')||'');return route.fulfill({json:{centers:p.get('search')==='missing'?[]:[center],total:p.get('search')==='missing'?0:1,page:1,pages:1}});});
 await page.goto('/guest');await expect(page.locator('.center-card')).toHaveCount(1);await expect(page.locator('.center-card')).toContainText('4.6 / 5');await expect(page.locator('.guest-account')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:info.outputPath('guest-discovery.png'),fullPage:true});
 await page.getByRole('searchbox').fill('missing');await expect(page.getByRole('heading',{name:t('No centers to show yet','مفيش مراكز نعرضها دلوقتي')})).toBeVisible();expect(searches).toContain('missing');
 await page.getByRole('searchbox').fill('');await page.getByRole('button',{name:t('View center','شوف المركز')}).click();await expect(page.locator('.center-detail')).toContainText(t('min before your turn','دقيقة قبل دورك'));await expect(page.getByText('A smooth visit')).toBeVisible();await noOverflow(page);
 await page.screenshot({path:info.outputPath('guest-center-detail.png'),fullPage:true});
 await page.getByRole('button',{name:t('Join the live queue','احجز دورك دلوقتي')}).click();await expect(page.getByRole('heading',{name:t('One account for your next visit','حساب واحد لزيارتك الجاية')})).toBeVisible();
 await page.getByRole('button',{name:t('Continue browsing','كمّل تصفّح')}).click();await expect(page.locator('.guest-account')).toHaveCount(0);
 await page.getByRole('button',{name:t('Previous visits','الزيارات السابقة'),exact:true}).click();await expect(page.getByRole('heading',{name:t('No saved visits yet','مفيش زيارات محفوظة لسه')})).toBeVisible();expect(state.posts).toEqual([]);
});

test('verified sign-in resumes live queue booking and preserves submitted services',async({page,state,t})=>{
 const service='00000000-0000-4000-8000-000000000030';state.workspace.business.servicesEnabled=true;state.workspace.business.services={revision:2,items:[{id:service,title:'Exterior wash',price:15000,icon:'wash',active:true}]};
 let account=false;const posts:any[]=[];
 await page.route('**/api/customer/account',async route=>{if(route.request().method()==='POST'){posts.push(route.request().postDataJSON());account=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{account:account?{name:'Guest',email:'guest@example.test'}:null}});});
 await page.route('**/api/customer/bookings',route=>{posts.push(route.request().postDataJSON());return route.fulfill({json:{url:'/?view=ticket&id=ticket-one&access=synthetic-capability'}});});
 await page.goto('/guest');await page.getByRole('button',{name:t('View center','شوف المركز')}).click();await page.getByRole('button',{name:t('Join the live queue','احجز دورك دلوقتي')}).click();
 await page.getByRole('button',{name:t('Already registered? Sign in','عندك حساب؟ سجّل دخولك')}).click();await page.locator('input[name=email]').fill('guest@example.test');await page.locator('input[name=password]').fill('Example-password-123');await page.locator('.guest-account form').getByRole('button',{name:t('Sign in','تسجيل الدخول'),exact:true}).click();
 await expect(page.locator('.center-booking')).toBeVisible();await page.locator('input[name=phone]').fill('01012345678');await page.locator('input[name=carModel]').fill('Toyota');
 await page.locator('.center-booking .service-choice input[type=checkbox]').check();
 await page.getByRole('button',{name:t('Confirm & join queue','أكّد واحجز دورك')}).click();await expect(page).toHaveURL(/view=ticket/);await expect(page.locator('.customer-ticket')).toBeVisible();
 expect(posts[0].action).toBe('signin');expect(posts[1].center).toBe(id);expect(posts[1].details.carModel).toBe('Toyota');expect(posts[1].services).toEqual({revision:2,ids:[service],note:''});expect(posts[1].requestId).toMatch(/^[0-9a-f-]{36}$/);expect(posts[1]).not.toHaveProperty('keysHandedOver');
});

test('completed visits support account-gated public reviews and do not expose private visit data',async({page,state,t},info)=>{
 const center=publicCenter({id,data:state.workspace,selected_plan:'business',access_mode:'pilot',trial_ends_at:null,rating:null,review_count:0});
 const posts:any[]=[];let account=false;
 await page.addInitScript(({id,visit})=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:id,kind:'guest',id:visit,number:'W-001',visitAt:Date.now()-7200000,updatedAt:Date.now(),completedAt:Date.now()-3600000,status:'completed',business:{name:'Test centre',nameAr:'مركز الاختبار',branch:'Cairo',pickup:''}}]}));},{id,visit});
 await page.route('**/api/centers?**',route=>route.fulfill({json:{centers:[center],total:1,page:1,pages:1}}));
 await page.route('**/api/customer/account',route=>{if(route.request().method()==='POST'){account=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{account:account?{name:'Guest',email:'guest@example.test'}:null}});});
 await page.route('**/api/customer/reviews',route=>{posts.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}});});
 await page.goto('/guest?tab=visits');await page.locator('.visit-card summary').click();await page.getByRole('button',{name:t('Review this center','قيّم المركز ده')}).click();await expect(page.locator('.guest-account')).toBeVisible();
 await page.getByRole('button',{name:t('Already registered? Sign in','عندك حساب؟ سجّل دخولك')}).click();await page.locator('input[name=email]').fill('guest@example.test');await page.locator('input[name=password]').fill('Example-password-123');await page.locator('.guest-account form').getByRole('button',{name:t('Sign in','تسجيل الدخول'),exact:true}).click();
 await page.locator('.center-review-form select').selectOption('4');await page.locator('textarea[name=comment]').fill('A smooth visit');await noOverflow(page);await page.screenshot({path:info.outputPath('guest-review.png'),fullPage:true});await page.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();await expect(page.getByRole('status').filter({hasText:t('Thank you.','شكرًا ليك.')})).toBeVisible();expect(posts[0]).toEqual({center:id,kind:'guest',visit,rating:4,comment:'A smooth visit'});
});

test('actual booking and review endpoints reject unauthenticated writes before reading any center data',async({page})=>{
 for(const [path,payload] of [
  ['/api/customer/bookings',{center:id,requestId:visit,details:{name:'Guest',phone:'01012345678',carModel:'Car',plate:''}}],
  ['/api/customer/reviews',{center:id,kind:'guest',visit,rating:5,comment:''}],
 ] as const){const response=await page.request.post('http://127.0.0.1:3010'+path,{headers:{Origin:'http://127.0.0.1:3010'},data:payload});expect(response.status()).toBe(401);}
});
