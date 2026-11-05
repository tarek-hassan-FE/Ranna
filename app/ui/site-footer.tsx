import { ArrowUpRight, ArrowUp, Mail } from "lucide-react";
import Brand from "./ranna-brand";
import { legal } from "../../lib/legal";
type T = (en: string, ar: string) => string;
export default function SiteFooter({ t, landing = false }: { t: T; landing?: boolean }) {
  const lang = t("?lang=en", "");
  const anchor = (id: string) => `${landing ? "" : "/"}#${id}`;
  return <footer className="rnp-site-footer" id="contact"><div className="rnp-footer-inner">
    <div className="rnp-footer-lead"><div><span className="rnp-eyebrow">{t("LESS WAITING. MORE LIVING.", "انتظار أقل. ووقت أكتر ليك.")}</span><h2>{t("A little ring.", "رنّة صغيرة.")}<br/><em>{t("A better rhythm.", "ويوم ماشي أحسن.")}</em></h2></div><a className="rnp-btn yellow" href="/guest">{t("Find a car wash", "اكتشف مراكز الغسيل")}<ArrowUpRight size={20}/></a></div>
    <div className="rnp-footer-columns"><div className="rnp-footer-about"><Brand light/><p>{t("Connecting car wash centers and their guests through clear services, smoother visits and reasons to return. In Arabic and English.", "صلة وصل بين مراكز الغسيل وعملائها: خدمات واضحة، زيارات أسهل، وأسباب للرجوع. بالعربي والإنجليزي.")}</p><small>{t(legal.operatorEn, legal.operatorAr)}</small></div>
      <nav aria-label={t("Explore Ranna", "اكتشف رنّة")}><h3>{t("Explore", "اكتشف")}</h3><a href="/guest">{t("Find a car wash", "اكتشف مراكز الغسيل")}</a><a href={anchor("partners")}>{t("Become a partner", "انضم كشريك")}</a><a href={anchor("how")}>{t("How it works", "بتشتغل إزاي")}</a><a href={anchor("dashboard")}>{t("Owner dashboard", "لوحة المالك")}</a><a href={anchor("pricing")}>{t("Packages & free trial", "الباقات والتجربة المجانية")}</a><a href={anchor("questions")}>{t("Questions", "أسئلة شائعة")}</a></nav>
      <nav aria-label={t("Legal information", "معلومات قانونية")}><h3>{t("Your trust", "ثقتك تهمنا")}</h3><a href={`/privacy${lang}`}>{t("Privacy notice", "سياسة الخصوصية")}</a><a href={`/terms${lang}`}>{t("Terms of use", "شروط الاستخدام")}</a><a href={`/privacy${lang}#storage`}>{t("Cookies & device storage", "الكوكيز وتخزين الجهاز")}</a><a href={`/privacy${lang}#choices`}>{t("Your data choices", "اختيارات بياناتك")}</a></nav>
      <div className="rnp-footer-contact"><h3>{t("Let’s talk", "خلّينا نتكلم")}</h3><p>{t("Questions, support or a privacy request? Reach the person building Ranna.", "عندك سؤال أو طلب دعم أو خصوصية؟ كلم مطوّر رنّة.")}</p><a href={`mailto:${legal.contactEmail}`}><Mail size={16}/><span dir="ltr">{legal.contactEmail}</span></a><small>{t("No card. No automatic charges.", "من غير بطاقة أو خصم تلقائي.")}</small></div>
    </div><div className="rnp-footer-bottom"><span>© 2026 Ranna · رنّة</span><span>{t("Made for a calmer day · Egypt", "لشغل أهدى كل يوم · مصر")}</span><a href="#top">{t("Back to top", "أول الصفحة")}<ArrowUp size={16}/></a></div><div className="rnp-footer-wordmark" aria-hidden="true">ranna<span>رنّة</span></div>
  </div></footer>;
}
