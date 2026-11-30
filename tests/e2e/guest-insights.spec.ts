import {test,expect,noOverflow} from './fixtures';
test('owner sees visit frequency and lapsed regulars in the guest directory',async({page,t},info)=>{
 await page.goto('/?view=guests');
 const section=page.locator('.guest-insights');
 await expect(section.locator('.guest-insights-stats')).toContainText('40');
 await expect(section.locator('.guest-insights-stats')).toContainText('60%');
 await expect(section.locator('.frequency-bars li')).toHaveCount(4);
 await expect(section.locator('.frequency-bars .loyal')).toContainText('10%');
 const sixty=section.getByRole('button',{name:t('60+ days','+60 يوم')});
 await expect(sixty).toHaveAttribute('aria-pressed','true');
 await expect(section.locator('.lapsed-list li')).toHaveCount(8);
 await expect(section.locator('.lapsed-list li').first()).toContainText('Regular 0');
 await expect(section.locator('.lapsed-list a').first()).toHaveAttribute('href','tel:+201022220000');
 await section.getByRole('button',{name:t('Next','اللي جاي')}).click();
 await expect(section.locator('.lapsed-list li')).toHaveCount(1);
 await section.getByRole('button',{name:t('90+ days','+90 يوم')}).click();
 await expect(section.locator('.lapsed-list li')).toHaveCount(2);
 await expect(section.locator('.lapsed-summary')).toContainText('7');
 await noOverflow(page);await section.screenshot({path:info.outputPath('guest-insights.png')});
 await expect(page.locator('.guest-directory-page')).toBeVisible();
});
test('guest insights stay hidden from non-owners',async({page,state})=>{
 state.role='admin';
 await page.goto('/?view=overview');
 await expect(page.getByRole('region',{name:'Branch right now'}).or(page.getByRole('region',{name:'الفرع دلوقتي'}))).toBeVisible();
 await expect(page.locator('.guest-insights')).toHaveCount(0);
});
