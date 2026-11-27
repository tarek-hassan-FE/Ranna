"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ReceiptText } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { isVehicleBusiness } from "../../lib/vehicle";
import Brand from "./ranna-brand";
import "./owner-onboarding.css";

type Translate = (en: string, ar: string) => string;
type Question = "name" | "branch" | "waitlist";

type Props = {
  state: Workspace;
  t: Translate;
  run: (command: Command) => Promise<Workspace | null>;
  busy: boolean;
  languageButton: ReactNode;
  signOut: () => void;
  finish: () => void;
};

export default function OwnerOnboarding({ state, t, run, busy, languageButton, signOut, finish }: Props) {
  const business = state.business;
  const vehicle = isVehicleBusiness(state);
  const progress = business.setupDraft;
  const savedName = progress?.name ?? (business.name === "Your business" ? "" : business.name);
  const savedBranch = progress?.branch ?? (business.branch === "Egypt" ? "" : business.branch);
  const [name, setName] = useState(savedName);
  const [branch, setBranch] = useState(savedBranch);
  const [waitlist, setWaitlist] = useState(business.onboarding?.waitlist ?? business.waitlist);
  const [question, setQuestion] = useState<Question>(() => {
    if (!vehicle && progress?.branch) return "waitlist";
    return savedName ? "branch" : "name";
  });
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [question]);

  const titles = {
    name: t("What name should customers see?", "تحب اسم المركز يظهر إزاي للعملاء؟"),
    branch: t("Which branch are you setting up?", "بتجهّز أنهي فرع؟"),
    waitlist: t("Do you use a waiting list?", "بتستخدم قائمة انتظار؟"),
  };
  const positions = { name: 1, branch: 2, waitlist: 3 };
  const count = vehicle ? 2 : 3;
  const position = positions[question];
  const last = position === count;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (busy) return;
    const result = await run({
      action: "business.setup",
      name: name.trim(),
      ...(question !== "name" ? { branch: branch.trim() } : {}),
      ...(question === "waitlist" ? { waitlist } : {}),
    });
    if (!result) {
      setError(t(
        "We couldn’t save this step. Your answer is still here. Try again.",
        "الخطوة ماتحفظتش. إجابتك لسه موجودة، جرّب تاني.",
      ));
      return;
    }
    if (last) finish();
    else setQuestion(question === "name" ? "branch" : "waitlist");
  }

  return <div className="owner-onboarding" dir={t("ltr", "rtl")}>
    <header className="onboarding-header">
      <Brand />
      {languageButton}
      <button type="button" onClick={signOut} disabled={busy}>{t("Sign out", "تسجيل الخروج")}</button>
    </header>
    <main className="onboarding-main">
      <form className="onboarding-content" onSubmit={submit} aria-busy={busy}>
        <p className="onboarding-progress">{t(`Step ${position} of ${count}`, `الخطوة ${position} من ${count}`)}</p>
        <h1 ref={heading} tabIndex={-1}>{titles[question]}</h1>
        {question === "name" && <p className="onboarding-description">{t("Use the name guests know. It appears on their tickets.", "اكتب الاسم اللي العملاء عارفينه. هيظهر على تذاكرهم.")}</p>}
        {question === "branch" && <p className="onboarding-description">{t("If you have one location, you can call it Main branch.", "لو عندك مكان واحد، ممكن تسمّيه الفرع الرئيسي.")}</p>}
        <div className="onboarding-fields">
          {question === "name" && <label>
            {t("Display name", "الاسم اللي هيظهر للعملاء")}
            <input name="name" dir="auto" autoComplete="organization" required pattern=".*\S.*" maxLength={60}
              placeholder={t("e.g. Blue Bay Wash", "مثلاً: بلو باي لغسيل السيارات")} value={name} disabled={busy}
              onChange={event => setName(event.target.value)} />
          </label>}
          {question === "branch" && <label>
            {t("Branch name", "اسم الفرع")}
            <input name="branch" dir="auto" required pattern=".*\S.*" maxLength={70}
              placeholder={t("e.g. Maadi", "مثلاً: المعادي")} value={branch} disabled={busy}
              onChange={event => setBranch(event.target.value)} />
          </label>}
          {question === "waitlist" && <div className="onboarding-switch">
            <div>
              <b id="setup-waitlist">{t("Waiting list", "قائمة الانتظار")}</b>
              <p id="setup-waitlist-state">{waitlist ? t("On · staff can add guests to the queue.", "شغّالة · الفريق يقدر يضيف عملاء للدور.") : t("Off · staff can still create pickup tickets if enabled.", "متوقفة · الفريق يقدر يعمل تذاكر استلام لو مفعّلة.")}</p>
            </div>
            <button type="button" className={`toggle ${waitlist ? "on" : ""}`} role="switch" aria-checked={waitlist}
              aria-labelledby="setup-waitlist" aria-describedby="setup-waitlist-state" disabled={busy}
              onClick={() => setWaitlist(!waitlist)}><span /></button>
          </div>}
        </div>
        {question !== "waitlist" && <aside className="onboarding-preview" aria-label={t("Guest ticket preview", "معاينة تذكرة العميل")}>
          <ReceiptText size={22} aria-hidden="true" />
          <div>
            <small>{t("Guest ticket preview", "معاينة تذكرة العميل")}</small>
            <b dir="auto">{name.trim() || t("Your business name", "اسم نشاطك")}</b>
            {branch.trim() && <span dir="auto">{branch.trim()}</span>}
          </div>
        </aside>}
        {error && <p className="onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-actions">
          {question !== "name" && <button type="button" className="onboarding-back" disabled={busy}
            onClick={() => { setError(""); setQuestion(question === "waitlist" ? "branch" : "name"); }}>
            <ArrowLeft size={18} aria-hidden="true" />{t("Back", "رجوع")}
          </button>}
          <button className="onboarding-next" disabled={busy}>
            {busy ? t("Saving…", "بنحفظ…") : last ? (branch.trim() ? t(`Set up ${branch.trim()}`, `جهّز ${branch.trim()}`) : t("Finish setup", "خلّص الإعداد")) : t("Continue", "كمّل")}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </form>
    </main>
    <footer className="onboarding-footer">
      <a href="/privacy">{t("Privacy", "الخصوصية")}</a>
      <a href="/terms">{t("Terms", "الشروط")}</a>
    </footer>
  </div>;
}
