import {test,expect,noOverflow} from './fixtures';

test('owners get a short weekly summary on the overview, with breakdowns one tap away',async({page,t})=>{
 await page.goto('/?view=overview');
 const week=page.getByRole('region',{name:t('Weekly summary','ملخص الأسبوع')});
 await expect(week.locator('.weekly-headlines li').first()).toHaveText(t('3 cars, 3 handed over.','3 عربية، اتسلّم منهم 3.'));
 await expect(week).toContainText(t('Most requested service: ','أكتر خدمة اتطلبت: ')+'غسيل خارجي (3)');
 await expect(week).toContainText(t('1 of 2 customers came back.','1 من 2 عميل رجعوا تاني.'));
 await expect(week).toContainText(t('By section: Normal 2, VIP 1.','حسب القسم: عادي 2، VIP 1.'));
 const bySection=week.locator('details',{hasText:t('Cars per section','العربيات في كل قسم')});
 await bySection.locator('summary').click();
 await expect(bySection.locator('tbody tr')).toHaveCount(2);
 // Sharing goes to WhatsApp as text only; no phone numbers leave the page.
 const share=week.getByRole('link',{name:t('Send on WhatsApp','ابعته على واتساب')});
 const href=decodeURIComponent(await share.getAttribute('href')||'');
 expect(href.startsWith('https://wa.me/?text=')).toBe(true);
 expect(href).not.toMatch(/\+20\d/);
 // Breakdowns start collapsed.
 const stages=week.locator('details',{hasText:t('Time at each stage','الوقت في كل مرحلة')});
 await expect(stages).not.toHaveAttribute('open');
 await stages.locator('summary').click();
 await expect(stages.locator('li')).toHaveCount(3);
 await expect(stages.locator('li.is-slowest')).toContainText(t('Longest stage','أطول مرحلة'));
 const team=week.locator('details',{hasText:t('Who handled which cars','مين اشتغل على إيه')});
 await team.locator('summary').click();
 await expect(team.locator('li')).toHaveCount(2);
 const repeat=week.locator('details',{hasText:t('Repeat customers','العملاء اللي رجعوا')});
 await repeat.locator('summary').click();
 await expect(repeat.locator('bdi[dir=ltr]')).toHaveText('+201•••670');
 await week.locator('details summary').evaluateAll(list=>list.forEach(s=>(s.parentElement as HTMLDetailsElement).open=true));
 await noOverflow(page);
 await page.screenshot({path:`artifacts/weekly-insights/${test.info().project.name}.png`,fullPage:true});
 await week.getByRole('button',{name:t('Last week','الأسبوع اللي فات')}).click();
 await expect(week.getByRole('button',{name:t('Last week','الأسبوع اللي فات')})).toHaveAttribute('aria-pressed','true');
 await expect(week).toContainText(t('Saturday to Friday','من السبت للجمعة'));
});

test('an empty week says so without share buttons',async({page,t,state})=>{
 state.insightsEmpty=true;await page.goto('/?view=overview');
 const week=page.getByRole('region',{name:t('Weekly summary','ملخص الأسبوع')});
 await expect(week).toContainText(t('No confirmed visits yet this week.','مفيش زيارات مؤكدة لسه الأسبوع ده.'));
 await expect(week.getByRole('link')).toHaveCount(0);
});

test('branch managers see the overview without the owner-only weekly summary',async({page,t,state})=>{
 state.role='admin';await page.goto('/?view=overview');
 await expect(page.getByRole('region',{name:t('Branch right now','الفرع دلوقتي')})).toBeVisible();
 await expect(page.getByRole('region',{name:t('Weekly summary','ملخص الأسبوع')})).toHaveCount(0);
 expect(state.unexpected).toEqual([]);
});
