"use client";

import { useRef, type ReactNode } from "react";
import { ArrowUpRight, ArrowRight, Check } from "lucide-react";
import Doodle, { BellMark, Swash } from "./doodles";
import Brand from "./ranna-brand";
import SiteFooter from "./site-footer";
import { useLandingMotion } from "./landing-motion";
import "./site-footer.css";
import "./landing-scroll.css";
import "./launch.css";

type Props = { t: (en: string, ar: string) => string; language: string; languageButton: ReactNode; enter: (view: "overview" | "cashier" | "counter" | "waitlist" | "loyalty" | "settings") => void; showInfo: () => void };

export default function Landing({ t, languageButton }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useLandingMotion(root);
  return <div className="rnp" id="top" ref={root}>
    <div className="rnp-scroll-progress" aria-hidden="true" />
    <a className="rnp-skip" href="#main">{t("Skip to content", "انتقل للمحتوى")}</a>
    <header className="rnp-header"><Brand /><nav aria-label={t("Main navigation", "التنقل الرئيسي")}>
      <a href="#customers">{t("For customers", "للعملاء")}</a><a href="/partners">{t("For partners", "للشركاء")}</a><a href="/partners#pricing">{t("Partner plans", "باقات الشركاء")}</a><a href="/guest?tab=visits">{t("My visits", "زياراتي")}</a>
    </nav><div>{languageButton}<a className="rnp-btn ink" href="/auth">{t("Sign in", "تسجيل الدخول")}<ArrowUpRight size={16} /></a></div></header>
    <main id="main">
      <section className="rnp-hero"><div className="rnp-hero-inner">
        <div><span className="rnp-eyebrow">{t("YOUR NEXT WASH STARTS HERE", "غسلتك الجاية تبدأ من هنا")}</span>
          <h1>{t("Find your next car wash.", "اختار غسلتك الجاية.")}<br /><Swash>{t("Stay in the loop.", "وخليك متابع.")}</Swash></h1>
          <p>{t("Explore car wash centers and compare available services, prices and guest ratings. Choose your next wash, check in when you arrive, and follow your car through to collection.", "اكتشف مراكز الغسيل، وقارن الخدمات المتاحة والأسعار وتقييمات العملاء. اختار غسلتك الجاية، وسجّل دورك لما توصل، وتابع عربيتك لحد الاستلام.")}</p>
          <div className="rnp-actions"><a className="rnp-btn yellow" href="/guest">{t("Find a car wash", "اكتشف مراكز الغسيل")}<ArrowUpRight size={18} /></a><a className="rnp-btn outline" href="/partners">{t("I run a car wash", "أنا صاحب مركز غسيل")}<ArrowRight size={18} /></a></div>
          <small>{t("Browse without an account · Check in at the center · No app download needed", "تصفّح من غير حساب · سجّل دورك في المركز · من غير تنزيل تطبيق")}</small>
        </div>
        <div className="rnp-hero-art rnp-ink-art"><span className="rnp-ink-blob" aria-hidden="true" />
          <div className="rnp-ink-phone"><div className="rnp-ink-screen">
            <div className="rnp-ink-screen-head"><div><span>{t("YOUR VISIT", "زيارتك")}</span><span className="rnp-sample">{t("SAMPLE", "مثال")}</span></div><Doodle name="car" size={104} /></div>
            <div className="rnp-ink-ticket"><div><small>{t("Ticket", "تذكرة")}</small><b dir="ltr">A–042</b></div><span className="rnp-status">{t("In service", "في الخدمة")}</span></div>
            <p className="rnp-ink-service">{t("Wash + interior clean", "غسيل وتنظيف داخلي")}</p>
            <ol className="rnp-ink-timeline"><li className="done"><Check size={12} strokeWidth={3} aria-hidden="true" />{t("Checked in", "تم التسجيل")}</li><li className="now"><span aria-hidden="true" /><b>{t("Wash in progress", "الغسيل شغّال")}</b></li><li><span aria-hidden="true" />{t("Ready for collection", "جاهزة للاستلام")}</li></ol>
            <small className="rnp-ink-foot">{t("Keep this page open for updates", "خلّي الصفحة مفتوحة عشان التحديثات")}</small>
          </div></div>
          <div className="rnp-ink-note"><BellMark size={38} /><div><b>{t("Hear the little ring", "اسمع الرنّة")}</b><span>{t("Optional browser alerts, on supported devices.", "تنبيهات متصفح اختيارية، على الأجهزة المدعومة.")}</span></div></div>
        </div>
      </div></section>

      <section className="rnp-outcome-strip" aria-label={t("A better connection at every step", "تواصل أحسن في كل خطوة")}>
        {[t("Services worth discovering", "خدمات تستاهل تتشاف"), t("An easier arrival", "وصول أسهل"), t("Guests who stay in the loop", "عميل متابع معاك"), t("A reason to visit again", "سبب للزيارة الجاية")].map(text => <span key={text}><Check size={17} aria-hidden="true" />{text}</span>)}
      </section>

      <section className="rnp-section rnp-customer-benefits" id="customers"><span className="rnp-eyebrow">{t("FOR CUSTOMERS", "للعملاء")}</span><h2>{t("A better wash starts with a clearer choice.", "غسلة أحسن تبدأ باختيار أوضح.")}</h2><div className="rnp-grid three">
        {[
          { doodle: "pin" as const, en: "Choose with more confidence", ar: "اختار وإنت مطمّن", desc: "Browse enrolled centers and see available services, listed prices and reviews tied to completed visits. Availability depends on participating centers.", descAr: "تصفّح المراكز المشتركة وشوف الخدمات المتاحة والأسعار المعلنة وتقييمات مرتبطة بزيارات مكتملة. التوفّر حسب المراكز المشاركة." },
          { doodle: "ticket" as const, en: "Plan your visit with a clearer picture", ar: "خطّط لزيارتك بصورة أوضح", desc: "Check the center’s estimated wait where available, then join the queue when you arrive. Online booking is paused until online payment is available. Wait estimates can change.", descAr: "شوف الانتظار المتوقع للمركز لو متاح، وسجّل دورك لما توصل. الحجز الإلكتروني متوقف لحد ما الدفع الإلكتروني يتاح. وقت الانتظار تقديري وممكن يتغيّر." },
          { doodle: "car" as const, en: "Follow your wash from your phone", ar: "تابع غسيلك من موبايلك", desc: "Your private ticket keeps you updated through service and readiness. Optional browser alerts depend on your device and permissions. Your center confirms collection.", descAr: "تذكرتك الخاصة بتعرّفك حالة الخدمة ولما العربية تجهز. تنبيهات المتصفح اختيارية وحسب جهازك وموافقتك. والمركز بيأكد التسليم الفعلي." },
        ].map(({ doodle, en, ar, desc, descAr }) => <article key={en}><Doodle name={doodle} size={80} /><h3>{t(en, ar)}</h3><p>{t(desc, descAr)}</p></article>)}
      </div><div className="rnp-actions"><a className="rnp-btn ink" href="/guest">{t("Explore car wash centers", "تصفّح مراكز الغسيل")}<ArrowUpRight size={18} /></a><a className="rnp-btn outline" href="/guest?tab=visits">{t("Open my visits", "افتح زياراتي")}</a></div><small>{t("Pay the center using its available payment methods. Ranna does not collect wash payments online. Saved visit history is specific to this browser and device.", "ادفع للمركز بطرق الدفع المتاحة عنده. رنّة مش بتحصّل ثمن الغسيل أونلاين. سجل الزيارات المحفوظ خاص بالمتصفح والجهاز ده.")}</small></section>

      <section className="rnp-section" id="how"><span className="rnp-eyebrow">{t("YOUR NEXT VISIT", "زيارتك الجاية")}</span><h2>{t("Choose. Check in. Stay in the loop.", "اختار. سجّل وصولك. وتابع.")}</h2><ol className="rnp-steps">{[["Find your center", "اختار مركزك", "Compare available services, prices and completed-visit reviews.", "قارن الخدمات المتاحة والأسعار وتقييمات الزيارات المكتملة."], ["Check in on arrival", "سجّل دورك لما توصل", "Use the center’s entrance QR and confirm your vehicle details.", "امسح كود المركز وأكّد بيانات عربيتك."], ["Follow your wash", "تابع غسيل عربيتك", "Open your private ticket to follow progress and readiness, then collect from the team.", "افتح تذكرتك الخاصة وتابع الحالة لحد ما تجهز، واستلم عربيتك من الفريق."]].map(([en,ar,desc,descAr])=><li key={en}><h3>{t(en,ar)}</h3><p>{t(desc,descAr)}</p></li>)}</ol></section>
      <section className="rnp-partner-intro" id="partners"><div className="rnp-section"><span className="rnp-eyebrow">{t("FOR CAR WASH CENTERS", "لأصحاب مراكز الغسيل")}</span><h2>{t("Your next regular could start here.", "عميلك الدائم الجاي ممكن يبدأ من هنا.")}</h2><p className="rnp-intro">{t("Put your center in front of drivers, bring your team together and give guests a reason to return. Explore the Ranna partner experience.", "عرّف العملاء بمركزك، وخلّي فريقك متابع مع بعض، وادّيهم سبب يرجعوا. اكتشف تجربة شركاء رنّة.")}</p><div className="rnp-actions"><a className="rnp-btn ink" href="/partners">{t("Explore Ranna for partners", "اكتشف رنّة للشركاء")}<ArrowUpRight size={18}/></a></div></div></section>
      <section className="rnp-section" id="questions"><span className="rnp-eyebrow">{t("BEFORE YOUR NEXT WASH", "قبل غسلتك الجاية")}</span><h2>{t("A few things to know.", "حاجات تحب تعرفها.")}</h2>{[
          ["How do I book my next wash?", "أحجز غسلتي الجاية إزاي؟", "Explore centers without an account. Open a center to check its available services, prices, ratings and estimated wait, then join the queue when you arrive. Online booking is paused until online payment is available. Ranna does not currently offer fixed appointment slots; follow your ticket and the center’s instructions.", "تصفّح المراكز من غير حساب. افتح المركز وشوف خدماته وأسعاره وتقييماته والانتظار المتوقع، وسجّل دورك لما توصل. الحجز الإلكتروني متوقف لحد ما الدفع الإلكتروني يتاح. رنّة مش بتوفّر مواعيد ثابتة حاليًا؛ تابع تذكرتك وتعليمات المركز."],
          ["Can I review a center and earn rewards?", "أقدر أقيّم المركز وأجمع مكافآت؟", "A verified customer account and an eligible completed visit are required to publish a review. Loyalty rewards are available at participating centers with the feature enabled; their eligibility and expiry rules apply. Reviews show your rating and comment publicly.", "نشر تقييم محتاج حساب عميل مؤكد وزيارة مكتملة مستحقة. مكافآت الولاء متاحة عند المراكز اللي مفعّلة الميزة، وبتطبق شروط الاستحقاق والصلاحية عندهم. تقييمك وتعليقك بيظهروا للناس."],
          ["Do customers need to download an app?", "العميل لازم ينزّل تطبيق؟", "No. The private visit ticket opens in the browser without an account. Joining loyalty requires a verified customer account. Optional browser notifications depend on permission, browser, device and network; iPhone may require adding the ticket to the Home Screen.", "لأ. تذكرة الزيارة الخاصة بتفتح في المتصفح من غير حساب. الاشتراك في الولاء محتاج حساب عميل مؤكد. تنبيهات المتصفح الاختيارية حسب الموافقة والمتصفح والجهاز والشبكة؛ آيفون ممكن يحتاج إضافة التذكرة للشاشة الرئيسية."],
        ].map(([en,ar,desc,descAr])=><details key={en}><summary>{t(en,ar)}</summary><p>{t(desc,descAr)}</p></details>)}</section>
      <section className="rnp-final"><div className="rnp-section"><Doodle name="bell" size={112} /><h2>{t("A clearer visit starts here.", "زيارة أوضح تبدأ من هنا.")}</h2><p>{t("Explore participating car wash centers and plan your next wash.", "اكتشف مراكز الغسيل المشاركة وخطّط لغسلتك الجاية.")}</p><a className="rnp-btn ink" href="/guest">{t("Find a car wash", "اكتشف مراكز الغسيل")}<ArrowUpRight size={18}/></a></div></section>
    </main><SiteFooter t={t} landing/>
  </div>;
}
