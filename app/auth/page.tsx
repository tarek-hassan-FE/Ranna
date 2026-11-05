"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CarFront, Check, Mail, ShieldCheck, Sparkles, Store, Users } from "lucide-react";
import { useAuthCooldown } from "../ui/use-auth-cooldown";
import Brand from "../ui/ranna-brand";
import Doodle from "../ui/doodles";
import LegalLinks from "../ui/legal-links";
import { plans, validPlan, type PlanId, type BillingCycle } from "../../lib/plans";
import { usePlanPricing } from "../ui/plan-pricing-context";
import { planQuote } from "../../lib/plan-pricing";
import { legal } from "../../lib/legal";
import { ownerBusinessTypes } from "../../lib/business";
import "./auth.css";

export default function AuthPage() {
  const pricing = usePlanPricing();
  const [ar, setAr] = useState(true);
  const [mode, setMode] = useState("signin");
  const cooldown = useAuthCooldown(mode);
  const submitting = useRef(false);
  const [registration, setRegistration] = useState("owner");
  const [plan, setPlan] = useState<PlanId>("growth");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [backwards, setBackwards] = useState(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const movedStep = useRef(false);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const signup = mode === "signup";
  const lastStep = registration === "owner" ? 2 : 1;
  const credentials = !signup || step === lastStep;
  const selectedPlan = plans.find(p => p.id === plan)!;
  const labels = registration === "owner"
    ? [t("Your role", "دورك"), t("Your business", "نشاطك"), t("Your account", "حسابك")]
    : [t("Your role", "دورك"), t("Your account", "حسابك")];

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("signup") === "1") setMode("signup");
    setPlan(validPlan(params.get("plan")));
    setBillingCycle(params.get("cycle") === "annual" ? "annual" : "monthly");
    if (params.get("reset") === "1") setMode("password");
    if (params.has("error")) setError("This confirmation link is invalid or expired. رابط التأكيد غير صالح أو منتهي.");
    try { setAr(localStorage.getItem("ranna-language-v2") !== "en"); } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = ar ? "ar" : "en";
    document.documentElement.dir = ar ? "rtl" : "ltr";
  }, [ar]);
  useEffect(() => {
    if (!movedStep.current) return;
    stepHeading.current?.focus({ preventScroll: true });
    stepHeading.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [step]);

  function changeMode(next: string) {
    setMode(next); setStep(0); setError(""); setMessage(""); setShowPassword(false);
    movedStep.current = false;
  }
  function move(next: number) {
    movedStep.current = true;
    setBackwards(next < step); setStep(next); setError("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (signup && step < lastStep) { move(step + 1); return; }
    if (submitting.current || cooldown.blocked()) return;
    submitting.current = true;
    if (mode === "recover" || mode === "signup") cooldown.start(60);
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode, registration: signup ? registration : undefined, email: mode === "password" ? undefined : form.get("email"), password: mode === "recover" ? undefined : form.get("password"), businessType: signup && registration === "owner" ? form.get("businessType") : undefined, plan: signup && registration === "owner" ? plan : undefined, billingCycle: signup && registration === "owner" ? billingCycle : undefined }),
      });
      cooldown.response(res);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (mode === "signin" || mode === "password") {
        location.assign(new URLSearchParams(location.search).get("next") === "creator" ? "/creator" : mode === "signin" ? "/access" : "/?view=overview"); return;
      }
      setMessage(data.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Unable to connect. Please retry.", "فيه مشكلة في الاتصال. حاول تاني."));
    } finally { submitting.current = false; setBusy(false); }
  }

  return <main className="auth-page">
    <header><Brand /><button className="btn secondary" onClick={() => { setAr(!ar); try { localStorage.setItem("ranna-language-v2", ar ? "en" : "ar"); } catch {} }}>{ar ? "English" : "العربية"}</button></header>
    <section className={`auth-card${signup ? " auth-registration" : ""}`}>
      <span className="eyebrow">RANNA · رنّة</span>
      <Doodle name="bell" size={64} className="auth-doodle" />
      <h1>{signup ? t("Start with Ranna", "ابدأ مع رنّة") : mode === "recover" ? t("Recover your account", "استرجع حسابك") : mode === "password" ? t("Choose a new password", "اختار كلمة مرور جديدة") : t("Welcome back.", "أهلًا بيك.")}</h1>
      <p>{signup ? t("A few details now. Set up the rest after confirming your email.", "شوية بيانات دلوقتي، وتكمّل الإعدادات بعد تأكيد إيميلك.") : t("A clearer queue starts here. Owners and invited team members sign in below.", "طابور أوضح بيبدأ هنا. الدخول لأصحاب الأنشطة وأعضاء الفريق المدعوين.")}</p>
      {signup && !message && <ol className="registration-progress" aria-label={t("Registration progress", "خطوات التسجيل")}>
        {labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}><span aria-hidden="true">{index < step ? <Check size={16} /> : index + 1}</span><b>{label}</b></li>)}
      </ol>}
      {signup && message ? <div className="registration-success" role="status"><Mail size={36} aria-hidden="true" /><h2>{t("Confirm your email first", "أكد إيميلك الأول")}</h2><p>{message}</p><small>{t("Confirm your email, then sign in to follow your request. New businesses need Ranna’s approval; your 7-day trial starts on your first approved workspace visit. Team accounts need an owner invitation.", "أكد إيميلك وبعدين سجّل دخولك عشان تتابع طلبك. الأنشطة الجديدة محتاجة موافقة رنّة، والتجربة 7 أيام بتبدأ مع أول دخول لمساحة النشاط بعد الموافقة. حساب الفريق محتاج إضافة من صاحب النشاط.")}</small><a href={"mailto:" + legal.contactEmail}>{t("Contact Ranna", "تواصل مع رنّة")}</a></div> : <form onSubmit={submit} aria-busy={busy}>
        {signup && <div className={`registration-stage${backwards ? " registration-back" : ""}`} key={step}>
          <div className="registration-illustration" aria-hidden="true">
            {step === 0 ? <><Store size={40} /><span><Users size={22} /><Check size={16} /></span></> : credentials ? <><ShieldCheck size={40} /><span><Mail size={22} /><Check size={16} /></span></> : <><CarFront size={40} /><span><Sparkles size={22} /><b>7</b></span></>}
          </div>
          <div className="registration-step-intro"><small>{t("Step", "الخطوة")} {step + 1} {t("of", "من")} {lastStep + 1}</small><h2 ref={stepHeading} tabIndex={-1}>{step === 0 ? t("How will you use Ranna?", "هتستخدم رنّة إزاي؟") : credentials ? t("Your sign-in details", "بيانات دخولك") : t("Make room for your business", "نجهّز مكان لنشاطك")}</h2><p>{step === 0 ? t("Choose the right path for you.", "اختار اللي يناسب دورك.") : credentials ? t("Use an email you can open. We’ll send your confirmation there.", "استخدم إيميل تقدر تفتحه. هنبعت عليه رسالة تأكيد حسابك.") : t("Choose your activity and trial package. Business name and team setup come later.", "اختار نوع نشاطك وباقة التجربة. اسم المركز وإضافة الفريق بعدين.")}</p></div>
          {step === 0 && <>
            <fieldset className="registration-roles"><legend className="sr-only">{t("Your role", "دورك")}</legend>{(["owner", "team"] as const).map(role => <label key={role} className="registration-role" data-selected={registration === role}><input type="radio" name="registration-kind" value={role} checked={registration === role} onChange={() => setRegistration(role)} /><span><b>{role === "owner" ? t("Register my business", "بسجّل نشاطي") : t("Join my team", "بنضم لفريقي")}</b><small>{role === "owner" ? t("Manage your center, queue and staff.", "أدير المركز والطابور وفريق الشغل.") : t("My owner has added my email.", "صاحب النشاط ضاف إيميلي بالفعل.")}</small></span>{role === "owner" ? <Store size={22} aria-hidden="true" /> : <Users size={22} aria-hidden="true" />}</label>)}</fieldset>
            {registration === "owner" ? <aside className="auth-pilot-note"><b>{t("Pilot access needs approval", "الدخول التجريبي محتاج موافقة")}</b><p>{t("Register and confirm your email. Ranna reviews your request before your trial starts.", "سجّل وأكد إيميلك. رنّة بتراجع طلبك قبل ما تجربتك تبدأ.")}</p><a href={"mailto:" + legal.contactEmail}>{t("Contact Ranna", "تواصل مع رنّة")}</a></aside> : <aside className="registration-hint">{t("Ask your owner to add your email first. You’ll use the team’s existing package and settings.", "اطلب من صاحب النشاط يضيف إيميلك الأول. هتستخدم باقة الفريق وإعداداته الموجودة.")}</aside>}
          </>}
        </div>}
        {signup && <div hidden={step !== 1 || registration !== "owner"} className="registration-fields">
          <label htmlFor="registration-business-type">{t("Business type", "نوع النشاط")}<select id="registration-business-type" name="businessType" required={step === 1 && registration === "owner"} defaultValue=""><option value="" disabled>{t("Choose your business type", "اختار نوع نشاطك")}</option>{ownerBusinessTypes.map(type => <option value={type.value} key={type.value}>{t(type.en, type.ar)}</option>)}</select></label>
          <label>{t("Trial package", "باقة التجربة")}<select value={plan} onChange={e => setPlan(validPlan(e.target.value))}>{plans.map(p => <option key={p.id} value={p.id}>{t(p.name, p.ar)} · {planQuote(pricing, p.id, billingCycle).amount.toLocaleString("en-GB")} {billingCycle === "annual" ? t("EGP / year before VAT", "ج.م / سنة قبل الضريبة") : t("EGP / month before VAT", "ج.م / شهر قبل الضريبة")}</option>)}</select></label>
          <div className="registration-plan-summary"><Sparkles size={20} aria-hidden="true" /><span>{selectedPlan.tickets.toLocaleString("en-GB")} {t("monthly visits", "زيارة شهريًا")} · {selectedPlan.staff} {t("team members", "أفراد في الفريق")}</span></div>
          <details className="auth-preferences"><summary>{t("Future billing preference", "تفضيل الدفع مستقبلًا")}</summary><div><label>{t("Billing cycle", "مدة الاشتراك")}<select value={billingCycle} onChange={e => setBillingCycle(e.target.value === "annual" ? "annual" : "monthly")}><option value="monthly">{t("Monthly", "شهري")}</option><option value="annual">{t(`Annual · save ${pricing.annual_discount}%`, `سنوي · وفر ${pricing.annual_discount}٪`)}</option></select></label></div></details>
          <small>{t("Your 7-day trial starts on first verified workspace access. Package limits apply. No card, charges or automatic renewal. Payments aren’t enabled yet.", "تجربتك 7 أيام بتبدأ مع أول دخول مؤكد لمساحة النشاط، وحدود الباقة بتتطبق. من غير بطاقة أو رسوم أو تجديد تلقائي. الدفع لسه مش متاح.")}</small>
        </div>}
        <div hidden={!credentials} className="registration-fields">
          {signup && <div className="registration-hint">{registration === "owner" ? <>{t("Business account", "حساب صاحب نشاط")} · {t(selectedPlan.name, selectedPlan.ar)} · {t("7-day trial", "تجربة 7 أيام")}</> : t("Team account · use the email your owner added.", "حساب فريق · استخدم الإيميل اللي صاحب النشاط ضافه.")}</div>}
          {mode !== "password" && <label>{t("Email", "الإيميل")}<input type="email" dir="ltr" name="email" autoComplete="email" required={credentials} maxLength={254} /></label>}
          {mode !== "recover" && <div className="auth-password-field"><label>{t("Password · at least 12 characters", "كلمة السر · 12 حرف على الأقل")}<input type={showPassword ? "text" : "password"} dir="ltr" name="password" minLength={12} maxLength={128} autoComplete={mode === "signin" ? "current-password" : "new-password"} required={credentials} /></label><button type="button" className="auth-password-toggle" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? t("Hide password", "اخفي كلمة السر") : t("Show password", "اظهر كلمة السر")}</button></div>}
          {signup && <small>{t("Confirm your email after creating the account. Business access also requires pilot approval; team access requires an owner invitation.", "أكد إيميلك بعد إنشاء الحساب. دخول النشاط محتاج كمان موافقة التجربة، ودخول الفريق محتاج إضافة من صاحب النشاط.")}</small>}
        </div>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <div className="registration-actions">{signup && step > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => move(step - 1)}>{ar ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}{t("Back", "رجوع")}</button>}<button type="submit" className="btn primary full" disabled={busy || (credentials && cooldown.seconds > 0)}>{busy ? t("Please wait…", "لحظة…") : credentials && cooldown.seconds > 0 ? t(`Try again in ${cooldown.seconds}s`, `حاول تاني بعد ${cooldown.seconds} ثانية`) : signup ? credentials ? t("Create account", "اعمل حساب") : t("Continue", "كمّل") : mode === "recover" ? t("Send recovery link", "ابعت رابط الاسترجاع") : mode === "password" ? t("Save password", "احفظ كلمة السر") : t("Sign in", "تسجيل الدخول")}{signup && !credentials && (ar ? <ArrowLeft size={18} /> : <ArrowRight size={18} />)}</button></div>
      </form>}
      {message && !signup && <p role="status">{message}</p>}
      <div className="auth-links">{mode !== "signin" ? <button disabled={busy} onClick={() => changeMode("signin")}>{t("Back to sign in", "رجوع لتسجيل الدخول")}</button> : <><button onClick={() => changeMode("signup")}>{t("New here? Create an account", "جديد هنا؟ اعمل حسابك")}</button><button onClick={() => changeMode("recover")}>{t("Forgot password?", "نسيت كلمة السر؟")}</button></>}</div>
      <LegalLinks t={t} />
      <small>{t("Customers do not need an account. Open the link provided with your ticket.", "العميل مش محتاج حساب. افتح الرابط اللي وصلك مع تذكرتك.")}</small>
    </section>
  </main>;
}
