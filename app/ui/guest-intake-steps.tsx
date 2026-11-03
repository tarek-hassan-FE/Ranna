"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Check, ArrowLeft, ArrowRight } from "lucide-react";
import { joinSchema } from "../../lib/vehicle";
import type { GuestDetails } from "../../lib/guest-memory";
import { VehicleFields, KeyChoice, useGuestValidation, type GuestField } from "./guest-fields";
import LegalLinks from "./legal-links";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
const contact: readonly GuestField[] = ["phone", "name"];
const vehicle: readonly GuestField[] = ["carModel", "plate"];
const keys: readonly GuestField[] = ["keys"];
const all: readonly GuestField[] = [...contact, ...vehicle, ...keys];

export function GuestStepProgress({ step, withKeys, t }: { step: number; withKeys: boolean; t: T }) {
  const labels = [t("Your details", "بياناتك"), t("Your vehicle", "عربيتك"), ...(withKeys ? [t("Keys", "المفتاح")] : []), t("Notifications", "التنبيهات")];
  return <ol className="guest-step-progress" aria-label={t("Check-in progress", "خطوات التسجيل")}>
    {labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
      <span>{index < step ? <Check size={14} aria-hidden="true"/> : index + 1}</span><small>{label}{index === labels.length - 1 && <em>{t("Optional", "اختياري")}</em>}</small>
    </li>)}
  </ol>;
}

export default function GuestIntakeSteps({ t, withKeys = false, returnEnabled = true, busy, error, submitLabel, onSubmit }: {
  t: T; withKeys?: boolean; returnEnabled?: boolean; busy: boolean; error?: string; submitLabel: string;
  onSubmit: (details: GuestDetails & {name: string}, handedOver: boolean) => Promise<void>;
}) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const [choice, setChoice] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const validation = useGuestValidation(withKeys, step === 0 ? contact : step === 1 ? vehicle : keys);
  const lastStep = withKeys ? 2 : 1;
  const titles = [t("How can we reach you?", "نتواصل معاك إزاي؟"), t("Which vehicle is yours?", "عربيتك إيه؟"), t("Where are your keys?", "المفتاح مع مين؟")];

  function focusStep(next: number) {
    const panel = form.current?.querySelector<HTMLElement>(`[data-step-panel="${next}"]`);
    const input = panel?.querySelector<HTMLInputElement>('input:checked, input:not([type="radio"])') || panel?.querySelector<HTMLInputElement>("input");
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center", behavior: "instant" });
  }
  // Initial navigation has no tap to preserve; focus is still useful with hardware keyboards.
  useLayoutEffect(() => { focusStep(0); }, []);
  function move(next: number) {
    flushSync(() => { setDirection(next < step ? "back" : "forward"); setStep(next); });
    // Keep this synchronous with Next/Back, before any animation or async work.
    focusStep(next);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !validation.check(event.currentTarget)) return;
    if (step < lastStep) { move(step + 1); return; }
    if (!validation.check(event.currentTarget, withKeys ? all : [...contact, ...vehicle], field => setStep(contact.includes(field) ? 0 : vehicle.includes(field) ? 1 : 2))) return;
    const fields = new FormData(event.currentTarget);
    const parsed = joinSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, fields.get(key) || ""])));
    if (parsed.success) await onSubmit(parsed.data, choice === "yes");
  }
  return <form ref={form} className="join-form guest-intake-form guest-stepped-form" noValidate onPointerDownCapture={validation.onPointerDownCapture} onPointerCancel={validation.onPointerCancel} onClickCapture={validation.onClickCapture} onKeyDownCapture={validation.onKeyDownCapture} onSubmit={submit} onBlur={validation.onBlur} onChange={validation.onChange}>
    <GuestStepProgress step={step} withKeys={withKeys} t={t}/>
    <div className="guest-step-heading"><p>{t(`Step ${step + 1} of ${lastStep + 2}`, `الخطوة ${step + 1} من ${lastStep + 2}`)}</p><h2>{titles[step]}</h2></div>
    <div className="guest-step-fields">
      <VehicleFields t={t} includeName errors={validation.errors} activeGroup={step === 0 ? "contact" : step === 1 ? "vehicle" : "keys"} direction={direction}/>
      {withKeys && <div className="guest-step-panel" data-step-panel="2" data-direction={direction} hidden={step !== 2}>
        <KeyChoice value={choice} onChange={setChoice} returnEnabled={returnEnabled} error={validation.errors.keys} t={t}/>
      </div>}
    </div>
    {error && <p className="join-error" role="alert">{error}</p>}
    <div className="guest-step-actions">
      {step > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => move(step - 1)}>{t("Back", "رجوع")}</button>}
      <button className="btn primary" disabled={busy}>{busy ? t("Saving…", "بنحفظ…") : step < lastStep ? <>{t("Continue", "كمّل")}{t("en", "ar") === "ar" ? <ArrowLeft size={16}/> : <ArrowRight size={16}/>}</> : submitLabel}</button>
    </div>
    {step === lastStep && <details className="guest-disclosure"><summary>{t("Privacy & saved details", "الخصوصية والبيانات المحفوظة")}</summary><p>{t("Only this centre’s authorized team uses these details to manage your visit. This device remembers them for 90 days; review every visit or use Forget saved details. No marketing subscription.", "البيانات متاحة لفريق المركز المصرح له لتنظيم زيارتك. الجهاز بيفتكرها لمدة 90 يوم؛ راجعها كل زيارة أو اختار امسح البيانات المحفوظة. ده مش اشتراك في رسائل تسويقية.")}</p><LegalLinks t={t}/></details>}
  </form>;
}
