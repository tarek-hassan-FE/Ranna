import {test,expect,noOverflow} from './fixtures';
import {publicCenter} from '../../lib/center-discovery';
const id='00000000-0000-4000-8000-000000000010',visit='00000000-0000-4000-8000-000000000020';
// Mirrors signTicket: the base64url payload is the first segment, followed by an opaque signature.
const capability=(workspace:string,visitId:string,kind:'guest'|'ticket')=>btoa(JSON.stringify({workspace,id:visitId,kind,exp:Math.floor(Date.now()/1000)+3600})).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')+'.synthetic-signature';

test('browse centers and ratings without registration, search, inspect live wait and switch to previous visits',async({page,state,t},info)=>{
 let searches:string[]=[];
 const center=publicCenter({id,data:state.workspace,selected_plan:'business',access_mode:'pilot',trial_ends_at:null,rating:4.6,review_count:12,reviews:[{rating:5,comment:'A smooth visit',createdAt:new Date().toISOString()}]});
 await page.route('**/api/centers?**',route=>{const p=new URL(route.request().url()).searchParams;searches.push(p.get('search')||'');return route.fulfill({json:{centers:p.get('search')==='missing'?[]:[center],total:p.get('search')==='missing'?0:1,page:1,pages:1}});});
 await page.goto('/guest');await expect(page.locator('.center-card')).toHaveCount(1);await expect(page.locator('.center-card')).toContainText('4.6 / 5');await expect(page.locator('.guest-account')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:info.outputPath('guest-discovery.png'),fullPage:true});
 await page.getByRole('searchbox').fill('missing');await expect(page.getByRole('heading',{name:t('No centers to show yet','مفيش مراكز نعرضها دلوقتي')})).toBeVisible();expect(searches).toContain('missing');
 await page.getByRole('searchbox').fill('');await page.getByRole('button',{name:t('View center','شوف المركز')}).click();await expect(page.locator('.center-detail')).toContainText(t('min before your turn','دقيقة قبل دورك'));await expect(page.getByText('A smooth visit')).toBeVisible();await noOverflow(page);
 await page.screenshot({path:info.outputPath('guest-center-detail.png'),fullPage:true});
 // Online booking is closed until a payment gateway exists, and browsing never queries the account endpoint.
 await expect(page.getByRole('button',{name:t('Join the live queue','احجز دورك دلوقتي')})).toHaveCount(0);
 await expect(page.getByText(t('Online booking is paused','الحجز الإلكتروني متوقف'))).toBeVisible();
 await expect(page.getByRole('button',{name:t('Leave a review','اكتب تقييم')})).toHaveCount(0);
 expect(state.posts.filter(p=>p.path==='/api/customer/account')).toEqual([]);
 await page.getByRole('button',{name:t('Previous visits','الزيارات السابقة'),exact:true}).click();await expect(page.getByRole('heading',{name:t('No saved visits yet','مفيش زيارات محفوظة لسه')})).toBeVisible();expect(state.posts).toEqual([]);
});

test('guest booking stays gated behind the payment flag even through the direct intent link',async({page,state,t})=>{
 state.workspace.business.phone='+2021234567890';state.workspace.business.mapUrl='https://maps.example.test/branch';
 state.workspace.business.promotionsEnabled=true;state.workspace.business.promotions=[{id:'offer-1',title:'Foam month',description:'Free foam wax on washes this month.',url:'https://example.test/offer',startAt:null,endAt:null}];
 state.workspace.business.servicesEnabled=true;state.workspace.business.services={revision:2,items:[{id:'00000000-0000-4000-8000-000000000030',title:'Exterior wash',price:15000,icon:'wash',active:true}]};
 await page.goto('/guest?center='+id+'&action=book');
 await expect(page.locator('.center-booking')).toHaveCount(0);
 await expect(page.getByRole('button',{name:t('Confirm & join queue','أكّد واحجز دورك')})).toHaveCount(0);
 await expect(page.locator('.center-hero')).toBeVisible();
 await expect(page.locator('.center-hero-contact a[href="tel:+2021234567890"]')).toBeVisible();
 await expect(page.locator('.center-hero-contact a[href="https://maps.example.test/branch"]')).toBeVisible();
 await expect(page.locator('.center-promotions')).toContainText('Foam month');
 await expect(page.locator('.center-services .service-row')).toContainText('Exterior wash');
 expect(state.posts).toEqual([]);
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

test('the finished ticket offers one account-gated rating for the last visited center',async({page,state,t})=>{
 state.workspace.business.loyalty=false;
 state.workspace.tickets[0].status='collected';state.workspace.tickets[0].readyAt=Date.now()-3600000;state.workspace.tickets[0].collectedAt=Date.now()-3500000;
 await page.addInitScript(({id,visit})=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:id,kind:'ticket',id:'ticket-one',number:'A-001',visitAt:Date.now()-7200000,updatedAt:Date.now(),completedAt:Date.now()-3600000,status:'collected',business:{name:'Test centre',nameAr:'مركز الاختبار',branch:'Cairo',pickup:''}}]}));},{id,visit});
 let account=false;
 await page.route('**/api/customer/account',route=>{if(route.request().method()==='POST'){account=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{account:account?{name:'Guest',email:'guest@example.test'}:null}});});
 const posts:any[]=[];
 await page.route('**/api/customer/reviews',route=>{posts.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}});});
 const access=capability(id,'ticket-one','ticket');
 await page.goto('/?view=ticket&id=ticket-one&access='+access);
 await expect(page.locator('.guest-status-hero.done')).toBeVisible();
 await expect(page.locator('.guest-review')).toBeVisible();
 await page.getByRole('button',{name:t('Already registered? Sign in','عندك حساب؟ سجّل دخولك')}).click();
 await page.locator('input[name=email]').fill('guest@example.test');await page.locator('input[name=password]').fill('Example-password-123');
 await page.locator('.guest-account form').getByRole('button',{name:t('Sign in','تسجيل الدخول'),exact:true}).click();
 await page.locator('.guest-review select').selectOption('4');await page.locator('.guest-review textarea').fill('Fast and careful');
 await page.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();
 await expect(page.getByRole('status').filter({hasText:t('Thank you.','شكرًا ليك.')})).toBeVisible();
 expect(posts[0]).toEqual({center:id,kind:'ticket',visit:'ticket-one',access,rating:4,comment:'Fast and careful'});
});

test('actual booking and review endpoints reject unauthenticated writes before reading any center data',async({page})=>{
 for(const [path,payload] of [
  ['/api/customer/bookings',{center:id,requestId:visit,details:{name:'Guest',phone:'01012345678',carModel:'Car',plate:''}}],
  ['/api/customer/reviews',{center:id,kind:'guest',visit,rating:5,comment:''}],
 ] as const){const response=await page.request.post('http://127.0.0.1:3010'+path,{headers:{Origin:'http://127.0.0.1:3010'},data:payload});expect(response.status()).toBe(401);}
});
