import {test,expect,noOverflow, finishSetupAtCounter } from "./fixtures";
import type {DailyClose} from "../../lib/daily-close";

const main="00000000-0000-4000-8000-000000000011";
const branch="00000000-0000-4000-8000-000000000012";
const visit="00000000-0000-4000-8000-000000000013";

test("handover is available to the designated receptionist and the service team",async({page,state,t})=>{
  state.branches=[{id:main,name:"Maadi"},{id:branch,name:"New Cairo"}];
  state.role="cashier";
  const ticket=state.workspace.tickets[0];
  Object.assign(ticket,{status:"ready",readyAt:Date.now(),plate:"QA123",washPassId:main,services:{currency:"EGP",note:"",total:20000,items:[
    {id:main,title:"Exterior wash",icon:"wash",price:15000},
    {id:branch,title:"Wax",icon:"polish",price:5000},
  ]}});
  state.coverage={ [ticket.id]:{coveredPrice:15000,state:"reserved"} };
  await page.goto("/?view=shift&id=ready&branch="+branch);
  const card=page.locator(".shift-card");
  const handover=page.getByRole("button",{name:t("Hand over","سلّم"),exact:true});
  // The card shows a short line; the full explanation sits behind its ⓘ button.
  await expect(card.locator(".shift-waiting-note")).toContainText(t("Ask a colleague to hand over","اطلب من زميل يسلّمها"));
  const explain=card.locator(".shift-waiting-note").getByRole("button",{name:t("Explain","اشرح")});
  const detail=card.locator(".shift-waiting-note .more-info-detail");
  await expect(detail).toBeHidden();
  await explain.click();
  await expect(explain).toHaveAttribute("aria-expanded","true");
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(t("Ask your service team","اطلب من فريق الخدمة"));
  await expect(handover).toHaveCount(0);

  state.permissions=["cashier","vehicle_handover"];
  await page.reload();
  await expect(card).toContainText(t("50 EGP","50 ج.م"));
  await expect(handover).toBeVisible();
  await expect(page.getByRole("button",{name:t("Mark ready","جاهزة"),exact:true})).toHaveCount(0);
  await noOverflow(page);
  await handover.click();
  await expect.poll(()=>state.workspace.tickets[0].status).toBe("collected");
  expect(state.posts.at(-1)?.body.command).toMatchObject({action:"ticket.status",status:"collected"});

  state.role="counter";
  state.permissions=["counter"];
  state.workspace.tickets[0].status="ready";
  await page.reload();
  await expect(handover).toBeVisible();
});

// f579fd9 (PR #106) compacted the Overview setup guide: one current action with an Open link and a
// numbered step list with a text status for each step, instead of a progress bar and a link per step.
test("optional branch setup shows progress and scoped settings links after intake",async({page,state,t})=>{
  state.branches=[{id:main,name:"Maadi"},{id:branch,name:"New Cairo"}];
  state.workspace.business.branch="New Cairo";
  state.workspace.business.servicesEnabled=true;
  state.workspace.business.services={revision:1,hiddenIds:[branch],items:[
    {id:main,title:"Exterior wash",price:15000,active:true,icon:"wash"},
    {id:branch,title:"Wax",price:5000,active:true,icon:"polish"},
  ]};
  state.workspace.guests.push({id:visit,number:1,createdAt:Date.now(),status:"waiting",name:"",size:1});
  state.members.push({id:visit,email:"desk@example.com",role:"cashier",role_ids:[],revoked_at:null,branchIds:[main]});
  await page.goto("/?view=overview&branch="+branch);
  const summary=page.getByRole("region",{name:t("Optional branch setup","إعدادات إضافية للفرع")});
  const steps=summary.getByRole("list",{name:t("Branch setup progress","تقدّم إعداد الفرع")}).getByRole("listitem");
  const status={current:t("Current step","الخطوة الحالية"),complete:t("Complete","تم"),pending:t("Pending","لسه"),unavailable:t("Unavailable","مش متاح")};
  const labels=[t("Check-in","الاستقبال"),t("Services","الخدمات"),t("Team","الفريق")];
  const expectSteps=(...states:(keyof typeof status)[])=>expect(steps).toHaveText(states.map((state,i)=>`${i+1}. ${labels[i]}${status[state]}`));
  // The branch-hidden Wax item still leaves a visible menu, and the cashier only has access to Maadi.
  await expectSteps("current","complete","pending");
  await expect(summary.getByRole("link")).toHaveCount(1);
  await expect(summary.getByRole("link",{name:t("Publish your center policy","انشر سياسة المركز")})).toHaveAttribute("href",`/?view=settings-policy&returnBranch=${branch}&branch=${main}`);

  state.workspace.business.branch="New Cairo East";
  state.workspace.business.placePolicy={ar:"يرجى تسليم المفتاح للاستقبال.",en:"",assisted:false,version:"00000000-0000-4000-8000-0000000000aa"};
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".page-heading")).toContainText("New Cairo East");
  await expect(summary).toHaveCount(1);
  await expect(page.getByRole("region",{name:t("Daily totals","إجماليات اليوم")})).toHaveCount(1);
  await expectSteps("complete","complete","current");
  await expect(summary.getByRole("link",{name:t("Set up service menu","اضبط قائمة الخدمات")})).toHaveCount(0);
  await expect(summary.getByRole("link",{name:t("Set up team access","اضبط صلاحيات الفريق")})).toHaveAttribute("href",`/?view=settings-team&id=team-setup&branch=${branch}`);
  await noOverflow(page);
  await summary.getByRole("button",{name:t("Hide","اخفي"),exact:true}).click();
  await page.reload();
  const show=page.getByRole("button",{name:t("Show branch setup","اعرض إعداد الفرع")});
  await expect(show).toBeVisible();

  state.selectedPlan="starter";
  delete state.workspace.business.placePolicy;
  await page.goto("/?view=overview&branch="+main);
  await expectSteps("current","unavailable","complete");
  await expect(summary.getByRole("link")).toHaveCount(1);
  await page.goto("/?view=overview&branch="+branch);
  await show.click();
  await expectSteps("current","unavailable","pending");
  await noOverflow(page);
});

test("optional branch setup disappears once every step is complete",async({page,state,t})=>{
  state.branches=[{id:main,name:"Maadi"},{id:branch,name:"New Cairo"}];
  Object.assign(state.workspace.business,{
    placePolicy:{ar:"يرجى تسليم المفتاح للاستقبال.",en:"",assisted:false,version:"00000000-0000-4000-8000-0000000000aa"},
    servicesEnabled:true,
    services:{revision:1,hiddenIds:[],items:[{id:main,title:"Exterior wash",price:15000,active:true,icon:"wash"}]},
    assignmentEnabled:false,
  });
  state.members.push({id:visit,email:"desk@example.com",role:"cashier",role_ids:[],revoked_at:null,branchIds:[branch]});
  const staff=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/staff");
  await page.goto("/?view=overview&branch="+branch);
  await staff;
  await expect(page.getByRole("region",{name:t("Daily totals","إجماليات اليوم")})).toHaveCount(1);
  await expect(page.getByRole("region",{name:t("Optional branch setup","إعدادات إضافية للفرع")})).toHaveCount(0);
  // Hiding an unfinished card leaves a "Show" link; a finished branch has nothing to show, so the link goes too.
  await page.evaluate(key=>localStorage.setItem(key,"1"),"ranna-branch-readiness:"+branch);
  const reloadedStaff=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/staff");
  await page.reload();
  await reloadedStaff;
  await expect(page.getByRole("region",{name:t("Daily totals","إجماليات اليوم")})).toHaveCount(1);
  await expect(page.getByRole("button",{name:t("Show branch setup","اعرض إعداد الفرع")})).toHaveCount(0);
});

test("overview distinguishes employees outside the active shift",async({page,state,t})=>{
  state.role="admin";
  state.workspace.business.rotation={mode:"round_robin",shiftId:"evening"};
  state.workspace.employees=[
    {id:"morning-worker",name:"Mina",order:1,availability:"available",shiftIds:["morning"]},
    {id:"evening-worker",name:"Nour",order:2,availability:"available",shiftIds:["evening"]},
  ];
  await page.goto("/?view=overview");
  await expect(page.locator(".employee-summary > div").filter({hasText:"Mina"})).toContainText(t("Outside active shift","خارج الوردية النشطة"));
  await expect(page.locator(".employee-summary > div").filter({hasText:"Nour"})).toContainText(t("Available","متاح"));
});

test("Overview shows daily totals and My shift opens the exact live visit from its activity",async({page,state,t})=>{
  state.branches=[{id:main,name:"Maadi"},{id:branch,name:"New Cairo"}];
  state.workspace.business.branch="New Cairo";
  state.role="admin";
  state.workspace.guests=[
    {id:visit,number:1,createdAt:Date.now(),status:"waiting",name:"",size:1,plate:"QA123"},
    {id:main,number:2,createdAt:Date.now(),status:"waiting",name:"",size:1,plate:"QA456"},
  ];
  await page.route("**/api/daily-close?*",async route=>{
    expect(route.request().headers()["x-ranna-branch"]).toBe(branch);
    const day=new URL(route.request().url()).searchParams.get("day")!;
    const data:DailyClose={day,branch:"New Cairo",today:true,activeShift:"Evening",
      totals:{outstanding:1,completed:1,skipped:1,cancelled:0,completedDue:5000,outstandingDue:0,unknown:1,approximate:0},
      passes:{sold:0,received:0,redeemed:1,coverage:15000,released:0},count:2,
      visits:[{id:visit,kind:"guest",number:1,plate:"QA123",status:"waiting",disposition:"outstanding",at:new Date().toISOString(),
        estimatedDate:false,quoted:null,covered:null,due:null,passState:null}]};
    return route.fulfill({json:data});
  });
  await page.goto("/?view=overview&branch="+branch);
  const totals=page.getByRole("region",{name:t("Daily totals","إجماليات اليوم")});
  await expect(totals).toContainText(t("Due at completed handovers","المطلوب عند التسليمات المكتملة"));
  await expect(totals).toContainText(t("50 EGP","50 ج.م"));
  await expect(totals).toContainText(t("150 EGP","150 ج.م"));
  await expect(page.getByRole("region",{name:t("Visit activity","حركة الزيارات")})).toHaveCount(0);
  await noOverflow(page);
  await page.goto("/?view=shift&branch="+branch);
  const activity=page.getByRole("region",{name:t("Visit activity","حركة الزيارات")});
  await expect(activity).toContainText("QA123");
  await expect(page.getByRole("region",{name:t("Daily totals","إجماليات اليوم")})).toHaveCount(0);
  await noOverflow(page);
  await page.getByRole("link",{name:t("Open in My shift","افتح في ورديتي")}).click();
  await expect(page.locator(".shift-card")).toHaveCount(1);
  await expect(page.locator(".shift-card")).toContainText("QA123");
  await expect(page).toHaveURL(new RegExp("branch="+branch));
});

test("owners preview local defaults before adding the three pilot branches",async({page,state,t})=>{
  state.branches=[{id:main,name:"Maadi"}];
  state.workspace.business.configured=false;
  state.workspace.business.pickup="Collect keys at reception";
  await page.goto("/?view=overview&branch="+main);
  const wizard=page.locator(".onboarding-content");
  const title=wizard.getByRole("heading",{level:1});
  const next=wizard.locator(".onboarding-next");
  await expect(title).toBeVisible();
  await wizard.getByLabel(t("Branch name","اسم الفرع"),{exact:true}).fill("Maadi");
  await next.click();
  await finishSetupAtCounter(page,t);
  await expect(page.locator(".page-heading")).toContainText("Maadi");

  await page.route("**/api/branches",async route=>{
    if(route.request().method()==="GET")
      return route.fulfill({json:{pickup:"Please collect your vehicle at reception · استلم عربيتك من الاستقبال",menuEnabled:false,policyPublished:false}});
    const {id,name}=route.request().postDataJSON();
    state.workspace.business.branch=name;
    state.branches!.push({id,name});
    return route.fulfill({json:{id}});
  });
  let active=main;
  for(const name of ["New Cairo","Sheikh Zayed","Heliopolis"]){
    await page.goto("/?view=settings&branch="+active);
    await page.getByText(t("Add a branch", "ضيف فرع جديد"), { exact: true }).click();
    const defaults=page.locator(".branch-defaults");
    await expect(defaults).toContainText("Please collect your vehicle at reception");
    await expect(defaults).toContainText(t("QR check-in requires key handover.","التسجيل بالكود بيحتاج تسليم المفتاح."));
    await expect(defaults).toContainText(t("5 min · staff confirm skips","5 د · الفريق يأكّد التخطي"));
    await expect(defaults).toContainText(t("Off until configured for this branch","متوقفة لحد ما تضبطها للفرع ده"));
    await page.getByLabel(t("Branch name or location","اسم الفرع أو المكان")).fill(name);
    await page.getByRole("button",{name:t("Add branch","ضيف فرع"),exact:true}).click();
    await expect(page.locator(".page-heading")).toContainText(name);
    active=state.branches!.at(-1)!.id;
    await expect(page).toHaveURL(new RegExp("view=overview&branch="+active));
    await noOverflow(page);
  }
});
