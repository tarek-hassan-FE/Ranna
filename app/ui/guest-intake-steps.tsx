"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { joinSchema } from "../../lib/vehicle";
import type { GuestDetails } from "../../lib/guest-memory";
import { VehicleFields, KeyChoice, useGuestValidation, type GuestField } from "./guest-fields";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
const contact: readonly GuestField[] = ["phone", "name"];
const vehicle: readonly GuestField[] = ["carModel", "plate"];
const keys: readonly GuestField[] = ["keys"];
const all: readonly GuestField[] = [...contact, ...vehicle, ...keys];

export function GuestStepProgress({ step, withKeys, t }: { step: number; withKeys: boolean; t: T }) {
  const labels = [t("Your details", "بياناتك"), t("Your vehicle", "عربيتك"), ...(withKeys ? [t("Keys", "المفتاح")] : []), t("Notifications", "التنبيهات")];
  return <nav className="guest-step-progress" aria-label={t("Check-in progress", "خطوات التسجيل")}>
    <span className="guest-step-counter" aria-hidden="true">{step + 1} / {labels.length}</span>
    <ol>{labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
      <span className="guest-sr-only">{label}{index === labels.length - 1 ? t(" (optional)", " (اختياري)") : ""}</span>
    </li>)}</ol>
  </nav>;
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
  const titles = [t("Your mobile number.", "رقم موبايلك."), t("Your vehicle.", "عربيتك."), t("Who has your keys?", "المفتاح مع مين؟")];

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
    <div className="guest-step-heading"><h1>{titles[step]}</h1></div>
    <div className="guest-step-fields">
      <VehicleFields t={t} includeName errors={validation.errors} activeGroup={step === 0 ? "contact" : step === 1 ? "vehicle" : "keys"} direction={direction}/>
      {withKeys && <div className="guest-step-panel" data-step-panel="2" data-direction={direction} hidden={step !== 2}>
        <KeyChoice value={choice} onChange={setChoice} returnEnabled={returnEnabled} error={validation.errors.keys} t={t}/>
      </div>}
    </div>
    {error && <p className="join-error" role="alert">{error}</p>}
    <div className="guest-step-actions">
      {step > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => move(step - 1)}>{t("Back", "رجوع")}</button>}
      <button className="btn primary" disabled={busy}>{busy ? t("Saving…", "بنحفظ…") : step < lastStep ? t("Continue", "كمّل") : submitLabel}</button>
    </div>

  </form>;
}
