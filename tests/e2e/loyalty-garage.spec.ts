import {test,expect,noOverflow} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
const visit={ticketPath:ticket,business:{name:'Test centre',nameAr:'مركز الاختبار',enabled:true},intakeComplete:true,visitClosed:false,visitCar:{carModel:'Toyota Corolla',plate:'ABC123'}};

test('a guest joins loyalty from the ticket with name, mobile, email and password',async({page,t})=>{
 const posts:Record<string,unknown>[]=[];
 await page.route('**/api/customer/loyalty?*',async route=>{
  if(route.request().method()==='POST'){posts.push(route.request().postDataJSON());return route.fulfill({json:{message:t('Check your email','أكّد بريدك')}});}
  return route.fulfill({json:{...visit,account:null,member:null}});
 });
 await page.goto(ticket);
 // The whole invite row is the link, so its name carries the reason as well as the action.
 const join=page.getByRole('link',{name:t('Earn rewards on visits Join','اكسب مكافآت على زياراتك اشترك')});
 await expect(join).toHaveAttribute('href','/loyalty?access=synthetic-capability');
 await join.click();await expect(page).toHaveURL('/loyalty?access=synthetic-capability');
 await page.getByLabel(t('Full name','اسمك بالكامل')).fill('Mona');
 await page.getByLabel(t('Mobile number','رقم الموبايل')).fill('01012345678');
 await page.getByLabel(t('Email','الإيميل')).fill('mona@example.test');
 await page.getByLabel(/Password|كلمة السر/).fill('a-long-password-1');
 await page.getByRole('checkbox').check();
 await page.getByRole('button',{name:t('Create customer account','اعمل حساب عميل')}).click();
 await expect.poll(()=>posts[0]).toMatchObject({action:'signup',name:'Mona',phone:'01012345678',email:'mona@example.test'});
 await noOverflow(page);
});

test('after joining, the member sees setup progress and adds cars to their garage',async({page,t})=>{
 let vehicles:{id:string;carModel:string;plate:string}[]=[];
 await page.route('**/api/customer/loyalty?*',route=>route.fulfill({json:{...visit,account:{name:'Mona',email:'mona@example.test'},member:{stamps:1,target:5},garage:vehicles}}));
 await page.route('**/api/customer/garage',async route=>{
  const body=route.request().postDataJSON();
  if(body.action==='add')vehicles=[...vehicles,{id:crypto.randomUUID(),carModel:body.carModel,plate:body.plate}];
  else vehicles=vehicles.filter(v=>v.id!==body.id);
  return route.fulfill({json:{vehicles}});
 });
 await page.goto('/loyalty?access=synthetic-capability');
 await expect(page.getByRole('heading',{name:t('Finish your setup · 1 step left','كمّل الإعداد · فاضل 1 خطوة')})).toBeVisible();
 // This visit's car is offered as the first garage car.
 await expect(page.getByLabel(t('Car type','نوع العربية'))).toHaveValue('Toyota Corolla');
 await expect(page.getByLabel(t('Plate number','رقم اللوحة'))).toHaveValue('ABC123');
 await page.getByRole('button',{name:t('Add to my garage','ضيف للجراج')}).click();
 await expect(page.getByRole('heading',{name:t('Setup complete','الإعداد خلص')})).toBeVisible();
 await expect(page.locator('.loyalty-garage li')).toHaveCount(1);
 await page.getByLabel(t('Car type','نوع العربية')).fill('Kia Sportage');
 await page.getByLabel(t('Plate number','رقم اللوحة')).fill('XYZ789');
 await page.getByRole('button',{name:t('Add to my garage','ضيف للجراج')}).click();
 await expect(page.locator('.loyalty-garage li')).toHaveCount(2);
 await noOverflow(page);
});
