import {test,expect,noOverflow,openStage} from './fixtures';
// Synthetic loyalty account card on the fixture's vehicle ticket A-001.
const customerId='7d3b8f0e-5b8a-4a1f-9e3c-2f6f2d9a1c11';
function seed(state:{workspace:import('../../lib/model.ts').Workspace},stamps:number){
 state.workspace.members=[{id:'member-account',name:'Guest Account',stamps,redeemed:0,customerId}];
 state.workspace.tickets[0].memberId='member-account';
}
test('staff redeem a reward only inside the account owner’s visit before handover',async({page,t,state})=>{
 state.role='operator';seed(state,8);state.workspace.tickets[0].status='ready';state.workspace.tickets[0].readyAt=Date.now()-60000;
 await page.goto('/?view=shift');
 await openStage(page,t,'ready');
 await expect(page.getByText(t('Confirm customer’s loyalty card','أكّد كارت ولاء العميل'))).toHaveCount(0);
 const reward=page.getByRole('group',{name:t('Loyalty reward','مكافأة الولاء')});
 await expect(reward).toContainText('8/8');
 await reward.getByRole('button',{name:t('Redeem with this visit','استبدل مع الزيارة دي')}).click();
 await page.getByRole('alertdialog').getByRole('button',{name:t('Yes, redeem','أيوه، استبدل')}).click();
 await expect(page.getByText(t('Loyalty reward used on this visit','مكافأة الولاء اتصرفت في الزيارة دي'))).toBeVisible();
 expect(state.posts.at(-1)?.body.command).toEqual({action:'visit.redeem',id:'ticket-one'});
 expect(state.workspace.members[0].stamps).toBe(0);
 await page.getByRole('button',{name:t('Hand over','سلّم'),exact:true}).click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('collected');
 await noOverflow(page);
});
test('owner sees counted visits and can cancel one with a reason',async({page,t,state})=>{
 seed(state,3);Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()-1000,loyaltyAward:{memberId:'member-account',programVersion:0,visit:3,note:'',at:Date.now()-1000}});
 await page.goto('/?view=settings-loyalty');
 const activity=page.getByRole('region',{name:t('Loyalty activity','نشاط الولاء')});
 await expect(activity.getByRole('definition').first()).toHaveText('1');
 await expect(activity).toContainText('A-001');
 await expect(page.getByRole('region',{name:t('Members','الأعضاء')})).toContainText(t('Loyalty account','حساب ولاء'));
 await activity.getByRole('button',{name:t('Cancel visit','إلغاء الزيارة')}).click();
 const question=page.getByRole('alertdialog'),submit=question.getByRole('button',{name:t('Cancel visit','إلغاء الزيارة')});
 await question.getByRole('textbox').fill(' x ');await expect(submit).toBeDisabled();
 await question.getByRole('textbox').fill('Duplicate test visit');await submit.click();
 await expect(activity).toContainText('Duplicate test visit');
 expect(state.posts.at(-1)?.body.command).toEqual({action:'loyalty.void',id:'ticket-one',reason:'Duplicate test visit'});
 expect(state.workspace.members[0].stamps).toBe(2);
 await noOverflow(page);
});
