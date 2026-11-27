export const settingsPages = [
  {view:"settings-home",en:"Settings",ar:"الإعدادات",help:"business"},
  {view:"settings-policy",en:"Center policy",ar:"سياسة المركز",help:"waiting",ownerOnly:true},
  {view:"settings",en:"Center profile",ar:"بيانات المركز",help:"business"},
  {view:"settings-services",en:"Service menu",ar:"قائمة الخدمات",help:"services",ownerOnly:true},
  {view:"settings-waiting",en:"Waiting & check-in",ar:"الانتظار وتسجيل العملاء",help:"waiting"},
  {view:"settings-loyalty",en:"Loyalty program",ar:"برنامج الولاء",help:"loyalty"},
  {view:"settings-shifts",en:"Employees & shifts",ar:"الموظفين والورديات",help:"shifts"},
  {view:"settings-promotions",en:"Promotions",ar:"العروض",help:"promotions"},
  {view:"settings-payments",en:"Payment instructions",ar:"تعليمات الدفع",help:"payments"},
  {view:"settings-timing",en:"Timing & follow-up",ar:"المدد والمتابعة",help:"timing"},
  {view:"settings-roles",en:"Roles & permissions",ar:"الأدوار والصلاحيات",help:"team",ownerOnly:true},
  {view:"settings-team",en:"Team access",ar:"صلاحيات الفريق",help:"team",ownerOnly:true},
  {view:"settings-plan",en:"Ranna plan",ar:"باقة رنّة",help:"plan",ownerOnly:true},
] as const;
export type SettingsView=typeof settingsPages[number]["view"];
export const permittedSettings=(role:string|undefined)=>role==="owner"?settingsPages:role==="admin"?settingsPages.filter(p=>!("ownerOnly" in p)):[];
