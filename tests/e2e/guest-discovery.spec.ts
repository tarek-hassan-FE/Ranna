import {test,expect,noOverflow} from './fixtures';
import {publicCenter} from '../../lib/center-discovery';
const id='00000000-0000-4000-8000-000000000010',visit='00000000-0000-4000-8000-000000000020';
// Mirrors signTicket: the base64url payload is the first segment, followed by an opaque signature.
// The review form lives in a modal opened from the "Rate your visit" trigger.
const openReview=async(page:any,t:(en:string,ar:string)=>string)=>{await page.getByRole('button',{name:t('Rate your visit','قيّم زيارتك')}).click();const dialog=page.locator('dialog.guest-review-dialog');await expect(dialog).toBeVisible();return dialog;};
// Car wash done screen (G): stars in the dark card, then the pinned send button.
const sendRating=async(page:any,t:(en:string,ar:string)=>string,n:number)=>{await page.locator('.guest-g-rate-stars button').nth(n-1).click();await page.getByRole('button',{name:t('Send rating','ابعت التقييم')}).click();};
const rate=(dialog:any,n:number)=>dialog.locator('.guest-rating-stars label').nth(n-1).click();
const capability=(workspace:string,visitId:string,kind:'guest'|'ticket')=>btoa(JSON.stringify({workspace,id:visitId,kind,exp:Math.floor(Date.now()/1000)+3600})).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_')+'.synthetic-signature';

test('browse centers and ratings without registration, search, inspect live wait and switch to previous visits',async({page,state,t},info)=>{
 let searches:string[]=[];
 const center=publicCenter({id,data:state.workspace,selected_plan:'business',access_mode:'pilot',trial_ends_at:null,rating:4.6,review_count:12,reviews:[{rating:5,comment:'A smooth visit',createdAt:new Date().toISOString()}]});
 await page.route('**/api/centers?**',route=>{const p=new URL(route.request().url()).searchParams;searches.push(p.get('search')||'');return route.fulfill({json:{centers:p.get('search')==='missing'?[]:[center],total:p.get('search')==='missing'?0:1,page:1,pages:1}});});
 await page.goto('/guest');await expect(page.locator('.center-card')).toHaveCount(1);await expect(page.locator('.center-card')).toContainText('4.6 / 5');await expect(page.locator('.guest-account')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:info.outputPath('guest-discovery.png'),fullPage:true});
 await page.getByRole('searchbox').fill('missing');await expect(page.getByRole('heading',{name:t('No centers to show yet','مفيش مراكز نعرضها دلوقتي')})).toBeVisible();expect(searches).toContain('missing');
 // The design-system input base must not paint its own bordered field inside the search pill.
 await page.getByRole('searchbox').focus();
 expect(await page.getByRole('searchbox').evaluate(i=>{const f=i.getBoundingClientRect(),p=(i.parentElement as HTMLElement).getBoundingClientRect(),c=getComputedStyle(i);return{inside:p.top<=f.top+1&&f.bottom<=p.bottom-1,clean:c.borderTopWidth==='0px'&&c.boxShadow==='none'&&c.outlineStyle==='none'}})).toEqual({inside:true,clean:true});
 await page.getByRole('searchbox').fill('');await page.getByRole('button',{name:t('Explore center','شوف المركز'),exact:true}).click();await expect(page.locator('.center-detail')).toContainText(t('min before your turn','دقيقة قبل دورك'));await expect(page.getByText('A smooth visit')).toBeVisible();await noOverflow(page);
 await page.screenshot({path:info.outputPath('guest-center-detail.png'),fullPage:true});
 // Online booking is closed until a payment gateway exists, and browsing never queries the account endpoint.
 await expect(page.getByRole('button',{name:t('Join the live queue','احجز دورك دلوقتي')})).toHaveCount(0);
 await expect(page.getByText(t('Online booking is paused','الحجز الإلكتروني متوقف'),{exact:false})).toHaveCount(0);
 await expect(page.locator('.center-wait')).not.toContainText(t('per car','للعربية'));
 await expect(page.getByRole('button',{name:t('Rate your last visit','قيّم آخر زيارة')})).toHaveCount(0);
 await expect(page.getByRole('button',{name:t('Leave a review','اكتب تقييم')})).toHaveCount(0);
 expect(state.posts.filter(p=>p.path==='/api/customer/account')).toEqual([]);
 await page.getByRole('button',{name:t('Previous visits','الزيارات السابقة'),exact:true}).click();await expect(page.getByRole('heading',{name:t('No saved visits yet','مفيش زيارات محفوظة لسه')})).toBeVisible();expect(state.posts).toEqual([]);
});

test('offers shortcut only appears when its destination contains active offers',async({page,state,t})=>{
 await page.goto('/guest');
 const offers=page.getByRole('link',{name:t('Offers','عروض'),exact:true});
 await expect(offers).toHaveCount(0);
 await expect(page.locator('#center-offers')).toHaveCount(0);

 state.workspace.business.promotionsEnabled=true;
 state.workspace.business.promotions=[{id:'offer-1',title:'Foam month',description:'Free foam wax on washes this month.',url:'https://example.test/offer',startAt:null,endAt:null}];
 await page.reload();
 await expect(offers).toHaveAttribute('href','#center-offers');
 await expect(page.locator('#center-offers')).toContainText('Foam month');
 await offers.focus();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL(/#center-offers$/);
 await expect(page.locator('#center-offers')).toBeInViewport();
});

test('ratings and wait shortcuts describe their anchored information and move keyboard focus',async({page,t})=>{
 await page.goto('/guest');
 const ratings=page.getByRole('link',{name:t('Browse ratings','تصفّح التقييمات'),exact:true});
 const wait=page.getByRole('link',{name:t('About wait estimates','عن وقت الانتظار'),exact:true});
 await expect(ratings).toHaveAttribute('href','#center-results');
 await expect(wait).toHaveAttribute('href','#center-results-foot');
 await expect(page.getByRole('link',{name:t('Guest rated','تقييمات العملاء'),exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:t('Wait times','وقت الانتظار'),exact:true})).toHaveCount(0);
 await ratings.focus();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL(/#center-results$/);
 await expect(page.locator('#center-results')).toBeFocused();
 await wait.focus();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL(/#center-results-foot$/);
 await expect(page.locator('#center-results-foot')).toBeFocused();
 await expect(page.locator('#center-results-foot')).toContainText(t('Wait times are estimates','وقت الانتظار تقديري'));
});

test('guest booking stays gated behind the payment flag even through the direct intent link',async({page,state,t},info)=>{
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
 await expect(page.locator('.center-detail > .center-hero + .center-promotions + .center-wait-panel')).toBeVisible();
 await expect(page.getByText(t('Before you head out','قبل ما تتحرك'))).toHaveCount(0);
 await expect(page.locator('.center-card-art .center-art-caption')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:info.outputPath('center-hero-offers-services.png'),fullPage:true});
 expect(state.posts).toEqual([]);
});

test('completed visits support account-gated public reviews and do not expose private visit data',async({page,state,t},info)=>{
 const center=publicCenter({id,data:state.workspace,selected_plan:'business',access_mode:'pilot',trial_ends_at:null,rating:null,review_count:0});
 const posts:any[]=[];let account=false;
 await page.addInitScript(({id,visit})=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:id,kind:'guest',id:visit,number:'W-001',visitAt:Date.now()-7200000,updatedAt:Date.now(),completedAt:Date.now()-3600000,status:'completed',link:{access:btoa(JSON.stringify({workspace:id}))+'.synthetic',expiresAt:Date.now()+3600000},business:{name:'Test centre',nameAr:'مركز الاختبار',branch:'Cairo',pickup:''}}]}));},{id,visit});
 await page.route('**/api/centers?**',route=>route.fulfill({json:{centers:[center],total:1,page:1,pages:1}}));
 await page.route('**/api/customer/account',route=>{if(route.request().method()==='POST'){account=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{account:account?{name:'Guest',email:'guest@example.test'}:null}});});
 await page.route('**/api/customer/reviews',route=>{if(account)posts.push(route.request().postDataJSON());return route.fulfill({status:account?200:401,json:account?{ok:true}:{error:'Sign in'}});});
 await page.goto('/guest?tab=visits');await page.locator('.visit-card summary').click();
 const dialog=await openReview(page,t);await rate(dialog,4);await dialog.locator('textarea').fill('A smooth visit');await dialog.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();
 await expect(dialog.locator('.guest-account')).toBeVisible();expect(posts).toEqual([]);
 await dialog.getByRole('button',{name:t('Already registered? Sign in','عندك حساب؟ سجّل دخولك')}).click();await dialog.locator('input[name=email]').fill('guest@example.test');await dialog.locator('input[name=password]').fill('Example-password-123');await dialog.locator('.guest-account form').getByRole('button',{name:t('Sign in','تسجيل الدخول'),exact:true}).click();
 await expect(dialog.locator('textarea')).toHaveValue('A smooth visit');await expect(dialog.getByRole('radio',{name:t('4 out of 5 stars','4 من 5 نجوم')})).toBeChecked();await noOverflow(page);await page.screenshot({path:info.outputPath('guest-review.png'),fullPage:true});await dialog.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();await expect(page.getByRole('status').filter({hasText:t('Thank you.','شكرًا ليك.')})).toBeVisible();await expect(dialog).toBeHidden();expect(posts[0]).toEqual({center:id,kind:'guest',visit,rating:4,comment:'A smooth visit',access:btoa(JSON.stringify({workspace:id}))+'.synthetic'});
});

test('the finished ticket offers one account-gated rating for the last visited center',async({page,state,t})=>{
 state.workspace.business.loyalty=false;
 state.workspace.tickets[0].status='collected';state.workspace.tickets[0].readyAt=Date.now()-3600000;state.workspace.tickets[0].collectedAt=Date.now()-3500000;
 let account=false;
 await page.route('**/api/customer/account',route=>{if(route.request().method()==='POST'){account=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{account:account?{name:'Guest',email:'guest@example.test'}:null}});});
 const posts:any[]=[];
 await page.route('**/api/customer/reviews',route=>{if(account)posts.push(route.request().postDataJSON());return route.fulfill({status:account?200:401,json:account?{ok:true}:{error:'Sign in'}});});
 const access=capability(id,'ticket-one','ticket');
 await page.goto('/?view=ticket&id=ticket-one&access='+access);
 await expect(page.locator('.guest-status-hero.done')).toBeVisible();
 await expect(page.locator('.guest-g-rate-stars button')).toHaveCount(5);
 await expect(page.getByRole('button',{name:t('Send rating','ابعت التقييم')})).toBeDisabled();
 await sendRating(page,t,3);
 // Sign-in is needed, so the dialog opens with the chosen rating, notes and the account form.
 const dialog=page.locator('dialog.guest-review-dialog');await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('radio',{name:t('3 out of 5 stars','3 من 5 نجوم')})).toBeChecked();
 await expect(dialog.locator('.guest-account')).toBeVisible();expect(posts).toEqual([]);
 await dialog.getByRole('button',{name:t('Already registered? Sign in','عندك حساب؟ سجّل دخولك')}).click();await dialog.locator('input[name=email]').fill('guest@example.test');await dialog.locator('input[name=password]').fill('Example-password-123');await dialog.locator('.guest-account form').getByRole('button',{name:t('Sign in','تسجيل الدخول'),exact:true}).click();
 await rate(dialog,4);await dialog.locator('textarea').fill('Fast and careful');
 await dialog.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();
 await expect(page.getByRole('status').filter({hasText:t('Thank you.','شكرًا ليك.')})).toBeVisible();
 expect(posts[0]).toEqual({center:id,kind:'ticket',visit:'ticket-one',access,rating:4,comment:'Fast and careful'});
});

test('actual booking and review endpoints reject unauthenticated writes before reading any center data',async({page})=>{
 for(const [path,payload] of [
  ['/api/customer/bookings',{center:id,requestId:visit,details:{name:'Guest',phone:'01012345678',carModel:'Car',plate:''}}],
  ['/api/customer/reviews',{center:id,kind:'guest',visit,rating:5,comment:''}],
 ] as const){const origin=process.env.RANNA_E2E_API_ORIGIN||'http://127.0.0.1:3010';const response=await page.request.post(origin+path,{headers:{Origin:origin},data:payload});expect(response.status()).toBe(401);}
});

test('a rejected finished-ticket review shows an error and can be retried',async({page,state,t})=>{
 state.workspace.tickets[0].status='collected';state.workspace.tickets[0].collectedAt=Date.now();
 let attempts=0;
 await page.route('**/api/customer/reviews',route=>route.fulfill(++attempts===1?{status:409,json:{error:'This visit has already been reviewed.'}}:{json:{ok:true}}));
 await page.goto('/?view=ticket&id=ticket-one&access='+capability(id,'ticket-one','ticket'));
 await sendRating(page,t,5);
 await expect(page.locator('.guest-g-rate [role=alert]')).toHaveText('This visit has already been reviewed.');
 await expect(page.locator('.guest-review-success')).toHaveCount(0);
 await page.getByRole('button',{name:t('Send rating','ابعت التقييم')}).click();
 await expect(page.locator('.guest-review-success')).toContainText(t('Thank you.','شكرًا ليك.'));
});

test('opening an older center ticket cannot offer a review after a newer completed center visit',async({page,state})=>{
 state.workspace.tickets[0].status='collected';state.workspace.tickets[0].collectedAt=Date.now()-3600000;
 await page.addInitScript(()=>{if(localStorage.getItem('ranna-guest-visits-v1'))return;localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:'00000000-0000-4000-8000-000000000099',kind:'guest',id:'newer-visit',number:'W-002',visitAt:Date.now()-1000,updatedAt:Date.now(),completedAt:Date.now(),status:'completed'}]}));});
 await page.goto('/?view=ticket&id=ticket-one&access='+capability(id,'ticket-one','ticket'));
 await expect(page.locator('.guest-status-hero.done')).toBeVisible();
 await expect(page.locator('.guest-review-trigger')).toHaveCount(0);
 await page.goto('/guest?tab=visits');
 await expect(page.locator('.visit-card')).toHaveCount(2);
 await page.locator('.visit-card').filter({hasText:'A-001'}).locator('summary').click();
 await expect(page.getByRole('button',{name:/Review this center|Leave a review|Rate your visit|قيّم المركز ده|اكتب تقييم|قيّم زيارتك/})).toHaveCount(0);
 await expect(page.locator('.guest-review-trigger')).toHaveCount(0);
});

test('expired visit links retain the account-booking review path without sending a capability',async({page,t})=>{
 await page.addInitScript(({id,visit})=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:id,kind:'guest',id:visit,number:'W-001',visitAt:Date.now()-8*86400000,updatedAt:Date.now(),status:'completed'}]}));},{id,visit});
 const posts:any[]=[];
 await page.route('**/api/customer/reviews',route=>{posts.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}});});
 await page.goto('/guest?tab=visits');await page.locator('.visit-card summary').click();
 const dialog=await openReview(page,t);await dialog.getByRole('button',{name:t('Publish review','انشر التقييم')}).click();
 await expect(page.locator('.guest-review-success')).toContainText(t('Thank you.','شكرًا ليك.'));
 expect(posts).toEqual([{center:id,kind:'guest',visit,rating:5,comment:''}]);
});

test('review dialog restores focus after Escape and supports keyboard star selection',async({page,t})=>{
 await page.addInitScript(({id,visit})=>{localStorage.setItem('ranna-guest-visits-v1',JSON.stringify({version:1,visits:[{workspaceId:id,kind:'guest',id:visit,number:'W-001',visitAt:Date.now()-8*86400000,updatedAt:Date.now(),status:'completed'}]}));},{id,visit});
 await page.goto('/guest?tab=visits');await page.locator('.visit-card summary').click();
 const trigger=page.getByRole('button',{name:t('Rate your visit','قيّم زيارتك')});const dialog=await openReview(page,t);
 await dialog.getByRole('radio',{name:t('2 out of 5 stars','2 من 5 نجوم')}).focus();await page.keyboard.press('Space');await expect(dialog.getByRole('radio',{name:t('2 out of 5 stars','2 من 5 نجوم')})).toBeChecked();
 await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(trigger).toBeFocused();
});
