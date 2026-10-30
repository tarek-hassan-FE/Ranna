import "./legal-links.css";
type T = (en: string, ar: string) => string;
export default function LegalLinks({ t }: { t: T }) {
  const suffix = t("?lang=en", "");
  return <p className="ranna-legal-links"><a href={`/privacy${suffix}`} target="_blank" rel="noopener noreferrer">{t("Privacy notice", "سياسة الخصوصية")}</a><span aria-hidden="true"> · </span><a href={`/terms${suffix}`} target="_blank" rel="noopener noreferrer">{t("Terms of use", "شروط الاستخدام")}</a></p>;
}
