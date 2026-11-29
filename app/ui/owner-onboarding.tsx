"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ReceiptText } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { setupAnswers, type SetupAnswers, type SetupQuestion } from "../../lib/owner-setup";
import { parseServicePrice, publicCatalog, servicePrice } from "../../lib/service-packages";
import { isVehicleBusiness } from "../../lib/vehicle";
import { withBranch } from "./branch-navigation";
import { prepareFirstService, prepareReception, publishSetupPolicy } from "./owner-setup-actions";
import Brand from "./ranna-brand";
import "./owner-onboarding.css";

type Translate = (en: string, ar: string) => string;
type Question = "name" | "branch" | "waitlist" | SetupQuestion;
export type SetupCompletion = { reception?: { email: string; signedIn: boolean } };

type Props = {
  state: Workspace;
  t: Translate;
  run: (command: Command) => Promise<Workspace | null>;
  busy: boolean;
  languageButton: ReactNode;
  signOut: () => void;
  finish: (result?: SetupCompletion) => void;
  branchId?: string;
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

export default function OwnerOnboarding({ state, t, run, busy, languageButton, signOut, finish, branchId, allowPricing }: Props) {
  const business = state.business;
  const vehicle = isVehicleBusiness(state);
  const progress = business.setupDraft;
  const savedName = progress?.name ?? (business.name === "Your business" ? "" : business.name);
  const savedBranch = progress?.branch ?? (business.branch === "Egypt" ? "" : business.branch);
  const [name, setName] = useState(savedName);
  const [branch, setBranch] = useState(savedBranch);
  const [waitlist, setWaitlist] = useState(business.onboarding?.waitlist ?? business.waitlist);
  const [draft, setDraft] = useState<SetupAnswers>(progress?.launch ?? {});
  const [serviceName, setServiceName] = useState(progress?.launch?.serviceName ?? "");
  const [staffEmail, setStaffEmail] = useState(progress?.launch?.staffEmail ?? "");
  const [policyDraft, setPolicyDraft] = useState(progress?.launch?.policyText ?? "");
  const [price, setPrice] = useState(progress?.launch?.servicePrice ? String(progress.launch.servicePrice / 100) : "");
  const [requestedQuestion, setQuestion] = useState<Question>(() => {
    if (vehicle && progress?.branch && progress.next) return progress.next;
    if (!vehicle && progress?.branch) return "waitlist";
    return savedName ? "branch" : "name";
  });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const locked = busy || working;

  const hasPricedService = publicCatalog(business.services).items.some(item => item.price > 0);
  const hasEnabledMenu = Boolean(business.servicesEnabled && hasPricedService);
  const asksPricing = allowPricing && !hasEnabledMenu;
  const pricing = allowPricing ? (hasEnabledMenu ? "ranna" : draft.pricing) : "counter";
  const asksService = pricing === "ranna" && (!hasPricedService || Boolean(draft.serviceId || draft.serviceName));
  const asksPolicy = !business.placePolicy || draft.policyRequired !== undefined;

  const path: Question[] = vehicle ? [
    "name", "branch", ...(asksPricing ? ["pricing"] as const : []),
    ...(asksService ? ["service-name", "service-price"] as const : []),
    "team", ...(draft.staffing === "team" ? ["staff-email"] as const : []),
    ...(asksPolicy ? ["policy"] as const : []),
    ...(draft.policyRequired && (!business.placePolicy || draft.policyText) ? ["policy-text"] as const : []),
    "review",
  ] : ["name", "branch", "waitlist"];
  const question = path.includes(requestedQuestion) ? requestedQuestion
    : requestedQuestion === "policy" || requestedQuestion === "policy-text" ? "review" : "team";
  const position = path.indexOf(question);
  const next = path[position + 1] as SetupQuestion | "branch" | "waitlist" | undefined;

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [question]);

  const titles = {
    name: t("What name should customers see?", "تحب اسم المركز يظهر إزاي للعملاء؟"),
    branch: t("Which branch are you setting up?", "بتجهّز أنهي فرع؟"),
    waitlist: t("Do you use a waiting list?", "بتستخدم قائمة انتظار؟"),
    pricing: t("Where will you record the wash and its price?", "هتسجّل الغسلة وسعرها فين؟"),
    "service-name": t("What’s the first wash you offer?", "إيه أول خدمة غسيل بتقدمها؟"),
    "service-price": t("How much does this wash cost?", "سعر الغسلة دي كام؟"),
    team: t("Who will check in cars on day one?", "مين هيسجّل العربيات أول يوم؟"),
    "staff-email": t("What’s your receptionist’s email?", "إيميل موظف الاستقبال إيه؟"),
    policy: t("Do customers need to accept a center policy before check-in?", "هل العميل لازم يأكّد إنه قرأ سياسة المركز قبل التسجيل؟"),
    "policy-text": t("What policy should customers read?", "إيه السياسة اللي العميل لازم يقراها؟"),
    review: t("Review your first-day setup", "راجع إعدادات أول يوم"),
  };
  const update = (answers: Partial<SetupAnswers>) => setDraft(previous => ({ ...previous, ...answers }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || pending.current) return;
    setError("");
    pending.current = true;
    setWorking(true);
    try {
      const identity = { action: "business.setup" as const, name: name.trim(), ...(question !== "name" ? { branch: branch.trim() } : {}) };
      if (!vehicle || question === "name") {
        const result = await run({ ...identity, ...(question === "waitlist" ? { waitlist } : {}) });
        if (!result) throw new Error(t("Couldn’t save setup. Try again.", "مقدرناش نحفظ الإعداد. جرّب تاني."));
        if (result.business.configured) finish();
        else if (next) setQuestion(next);
        return;
      }
      const answers = { ...draft, pricing };
      if (question === "service-name") answers.serviceName = serviceName.trim();
      if (question === "staff-email") answers.staffEmail = staffEmail.trim();
      if (question === "policy-text") answers.policyText = policyDraft.trim();
      if (question === "service-price") {
        const parsed = parseServicePrice(price);
        if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 10000000)
          throw new Error(t("Enter a price from 0.01 to 100,000 EGP, with up to two decimals.", "اكتب سعر من ٠٫٠١ لحد ١٠٠٬٠٠٠ جنيه، برقمين بعد العلامة بالكتير."));
        answers.servicePrice = parsed;
        answers.serviceId ??= crypto.randomUUID();
      }
      const parsed = setupAnswers.safeParse(answers);
      if (!parsed.success) throw new Error(t("Check your answer and try again.", "راجع الإجابة وحاول تاني."));
      const launch = parsed.data;
      const destination = next as SetupQuestion | undefined;
      if (destination) {
        const saved = await run({ ...identity, next: destination, launch });
        if (!saved) throw new Error(t("Couldn’t save this step. Your answer is still here.", "مقدرناش نحفظ الخطوة. إجابتك لسه موجودة."));
        setDraft(launch);
        setQuestion(destination);
        return;
      }

      let reception: SetupCompletion["reception"];
      if (launch.staffing === "team") {
        if (!branchId || !launch.staffEmail)
          throw new Error(t("Go back and add the receptionist’s email.", "ارجع وضيف إيميل موظف الاستقبال."));
        reception = { email: launch.staffEmail, signedIn: await prepareReception(launch.staffEmail, branchId, t) };
      }
      if (launch.pricing === "ranna") await prepareFirstService(business, launch, run, t);
      if (launch.policyRequired && !business.placePolicy && launch.policyText) await publishSetupPolicy(launch.policyText, t);
      const result = await run({ ...identity, launch });
      if (!result) throw new Error(t("Couldn’t finish setup. Your saved answers are ready to retry.", "مقدرناش نكمّل الإعداد. إجاباتك محفوظة، جرّب تاني."));
      finish({ reception });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Couldn’t save setup. Try again.", "مقدرناش نحفظ الإعداد. جرّب تاني."));
    } finally {
      pending.current = false;
      setWorking(false);
    }
  }

  const policyText = business.placePolicy?.ar ?? draft.policyText;
  return <div className="owner-onboarding" dir={t("ltr", "rtl")}>
    <header className="onboarding-header">
      <Brand />{languageButton}
      <button type="button" onClick={signOut} disabled={locked}>{t("Sign out", "تسجيل الخروج")}</button>
    </header>
    <main className="onboarding-main">
      <form className="onboarding-content" onSubmit={submit} aria-busy={locked}>
        {question !== "review" && <p className="onboarding-progress">{t(`Step ${position + 1}`, `الخطوة ${position + 1}`)}</p>}
        <h1 ref={heading} tabIndex={-1}>{titles[question]}</h1>
        {question === "name" && <p className="onboarding-description">{t("Use the name guests know. It appears on their tickets.", "اكتب الاسم اللي العملاء عارفينه. هيظهر على تذاكرهم.")}</p>}
        {question === "branch" && <p className="onboarding-description">{t("If you have one location, you can call it Main branch.", "لو عندك مكان واحد، ممكن تسمّيه الفرع الرئيسي.")}</p>}
        {question === "staff-email" && <p className="onboarding-description">{t("They’ll use this email to sign in at this branch. You can share the sign-in link at the end.", "هيستخدم الإيميل ده علشان يسجّل دخول للفرع. هتقدر تبعت له رابط الدخول بعد الإعداد.")}</p>}
        {question === "policy-text" && <p className="onboarding-description">{t("Paste your center’s Arabic policy. You’ll review what guests will see before publishing.", "الصق سياسة المركز بالعربي. هتراجع النص اللي العملاء هيشوفوه قبل النشر.")}</p>}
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
          {question === "waitlist" && <div className="onboarding-switch">
            <div><b id="setup-waitlist">{t("Waiting list", "قائمة الانتظار")}</b>
              <p id="setup-waitlist-state">{waitlist ? t("On · staff can add guests to the queue.", "شغّالة · الفريق يقدر يضيف عملاء للدور.") : t("Off · staff can still create pickup tickets if enabled.", "متوقفة · الفريق يقدر يعمل تذاكر استلام لو مفعّلة.")}</p></div>
            <button type="button" className={`toggle ${waitlist ? "on" : ""}`} role="switch" aria-checked={waitlist}
              aria-labelledby="setup-waitlist" aria-describedby="setup-waitlist-state" onClick={() => setWaitlist(!waitlist)}><span /></button>
          </div>}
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
          {question === "team" && <Choices label={titles.team} name="staffing" value={draft.staffing} onChange={value => update({
            staffing: value === "team" ? "team" : "owner", ...(value === "owner" ? { staffEmail: undefined } : {}),
          })} options={[
            { id: "owner", title: t("I’ll handle check-in", "أنا همسك الاستقبال") },
            { id: "team", title: t("My team will handle check-in", "فريقي هيمسك الاستقبال"), detail: t("Give one person check-in access for this branch.", "ادّي موظف واحد صلاحية تسجيل العربيات في الفرع ده.") },
          ]} />}
          {question === "staff-email" && <label>
            {t("Reception email", "إيميل الاستقبال")}
            <input name="staffEmail" type="email" dir="ltr" autoComplete="off" required maxLength={254}
              value={staffEmail} onChange={event => setStaffEmail(event.target.value)} />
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
          {question === "review" && <dl className="onboarding-review">
            <div><dt>{t("Center and branch", "المركز والفرع")}</dt><dd dir="auto">{name} · {branch}</dd></div>
            <div><dt>{t("Service pricing", "أسعار الخدمات")}</dt><dd>{pricing === "ranna"
              ? draft.servicePrice && draft.serviceName ? `${draft.serviceName} · ${servicePrice(draft.servicePrice)} ${t("EGP", "ج.م")}`
                : t("Use the existing service menu", "استخدم قائمة الخدمات الموجودة")
              : t("Handled at your counter", "الأسعار عند الكاشير")}</dd></div>
            <div><dt>{t("Reception", "الاستقبال")}</dt><dd>{draft.staffing === "team"
              ? <><bdi>{draft.staffEmail}</bdi><small>{t("Check-in access for this branch. You can cover reception until they sign in.", "صلاحية تسجيل العربيات في الفرع ده. تقدر تمسك الاستقبال لحد ما يسجّلوا دخول.")}</small></>
              : t("You’ll handle check-in", "إنت هتمسك الاستقبال")}</dd></div>
            {(draft.policyRequired || business.placePolicy) && policyText && <div>
              <dt>{business.placePolicy ? t("Published center policy", "سياسة المركز المنشورة") : t("Policy to publish before check-in", "السياسة اللي هتظهر قبل التسجيل")}</dt>
              <dd className="onboarding-policy-preview" dir="rtl" lang="ar">{policyText}</dd>
            </div>}
          </dl>}
        </fieldset>
        {(question === "name" || question === "branch") && <aside className="onboarding-preview" aria-label={t("Guest ticket preview", "معاينة تذكرة العميل")}>
          <ReceiptText size={22} aria-hidden="true" />
          <div><small>{t("Guest ticket preview", "معاينة تذكرة العميل")}</small>
            <b dir="auto">{name.trim() || t("Your business name", "اسم نشاطك")}</b>
            {branch.trim() && <span dir="auto">{branch.trim()}</span>}
          </div>
        </aside>}
        {error && <p className="onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-actions">
          {position > 0 && <button type="button" className="onboarding-back" disabled={locked}
            onClick={() => { setError(""); setQuestion(path[position - 1]); }}>
            <ArrowLeft size={18} aria-hidden="true" />{t("Back", "رجوع")}
          </button>}
          <button className="onboarding-next" disabled={locked}>
            {locked ? t("Saving…", "بنحفظ…") : next ? t("Continue", "كمّل") : t("Finish setup", "خلّص الإعداد")}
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

export function OwnerSetupComplete({ branch, branchId, entrance, completion, languageButton, t, openOverview }: {
  branch: string; branchId?: string; entrance?: string; completion: SetupCompletion; languageButton: ReactNode;
  t: Translate; openOverview: () => void;
}) {
  const reception = completion.reception;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className="owner-onboarding" dir={t("ltr", "rtl")}>
    <header className="onboarding-header"><Brand />{languageButton}</header>
    <main className="onboarding-main">
      <section className="onboarding-content">
        <h1 ref={heading} tabIndex={-1}>{t("Ready for your first car", "جاهز تستقبل أول عربية")}</h1>
        <p className="onboarding-description" dir="auto">{branch}</p>
        {reception && <div className="onboarding-preview">
          <div>
            <b dir="ltr">{reception.email}</b>
            <p>{reception.signedIn ? t("Reception access active", "صلاحية الاستقبال شغّالة")
              : t("Access added · waiting for first sign-in. You can cover reception in the meantime.", "الصلاحية اتضافت · مستنيين أول تسجيل دخول. تقدر تمسك الاستقبال في الوقت ده.")}</p>
            <a href="/auth" target="_blank" rel="noreferrer">{t("Sign-in link to share", "رابط الدخول للمشاركة")}</a>
          </div>
        </div>}
        <div className="onboarding-launch-links">
          <a className="btn primary" href={withBranch("/?view=shift&id=check-in", branchId)}>{t("Open reception", "افتح الاستقبال")}</a>
          {entrance && <div>
            <a className="btn secondary" href={`/join?access=${encodeURIComponent(entrance)}`} target="_blank" rel="noreferrer">{t("Preview guest check-in", "عاين تسجيل العميل")}</a>
            <a className="btn secondary" href={withBranch("/?view=reception", branchId)}>{t("Print entrance QR", "اطبع كود المدخل")}</a>
          </div>}
          <button className="text-link onboarding-overview" type="button" onClick={openOverview}>{t("Go to overview", "افتح النظرة العامة")}</button>
        </div>
      </section>
    </main>
  </div>;
}
