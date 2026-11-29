"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ReceiptText } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { setupAnswers, setupPreferences, type PickupChoice, type SetupAnswers, type SetupPreferences, type SetupQuestion } from "../../lib/owner-setup";
import { genericPickupInstruction, vehiclePickupInstruction } from "../../lib/business";
import { operationDefaults } from "../../lib/operations";
import { emptyPayment, paymentError } from "./payment-instructions";
import PositiveInput from "./positive-input";
import { parseServicePrice, publicCatalog } from "../../lib/service-packages";
import { isVehicleBusiness } from "../../lib/vehicle";
import { prepareFirstService, publishSetupPolicy } from "./owner-setup-actions";
import Brand from "./ranna-brand";
import { OnboardingPhoto } from "./location-photos";
import "./owner-onboarding.css";

type Translate = (en: string, ar: string) => string;
type Question = "welcome" | "name" | "branch" | Exclude<SetupQuestion, "team" | "staff-email" | "review">;

type Props = {
  state: Workspace;
  branchId?: string;
  t: Translate;
  run: (command: Command) => Promise<Workspace | null>;
  busy: boolean;
  languageButton: ReactNode;
  signOut: () => void;
  finish: () => void;
  review?: boolean;
  allowPricing: boolean;
};

function Choices({ label, name, value, options, onChange }: {
  label: string;
  name: string;
  value?: string;
  options: { id: string; title: string; detail?: string }[];
  onChange: (value: string) => void;
}) {
  return <fieldset className="onboarding-choices">
    <legend className="sr-only">{label}</legend>
    {options.map(option => <label key={option.id} className="onboarding-choice">
      <input type="radio" name={name} required value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} />
      <span><strong>{option.title}</strong>{option.detail && <small>{option.detail}</small>}</span>
    </label>)}
  </fieldset>;
}

export default function OwnerOnboarding({ state, branchId, t, run, busy, languageButton, signOut, finish, review = false, allowPricing }: Props) {
  const business = state.business;
  const vehicle = isVehicleBusiness(state);
  const progress = business.setupDraft;
  const savedName = progress?.name ?? (business.name === "Your business" ? "" : business.name);
  const savedBranch = progress?.branch ?? (business.branch === "Egypt" ? "" : business.branch);
  const [name, setName] = useState(savedName);
  const [branch, setBranch] = useState(savedBranch);
  const [draft, setDraft] = useState<SetupAnswers>(progress?.launch ?? {});
  const [preferences, setPreferences] = useState<SetupPreferences>(progress?.preferences ?? {});
  const [serviceName, setServiceName] = useState(progress?.launch?.serviceName ?? "");
  const [policyDraft, setPolicyDraft] = useState(progress?.launch?.policyText ?? "");
  const [price, setPrice] = useState(progress?.launch?.servicePrice ? String(progress.launch.servicePrice / 100) : "");
  const customPickup = business.pickup && ![genericPickupInstruction, vehiclePickupInstruction].includes(business.pickup);
  const [pickup, setPickup] = useState<PickupChoice | undefined>(progress?.preferences?.pickup?.choice ?? (customPickup ? "designated" : undefined));
  const [location, setLocation] = useState(progress?.preferences?.pickup?.location ?? (customPickup ? business.pickup : ""));
  const [operations, setOperations] = useState(progress?.preferences?.operations ?? business.operations ?? business.onboarding?.operations ?? operationDefaults);
  const [payment, setPayment] = useState(progress?.preferences?.payment ?? business.payment ?? business.onboarding?.payment ?? emptyPayment);
  const [requestedQuestion, setQuestion] = useState<Question>(() => {
    if (progress?.branch) {
      if (!progress.preferences) return "pickup";
      const saved = progress.next;
      if (saved && saved !== "team" && saved !== "staff-email" && saved !== "review") return saved;
      return "duration";
    }
    return savedName ? "branch" : "welcome";
  });
  const [working, setWorking] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const locked = busy || working || savingPhoto;

  const hasPricedService = publicCatalog(business.services).items.some(item => item.price > 0);
  const hasEnabledMenu = Boolean(business.servicesEnabled && hasPricedService);
  const asksPricing = allowPricing && !hasEnabledMenu;
  const pricing = allowPricing ? (hasEnabledMenu ? "ranna" : draft.pricing) : "counter";
  const asksService = pricing === "ranna" && (!hasPricedService || Boolean(draft.serviceId || draft.serviceName));
  const asksPolicy = !business.placePolicy || draft.policyRequired !== undefined;

  const path: Question[] = [
    "welcome", "name", "branch", "pickup",
    ...(vehicle && asksPricing ? ["pricing"] as const : []),
    ...(vehicle && asksService ? ["service-name", "service-price"] as const : []),
    ...(vehicle && asksPolicy ? ["policy"] as const : []),
    ...(vehicle && draft.policyRequired && (!business.placePolicy || draft.policyText) ? ["policy-text"] as const : []),
    "duration", "payment",
  ];
  const question = path.includes(requestedQuestion) ? requestedQuestion : "duration";
  const position = path.indexOf(question);
  const next = path[position + 1];
  const final = question === "payment";

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [question]);

  const titles = {
    welcome: t("Run check-in and pickup from one place", "نظّم الاستقبال والاستلام من مكان واحد"),
    name: t("What’s your business called?", "اسم نشاطك إيه؟"),
    branch: t("Which branch are you setting up?", "بتجهّز أنهي فرع؟"),
    pickup: t("Where should customers collect?", "العملاء يستلموا منين؟"),
    duration: t("How long does service usually take?", "الخدمة عندك بتاخد وقت قد إيه؟"),
    payment: t("How should customers pay?", "العملاء يدفعوا إزاي؟"),
    pricing: t("Where will you record the wash and its price?", "هتسجّل الغسلة وسعرها فين؟"),
    "service-name": t("What’s the first wash you offer?", "إيه أول خدمة غسيل بتقدمها؟"),
    "service-price": t("How much does this wash cost?", "سعر الغسلة دي كام؟"),
    policy: t("Do customers need to accept a center policy before check-in?", "هل العميل لازم يأكّد إنه قرأ سياسة المركز قبل التسجيل؟"),
    "policy-text": t("What policy should customers read?", "إيه السياسة اللي العميل لازم يقراها؟"),
  };
  const update = (answers: Partial<SetupAnswers>) => setDraft(previous => ({ ...previous, ...answers }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || pending.current) return;
    setError("");
    if (question === "welcome") {
      setQuestion("name");
      return;
    }
    pending.current = true;
    setWorking(true);
    try {
      const identity = { action: "business.setup" as const, name: name.trim() };
      if (question === "name") {
        if (!review && !await run(identity))
          throw new Error(t("Couldn’t save setup. Try again.", "مقدرناش نحفظ الإعداد. جرّب تاني."));
        setQuestion("branch");
        return;
      }
      const answers = { ...draft, pricing };
      delete answers.staffing;
      delete answers.staffEmail;

      if (question === "service-name") answers.serviceName = serviceName.trim();
      if (question === "policy-text") {
        answers.policyText = policyDraft.trim();
        if (!answers.policyText) throw new Error(t("Enter your center policy.", "اكتب سياسة المركز."));
      }
      if (question === "service-price") {
        const parsed = parseServicePrice(price);
        if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 10000000)
          throw new Error(t("Enter a price from 0.01 to 100,000 EGP, with up to two decimals.", "اكتب سعر من ٠٫٠١ لحد ١٠٠٬٠٠٠ جنيه، برقمين بعد العلامة بالكتير."));
        answers.servicePrice = parsed;
        answers.serviceId ??= crypto.randomUUID();
      }

      const draftPreferences = { ...preferences };
      if (question === "pickup" && pickup) {
        draftPreferences.pickup = { choice: pickup, location: pickup === "designated" ? location.trim() : undefined };
      }
      if (question === "duration") draftPreferences.operations = operations;
      if (final) {
        const guidance = { enabled: true, instructions: payment.instructions.trim(), url: payment.url.trim() };
        if (!guidance.instructions) throw new Error(t("Enter payment instructions.", "اكتب تعليمات الدفع."));
        const problem = paymentError(guidance, t);
        if (problem) throw new Error(problem);
        draftPreferences.payment = guidance;
      }

      const parsedAnswers = setupAnswers.safeParse(answers);
      const parsedPreferences = setupPreferences.safeParse(draftPreferences);
      if (!parsedAnswers.success || !parsedPreferences.success)
        throw new Error(t("Check your answer and try again.", "راجع الإجابة وحاول تاني."));
      const launch = parsedAnswers.data;
      const command = {
        ...identity, branch: branch.trim(), preferences: parsedPreferences.data,
        ...(vehicle ? { launch } : {}),
      };
      if (next && next !== "welcome" && next !== "name" && next !== "branch") {
        if (!review && !await run({ ...command, next }))
          throw new Error(t("Couldn’t save this step. Your answer is still here.", "مقدرناش نحفظ الخطوة. إجابتك لسه موجودة."));
        setPreferences(parsedPreferences.data);
        setDraft(launch);
        setQuestion(next);
        return;
      }

      if (!review) {
        if (vehicle && launch.pricing === "ranna") await prepareFirstService(business, launch, run, t);
        if (vehicle && launch.policyRequired && !business.placePolicy && launch.policyText)
          await publishSetupPolicy(launch.policyText, t);
        if (!await run(command))
          throw new Error(t("Couldn’t finish setup. Your saved answers are ready to retry.", "مقدرناش نكمّل الإعداد. إجاباتك محفوظة، جرّب تاني."));
      }
      finish();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Couldn’t save setup. Try again.", "مقدرناش نحفظ الإعداد. جرّب تاني."));
    } finally {
      pending.current = false;
      setWorking(false);
    }
  }

  return <div className="owner-onboarding" dir={t("ltr", "rtl")}>
    <header className="onboarding-header">
      <Brand />{languageButton}
      {review ? <a href="/?view=overview">{t("Exit preview", "اقفل المعاينة")}</a>
        : <button type="button" onClick={signOut} disabled={locked}>{t("Sign out", "تسجيل الخروج")}</button>}
    </header>
    <main className="onboarding-main">
      <form className="onboarding-content" onSubmit={submit} aria-busy={locked}>
        {review && <p className="onboarding-progress">{t("Preview · changes aren’t saved", "معاينة · التغييرات مش بتتحفظ")}</p>}
        {position > 0 && <p className="onboarding-progress">{t(`Step ${position}`, `الخطوة ${position}`)}</p>}
        <h1 ref={heading} tabIndex={-1}>{titles[question]}</h1>
        {question === "welcome" && <p className="onboarding-description">{t(
          "Give customers a live ticket to follow their visit and give your team one place to see who’s waiting and who’s ready.",
          "ادّي كل عميل تذكرة يتابع منها زيارته، وخلّي فريقك يشوف مين مستني ومين جاهز للاستلام من مكان واحد."
        )}</p>}
        {question === "name" && <p className="onboarding-description">{t("Use the name guests know. It appears on their tickets.", "اكتب الاسم اللي العملاء عارفينه. هيظهر على تذاكرهم.")}</p>}
        {question === "branch" && <p className="onboarding-description">{t("If you have one location, you can call it Main branch.", "لو عندك مكان واحد، ممكن تسمّيه الفرع الرئيسي.")}</p>}
        {question === "pickup" && <p className="onboarding-description">{t("Shown on customer tickets when they’re ready to collect.", "العميل هيشوفها على التذكرة لما ييجي وقت الاستلام.")}</p>}
        {question === "policy-text" && <p className="onboarding-description">{t("Enter the Arabic policy customers should read before check-in.", "اكتب بالعربي السياسة اللي العملاء هيقروها قبل التسجيل.")}</p>}
        {question === "duration" && <p className="onboarding-description">{t("Set a starting estimate and decide when the team should follow up.", "حدد مدة تقديرية للخدمة وإمتى الفريق يتابع التأخير.")}</p>}
        {final && <p className="onboarding-description">{t("Customers see these instructions when their ticket is ready for pickup.", "العميل هيشوف التعليمات لما تذكرته تبقى جاهزة للاستلام.")}</p>}
        <fieldset className="onboarding-fields" disabled={locked}>
          {question === "name" && <label>
            {t("Display name", "الاسم اللي هيظهر للعملاء")}
            <input name="name" dir="auto" autoComplete="organization" required pattern=".*\S.*" maxLength={60}
              placeholder={t("e.g. Blue Bay Wash", "مثلاً: بلو باي لغسيل السيارات")} value={name} onChange={event => setName(event.target.value)} />
          </label>}
          {question === "branch" && <label>
            {t("Branch name", "اسم الفرع")}
            <input name="branch" dir="auto" required pattern=".*\S.*" maxLength={70}
              placeholder={t("e.g. Maadi", "مثلاً: المعادي")} value={branch} onChange={event => setBranch(event.target.value)} />
          </label>}
          {vehicle && (branchId || review) && (question === "name" || question === "branch") &&
            <OnboardingPhoto key={question} scope={question === "name" ? "center" : "branch"}
              branchId={review ? undefined : branchId} t={t} onSaving={setSavingPhoto} />}
          {question === "pickup" && <>
            <Choices label={titles.pickup} name="pickup" value={pickup} onChange={value => setPickup(value as PickupChoice)} options={[
              { id: "reception", title: t("Reception", "الاستقبال") },
              { id: "service", title: t("Service area", "منطقة الخدمة") },
              { id: "designated", title: t("Designated pickup point", "مكان استلام محدد") },
              { id: "none", title: t("No preference", "مفيش مكان محدد") },
            ]} />
            {pickup === "designated" && <label>
              {t("Pickup location", "مكان الاستلام")}
              <input name="pickupLocation" dir="auto" required pattern=".*\S.*" maxLength={100}
                value={location} onChange={event => setLocation(event.target.value)} />
            </label>}
          </>}
          {question === "pricing" && <Choices label={titles.pricing} name="pricing" value={pricing} onChange={value => update({
            pricing: value === "ranna" ? "ranna" : "counter",
            ...(value === "counter" ? { serviceName: undefined, servicePrice: undefined, serviceId: undefined } : {}),
          })} options={[
            { id: "ranna", title: t("In Ranna", "في رنّة"), detail: t("Show the price during check-in. Collect payment as usual.", "اعرض السعر وقت التسجيل وحصّل المبلغ بطريقتك المعتادة.") },
            { id: "counter", title: t("At my counter", "عند الكاشير"), detail: t("Use Ranna for check-in and tracking. Keep pricing in your current system.", "استخدم رنّة للتسجيل والمتابعة، وخلّي الأسعار على نظامك الحالي.") },
          ]} />}
          {question === "service-name" && <label>
            {t("Wash name", "اسم خدمة الغسيل")}
            <input name="serviceName" dir="auto" required pattern=".*\S.*" maxLength={80}
              placeholder={t("e.g. Exterior wash", "مثلاً: غسيل خارجي")} value={serviceName} onChange={event => setServiceName(event.target.value)} />
          </label>}
          {question === "service-price" && <label>
            {t(`Price in EGP · ${draft.serviceName}`, `السعر بالجنيه · ${draft.serviceName}`)}
            <input name="servicePrice" dir="ltr" required inputMode="decimal" maxLength={10} placeholder="150"
              value={price} onChange={event => setPrice(event.target.value)} />
          </label>}
          {question === "policy" && <Choices label={titles.policy} name="policyRequired"
            value={draft.policyRequired === undefined ? undefined : String(draft.policyRequired)}
            onChange={value => update({policyRequired: value === "true", ...(value === "false" ? { policyText: undefined } : {})})}
            options={[
              { id: "true", title: t("Yes, show our policy", "أيوه، اعرض سياسة المركز"), detail: t("Guests acknowledge it before service.", "العميل يأكّد إنه قراها قبل الخدمة.") },
              { id: "false", title: t("No, we can start without one", "لأ، نقدر نبدأ من غير سياسة") },
            ]} />}
          {question === "policy-text" && <label>
            {t("Center policy in Arabic", "سياسة المركز بالعربي")}
            <textarea name="policyText" rows={6} dir="rtl" required maxLength={4000}
              value={policyDraft} onChange={event => setPolicyDraft(event.target.value)} />
          </label>}
          {question === "duration" && ([
            ["serviceMinutes", 1, 240, t("Typical service time (minutes)", "مدة الخدمة المعتادة (دقايق)"), t("Used to estimate the wait until enough visits are recorded.", "بنستخدمها لتقدير الانتظار لحد ما يتسجّل عدد كفاية من الزيارات.")],
            ["stalledMinutes", 5, 480, t("Flag a service after (minutes)", "نبّه الفريق على الخدمة بعد (دقايق)"), t("The team sees a flag when a visit stays in service this long.", "الفريق هيشوف علامة لما الزيارة تفضل في الخدمة المدة دي.")],
            ["pickupMinutes", 5, 240, t("Flag an uncollected ticket after (minutes)", "نبّه الفريق على التذكرة اللي ما اتسلّمتش بعد (دقايق)"), t("Counts from when the ticket is marked ready.", "المدة بتتحسب من وقت ما التذكرة تبقى جاهزة.")],
          ] as const).map(([key, min, max, label, hint]) => <label key={key}>
            {label}
            <PositiveInput name={key} required min={min} max={max} value={operations[key] || ""}
              onChange={event => setOperations({ ...operations, [key]: Number(event.target.value) })} />
            <small>{hint}</small>
          </label>)}
          {final && <>
            <label>{t("Payment instructions", "تعليمات الدفع")}
              <textarea name="paymentInstructions" dir="auto" required rows={3} maxLength={400} value={payment.instructions}
                placeholder={t("e.g. Pay in cash at reception.", "مثلاً: ادفع كاش عند الاستقبال.")}
                onChange={event => setPayment({ ...payment, instructions: event.target.value })} />
            </label>
            <label>{t("InstaPay link (optional)", "لينك إنستاباي (اختياري)")}
              <input name="paymentUrl" type="url" dir="ltr" maxLength={500} placeholder="https://ipn.eg/S/…" value={payment.url}
                onChange={event => setPayment({ ...payment, url: event.target.value })} />
            </label>
          </>}
        </fieldset>
        {(question === "name" || question === "branch") && <aside className="onboarding-preview" aria-label={t("Guest ticket preview", "معاينة تذكرة العميل")}>
          <ReceiptText size={22} aria-hidden="true" />
          <div><small>{t("Guest ticket preview", "معاينة تذكرة العميل")}</small>
            <b dir="auto">{name.trim() || t("Your business name", "اسم نشاطك")}</b>
            {branch.trim() && <span dir="auto">{branch.trim()}</span>}
          </div>
        </aside>}
        {final && <p className="onboarding-description">{t("You can edit these details later in Settings.", "تقدر تعدّل التفاصيل دي بعدين من الإعدادات.")}</p>}
        {error && <p className="onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-actions">
          {position > 0 && <button type="button" className="onboarding-back" disabled={locked}
            onClick={() => { setError(""); setQuestion(path[position - 1]); }}>
            <ArrowLeft size={18} aria-hidden="true" />{t("Back", "رجوع")}
          </button>}
          <button className="onboarding-next" disabled={locked}>
            {locked ? t("Saving…", "بنحفظ…") : final ? t("Finish setup", "خلّص الإعداد")
              : question === "welcome" ? t("Start setup", "ابدأ الإعداد") : t("Continue", "كمّل")}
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

export function OwnerSetupComplete({ t, languageButton, openOverview }: {
  t: Translate; languageButton: ReactNode; openOverview: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className="owner-onboarding" dir={t("ltr", "rtl")}>
    <header className="onboarding-header"><Brand />{languageButton}</header>
    <main className="onboarding-main">
      <section className="onboarding-content onboarding-complete">
        <CheckCircle2 size={36} aria-hidden="true" />
        <h1 ref={heading} tabIndex={-1}>{t("You’re all set", "كله جاهز")}</h1>
        <button type="button" className="btn primary" onClick={openOverview}>{t("Go to overview", "افتح النظرة العامة")}</button>
      </section>
    </main>
  </div>;
}
