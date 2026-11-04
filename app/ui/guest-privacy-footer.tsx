import LegalLinks from "./legal-links";

type T = (en: string, ar: string) => string;

export default function GuestPrivacyFooter({ t, discovery = false }: { t: T; discovery?: boolean }) {
  return <footer className="guest-privacy-footer" aria-label={t("Privacy and terms", "الخصوصية والشروط")}>
    <p className="guest-privacy-copy">{discovery ? t("Browse without an account. Bookings use your verified account and share your visit details with the center. Reviews publish only your rating and comment. Device visit history is kept for 90 days.", "تصفّح من غير حساب. الحجز بحساب مؤكد وبيشارك بيانات زيارتك مع المركز. التقييم بينشر درجتك وتعليقك بس. سجل الجهاز بيتحفظ 90 يوم.") : t(
      "Only this centre’s team uses your details to manage your visit. This device remembers them for 90 days. No marketing messages.",
      "بياناتك متاحة لفريق المركز لتنظيم زيارتك. الجهاز بيفتكرها لمدة 90 يوم. من غير رسائل تسويقية.",
    )}</p>
    <LegalLinks t={t}/>
  </footer>;
}
