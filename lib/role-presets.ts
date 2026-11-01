export const rolePresets = [
  {id:"reception",name:"Check-in",ar:"الاستقبال",permissions:["cashier"],detail:"Create visits, manage loyalty cards and review card linking.",detailAr:"إنشاء الزيارات وإدارة كروت الولاء ومراجعة ربط الكروت."},
  {id:"service",name:"Service team",ar:"فريق الخدمة",permissions:["counter"],detail:"Call customers, start service, update tickets and complete handover.",detailAr:"نداء العملاء وبدء الخدمة وتحديث التذاكر وإتمام التسليم."},
  {id:"operator",name:"Reception & service",ar:"الاستقبال والخدمة",permissions:["cashier","counter"],detail:"Reception and service together, without business settings.",detailAr:"صلاحيات الاستقبال والخدمة مع بعض، من غير إعدادات النشاط."},
  {id:"manager",name:"Operations manager",ar:"مدير العمليات",permissions:["admin"],detail:"All operations, employees, shifts, loyalty, promotions and business settings.",detailAr:"كل العمليات والموظفين والورديات والولاء والعروض وإعدادات النشاط."},
] as const;
