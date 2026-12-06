import sharp from 'sharp';
import {test,expect,noOverflow} from './fixtures';

const logo=()=>sharp({create:{width:240,height:240,channels:4,background:'#153C32'}})
 .composite([{input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><circle cx="120" cy="120" r="70" fill="none" stroke="#D8EE83" stroke-width="22"/><circle cx="176" cy="74" r="16" fill="#D8EE83"/></svg>')}]).png().toBuffer();

test('live ticket shows the center logo beside its name and still fits a small phone',async({page,state,t},info)=>{
 state.logoUrl='/api/center-photo?id=00000000-0000-4000-8000-0000000000aa';
 const body=await logo();
 await page.route('**/api/center-photo*',route=>route.fulfill({status:200,contentType:'image/png',body}));
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 const header=page.locator('.guest-center');
 await expect(header.locator('b')).toHaveText(t('Test centre','مركز الاختبار'));
 const image=header.locator('.guest-center-logo img');
 await expect(image).toBeVisible();
 await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
 await expect(image).toHaveAttribute('alt','');
 const [logoBox,nameBox]=await Promise.all([header.locator('.guest-center-logo').boundingBox(),header.locator('b').boundingBox()]);
 expect(logoBox!.width).toBe(48);
 // The logo sits at the inline start: left of the name in English, right of it in Arabic.
 if(t('en','ar')==='ar')expect(logoBox!.x).toBeGreaterThan(nameBox!.x);else expect(logoBox!.x).toBeLessThan(nameBox!.x);
 await noOverflow(page);
 await page.screenshot({path:`artifacts/center-logo/${info.project.name}-logo.png`});
});

test('live ticket keeps the name-only header without a logo or when it fails to load',async({page,state,t})=>{
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 await expect(page.locator('.guest-center b')).toHaveText(t('Test centre','مركز الاختبار'));
 await expect(page.locator('.guest-center-logo')).toHaveCount(0);

 state.logoUrl='/api/center-photo?id=00000000-0000-4000-8000-0000000000bb';
 await page.route('**/api/center-photo*',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
 await page.reload();
 await expect(page.locator('.guest-center b')).toHaveText(t('Test centre','مركز الاختبار'));
 await expect(page.locator('.guest-center-logo')).toHaveCount(0);
 await noOverflow(page);
});
