"use client";
import { useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { annualPrice, plans, planFeatures, type BillingCycle, type PlanId } from "../../lib/plans";
type T = (en: string, ar: string) => string;
export default function Pricing({ t, selected, cycle: initialCycle = "monthly", onSelect, busy = false }: {
  t: T; selected?: PlanId; cycle?: BillingCycle; onSelect?: (plan: PlanId, cycle: BillingCycle) => void; busy?: boolean;
}) {
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle);
  const format = (value: number) => value.toLocaleString(t("en-GB", "ar-EG-u-nu-latn"), { maximumFractionDigits: 2 });
  return <div className="pricing-content">
    <div className="pricing-switch" aria-label={t("Billing preference", "تفضيل الدفع")}>
      <button type="button" aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")}>{t("Monthly", "شهري")}</button>
      <button type="button" aria-pressed={cycle === "annual"} onClick={() => setCycle("annual")}>{t("Annual · save 10%", "سنوي · وفّر 10٪")}</button>
    </div>
    <div className="rnp-plan-grid">{plans.map(plan => {
      const amount = cycle === "annual" ? annualPrice(plan.price) : plan.price;
      const features = [
        t(`${plan.staff} team logins + owner`, `${format(plan.staff)} حسابات للفريق + صاحب النشاط`),
        t(`${plan.tickets.toLocaleString("en-GB")} visits / month`, `${format(plan.tickets)} زيارة / شهر`),
        t("QR check-in, queue & pickup", "تسجيل بالكود، انتظار واستلام"),
        t("Browser notifications & live dashboard", "تنبيهات المتصفح ولوحة متابعة مباشرة"),
        t("Guest directory & payment instructions", "دليل العملاء وتعليمات الدفع"),
        ...plan.features.map(feature => t(planFeatures[feature].en, planFeatures[feature].ar)),
        ...(plan.id === "business" ? [t("Optional monthly report emails · setup required", "إيميل تقارير شهري اختياري · محتاج إعداد")] : []),
      ];
      const current = selected === plan.id && initialCycle === cycle;
      const label = onSelect && current ? t("Current package", "الباقة الحالية") : onSelect ? t("Request package change", "اطلب تغيير الباقة") : t("Try free for 7 days", "جرّب مجانًا 7 أيام");
      return <article className={`pricing-card ${plan.id === "growth" ? "featured" : ""}`} key={plan.id}>
        <div className="pricing-card-top"><span className="pricing-number">0{plans.indexOf(plan) + 1} / RANNA</span><span className="pricing-tag">{current ? t("Current package", "الباقة الحالية") : plan.id === "growth" ? t("Our recommendation", "ترشيحنا ليك") : t("One location", "فرع واحد")}</span></div>
        <h3>{t(plan.name, plan.ar)}</h3><p className="pricing-price"><strong>{format(amount)}</strong><span>{t("EGP", "ج.م")} / {cycle === "annual" ? t("year", "سنة") : t("month", "شهر")}</span></p>
        <small>{t("Before applicable VAT · per location", "قبل ضريبة القيمة المضافة المطبقة · لكل فرع")}</small>
        <div className="pricing-perforation"/><ul>{features.map(feature => <li key={feature}><Check size={17} aria-hidden="true"/><span>{feature}</span></li>)}</ul>
        {onSelect ? <button type="button" className={`rnp-btn ${plan.id === "growth" ? "yellow" : "ink"}`} disabled={busy || current} onClick={() => onSelect(plan.id, cycle)}>{label}<Check size={17}/></button> : <a className={`rnp-btn ${plan.id === "growth" ? "yellow" : "ink"}`} href={`/auth?signup=1&plan=${plan.id}&cycle=${cycle}`}>{label}<ArrowUpRight size={17}/></a>}
      </article>;
    })}</div>
    <p className="pricing-disclosure">{t("7 days to try your selected package. No card, no charge, no automatic renewal. Online payments are not active. Feature, team and monthly visit limits apply now. Package changes require creator approval. Your current package stays active until approved. Approval does not restart the trial or reset monthly usage.", "7 أيام لتجربة باقتك المختارة. من غير بطاقة أو رسوم أو تجديد تلقائي. الدفع الإلكتروني مش مفعّل. حدود المميزات والفريق والزيارات الشهرية بتتطبق دلوقتي. تغيير الباقة محتاج موافقة صاحب المنتج. الباقة الحالية مستمرة لحد الموافقة، والموافقة مش بتعيد التجربة أو تصفر الاستهلاك.")}</p>
  </div>;
}
