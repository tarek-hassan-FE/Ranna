"use client";

import { useId, useState } from "react";
import { ArrowUpRight, ChartNoAxesCombined, Clock3, Users } from "lucide-react";

type T = (en: string, ar: string) => string;

export default function LandingDashboard({ t }: { t: T }) {
  const [view, setView] = useState(0);
  const id = useId();
  const views = [t("Today’s operations", "تشغيل النهارده"), t("Team workload", "توزيع شغل الفريق"), t("Monthly performance", "أداء الشهر")];
  const metrics = [
    [["4 / 1", "Waiting / called", "مستني دوره / تم النداء"], ["6", "In service", "في الخدمة"], ["2", "Ready for pickup", "جاهز للاستلام"], ["28", "Completed today", "تم تسليمها اليوم"], ["24", "Median service · min", "وسيط مدة الخدمة · دقيقة"], ["12", "Longest wait · min", "أطول انتظار · دقيقة"]],
    [["3", "Assigned employees", "موظفين مرتبطين بطلبات"], ["1", "Available employee", "موظف متاح"], ["28", "Handovers today", "تسليمات النهارده"]],
    [["612", "Confirmed visits", "زيارات مؤكدة"], ["574", "Completed visits", "زيارات مكتملة"], ["186", "Returning visits", "زيارات متكررة"]],
  ];
  return <div className="rnp-dashboard-explorer">
    <div className="rnp-dashboard-controls" role="group" aria-label={t("Explore dashboard previews", "استكشف أمثلة لوحات المتابعة")}>
      {views.map((label, i) => <button type="button" key={label} aria-pressed={view === i} aria-controls={`${id}-panel`} onClick={() => setView(i)}>{label}</button>)}
    </div>
    <div className="rnp-dashboard-layout" id={`${id}-panel`}>
      <div className="rnp-dashboard-sample" role="region" aria-label={views[view]}>
        <div className="rnp-dashboard-heading"><div><span>RANNA / {t("OWNER", "المالك")}</span><h3>{views[view]}</h3></div><span className="rnp-sample">{t("ILLUSTRATIVE DATA", "بيانات توضيحية")}</span></div>
        <div className="rnp-dashboard-metrics">{metrics[view].map(([value, en, ar]) => <div key={en}><span>{t(en, ar)}</span><strong dir="ltr">{value}</strong></div>)}</div>
        {view === 0 ? <div className="rnp-dashboard-attention"><Clock3 size={20} aria-hidden="true" /><div><b>{t("Two cars are ready for handover", "عربيتين جاهزين للتسليم")}</b><p>{t("Check collection before the next arrival.", "تابع التسليم قبل وصول العربية الجاية.")}</p></div></div> : view === 1 ? <div className="rnp-dashboard-workers">{[["Omar", "عمر", "In service · A–042", "في الخدمة · A–042", "8"], ["Ali", "علي", "In service · A–043", "في الخدمة · A–043", "7"], ["Mona", "منى", "In service · A–044", "في الخدمة · A–044", "7"], ["Hassan", "حسن", "Available", "متاح", "6"]].map(([en, ar, status, statusAr, total]) => <div key={en}><span className="rnp-worker-avatar" aria-hidden="true"><Users size={17} /></span><b>{t(en, ar)}</b><span>{t(status, statusAr)}</span><small>{total} {t("handovers", "تسليمات")}</small></div>)}</div> : <div className="rnp-monthly-preview"><ChartNoAxesCombined size={28} aria-hidden="true" /><div><b>{t("From activity to a monthly record", "من حركة يومية لسجل شهري")}</b><p>{t("Visit trends · Wait and service medians · Employee performance · CSV exports", "اتجاه الزيارات · وسيط الانتظار والخدمة · أداء الموظفين · تصدير CSV")}</p></div></div>}
        <small className="rnp-dashboard-disclaimer">{t("Sample interface and numbers, not customer results. Daily metrics use recent retained activity. Monthly reporting requires Business; employee assignment requires Growth or Business.", "شكل وأرقام للتوضيح، مش نتائج عملاء. أرقام اليوم من حركة التشغيل الأخيرة المحتفظ بيها. التقارير الشهرية ضمن الأعمال؛ تعيين الموظفين ضمن النمو والأعمال.")}</small>
      </div>
      <div className="rnp-dashboard-decision" aria-live="polite" aria-atomic="true"><span className="rnp-eyebrow">{t("WHAT THIS TELLS YOU", "الأرقام دي تقولك إيه")}</span><h3>{view === 0 ? t("Where is today getting stuck?", "شغل النهارده واقف فين؟") : view === 1 ? t("Who can take the next car?", "مين يستلم العربية الجاية؟") : t("What should change next month?", "إيه يتغيّر الشهر الجاي؟")}</h3><p>{view === 0 ? t("See the waiting line alongside service and handover. Use the longest current wait to spot guests who need attention, and median service time to understand today’s pace.", "شوف طابور الانتظار جنب الخدمة والتسليم. أطول انتظار حالي يوضح مين محتاج متابعة، ووسيط مدة الخدمة يساعدك تفهم إيقاع الشغل النهارده.") : view === 1 ? t("See who has an assigned car, who is available, and completed handovers per employee. Use that context with shifts and rotation to make the next assignment.", "شوف مين مرتبط بعربية، ومين متاح، وعدد التسليمات لكل موظف. استخدم الصورة دي مع الورديات وترتيب الدور لتعيين العربية الجاية.") : t("Review visit volume, returning visits and service timings across the month. Export records to compare periods and decide where your process needs work.", "راجع حجم الزيارات والزيارات المتكررة ومدد الخدمة خلال الشهر. صدّر السجلات علشان تقارن الفترات وتحدّد فين طريقة الشغل محتاجة تحسين.")}</p><a href="#pricing">{t("Find the right package", "شوف الباقة المناسبة")}<ArrowUpRight size={17} /></a></div>
    </div>
  </div>;
}
