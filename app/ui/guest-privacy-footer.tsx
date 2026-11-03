import LegalLinks from "./legal-links";

type T = (en: string, ar: string) => string;

export default function GuestPrivacyFooter({ t }: { t: T }) {
  return <footer className="guest-privacy-footer" aria-label={t("Privacy and terms", "الخصوصية والشروط")}>
    <p className="guest-privacy-copy">{t(
      "Only this centre’s team uses your details to manage your visit. This device remembers them for 90 days. No marketing messages.",
      "بياناتك متاحة لفريق المركز لتنظيم زيارتك. الجهاز بيفتكرها لمدة 90 يوم. من غير رسائل تسويقية.",
    )}</p>
    <LegalLinks t={t}/>
  </footer>;
}
