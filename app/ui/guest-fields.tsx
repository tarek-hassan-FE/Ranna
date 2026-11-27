"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type FocusEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { Check, KeyRound, UserRound, type LucideIcon } from "lucide-react";
import { recalledGuest, forgetGuests, type GuestDetails } from "../../lib/guest-memory";
import { guestVehicleDetailsSchema } from "../../lib/guest-vehicle";
import { savedCatalogVehicle } from "../../lib/vehicle-catalog";
import { GuestCarModel } from "./guest-car-model";
import "./guest-fields.css";

type T = (en: string, ar: string) => string;
export type GuestField = "name" | "phone" | "carModel" | "plate" | "keys";
type Errors = Partial<Record<GuestField, string>>;

function validate(form: HTMLFormElement, withKeys: boolean): Errors {
  const data = new FormData(form);
  const parsed = guestVehicleDetailsSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, data.get(key) || ""])));
  const errors: Errors = {};
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const field = issue.path[0] as GuestField;
    errors[field] = issue.code === "too_big" ? "long" : field === "phone" ? "phone" : "vehicle";
  }
  const modelInput = form.elements.namedItem("carModel");
  if (modelInput instanceof HTMLInputElement && modelInput.value.trim() && modelInput.value !== modelInput.dataset.selectedModel) {
    errors.carModel = "catalog";
  }
  if (withKeys && !data.get("keys")) errors.keys = "keys";
  return errors;
}

export function useGuestValidation(withKeys = false, scope?: readonly GuestField[]) {
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const actionPointer = useRef(false);
  function scoped(form: HTMLFormElement, fields = scope) {
    const all = validate(form, withKeys);
    return fields ? Object.fromEntries(Object.entries(all).filter(([key]) => fields.includes(key as GuestField))) as Errors : all;
  }
  function check(form: HTMLFormElement, fields = scope, reveal?: (field: GuestField) => void) {
    const next = scoped(form, fields);
    const first = Array.from(form.querySelectorAll<HTMLInputElement>("input[name]")).find(input => next[input.name as GuestField]);
    // Commit visibility/errors and focus during the tap, preserving mobile user activation.
    flushSync(() => { setErrors(next); setSubmitted(true); if (first) reveal?.(first.name as GuestField); });
    if (first) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      return false;
    }
    return !Object.keys(next).length;
  }
  function update(e: FormEvent<HTMLFormElement>) {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    const next = scoped(e.currentTarget);
    const name = target.name as GuestField;
    setErrors(previous => {
      if (submitted) return next;
      const result = { ...previous, [name]: next[name] };
      // Either vehicle identifier resolves the shared requirement.
      if (name === "carModel" || name === "plate") result.carModel = next.carModel;
      return result;
    });
  }
  // Before submit, validate on blur; afterwards, also update while correcting.
  return { errors, check,
    onModelSelection: (form: HTMLFormElement) => {
      const next = scoped(form);
      setErrors(previous => ({ ...previous, carModel: next.carModel }));
    },
    onPointerDownCapture: (event: PointerEvent<HTMLFormElement>) => { actionPointer.current = event.target instanceof Element && Boolean(event.target.closest("button")); },
    onPointerCancel: () => { actionPointer.current = false; },
    onClickCapture: () => { actionPointer.current = false; },
    onKeyDownCapture: () => { actionPointer.current = false; },
    onBlur: (event: FocusEvent<HTMLFormElement>) => {
    // Avoid moving a form button under the pointer between pointerdown and click.
    // Its action validates the step; Tab/click between fields still validates on blur.
    if (actionPointer.current || event.relatedTarget instanceof HTMLButtonElement && event.currentTarget.contains(event.relatedTarget)) return;
    update(event);
  }, onChange: (e: FormEvent<HTMLFormElement>) => { const target = e.target; if (submitted || target instanceof HTMLInputElement && (errors[target.name as GuestField] || (["carModel", "plate"].includes(target.name) && errors.carModel))) update(e); } };
}

function message(field: GuestField, reason: string | undefined, t: T) {
  if (!reason) return "";
  if (reason === "long") return t(`Use ${field === "name" ? 50 : field === "plate" ? 24 : 60} characters or fewer.`, `استخدم ${field === "name" ? 50 : field === "plate" ? 24 : 60} حرف أو أقل.`);
  if (reason === "catalog") return t("Choose a model from the list, or clear the search and enter your plate.", "اختار موديل من القائمة، أو امسح البحث واكتب رقم اللوحة.");
  if (field === "phone") return t("Enter an 11-digit mobile starting with 010, 011, 012 or 015. For another country, include +country code.", "اكتب موبايل من 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015. لرقم من بلد تانية، اكتب + وكود البلد.");
  if (field === "keys") return t("Choose where your keys are before checking in.", "اختار المفتاح مع مين قبل التسجيل.");
  return t("Choose a car model or enter a license plate.", "اختار موديل العربية أو اكتب رقم اللوحة.");
}

function restoreModel(value = "") {
  const selected = savedCatalogVehicle(value);
  return { value: selected || value, selected };
}

export function VehicleFields({ t, includeName = false, remember = true, errors = {}, activeGroup, direction = "forward", initialDetails, onModelSelection }: { t: T; includeName?: boolean; remember?: boolean; errors?: Errors; activeGroup?: "contact" | "vehicle" | "keys"; direction?: string; initialDetails?: GuestDetails; onModelSelection?: (form: HTMLFormElement) => void }) {
  const id = useId();
  const [values, setValues] = useState({ name: initialDetails?.name || "", phone: initialDetails?.phone || "", plate: initialDetails?.plate || "" });
  const [model, setModel] = useState(() => restoreModel(initialDetails?.carModel));
  const [remembered, setRemembered] = useState(Boolean(initialDetails));
  const edited = useRef(false);
  function fill(p: ReturnType<typeof recalledGuest>) { if (p) { setValues({ name: p.name || "", phone: p.phone, plate: p.plate }); setModel(restoreModel(p.carModel)); setRemembered(true); } }
  useEffect(() => {
    if (!remember) return;
    let cancelled = false;
    const saved = recalledGuest();
    if (saved) fill(saved);
    else fetch("/api/customer/profile", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(data => { if (!cancelled && !edited.current && data?.profile) fill(data.profile); }).catch(() => {});
    return () => { cancelled = true; };
  }, [remember]);
  function input(field: Exclude<GuestField, "keys" | "carModel">, label: string, max: number, placeholder = "") {
    const error = message(field, errors[field], t);
    return <div className="guest-field"><label htmlFor={`${id}-${field}`}>{label}</label><input id={`${id}-${field}`} name={field} type={field === "phone" ? "tel" : "text"} dir={field === "phone" ? "ltr" : undefined} inputMode={field === "phone" ? "tel" : undefined} required={field === "phone"} maxLength={max} value={values[field]} autoComplete={field === "phone" ? "tel" : field === "name" ? "name" : "off"} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={[error ? `${id}-${field}-error` : "", field === "phone" ? `${id}-phone-help` : "", field === "plate" ? `${id}-vehicle-help` : ""].filter(Boolean).join(" ") || undefined} onChange={e => { edited.current = true; const value = e.target.value; setValues(previous => ({ ...previous, [field]: value })); if (field === "phone" && remember) { const saved = recalledGuest(value); if (saved) fill(saved); } }}/>{error && <small className="guest-field-error" id={`${id}-${field}-error`}>{error}</small>}</div>;
  }
  return <>
    <div className={`guest-field-group ${activeGroup ? "guest-step-panel" : ""}`} data-step-panel="0" data-direction={direction} hidden={activeGroup !== undefined && activeGroup !== "contact"}>
    {remembered && <div className="guest-saved"><span>{t("Saved details · review before submitting", "بيانات محفوظة · راجعها قبل التسجيل")}</span><button type="button" onClick={() => { edited.current = true; forgetGuests(); setValues({ name: "", phone: "", plate: "" }); setModel(restoreModel()); setRemembered(false); }}>{t("Forget saved details", "امسح البيانات المحفوظة")}</button></div>}
    {input("phone", t("Mobile number", "رقم الموبايل"), 40, "010 1234 5678")}
    <small className="guest-field-hint" id={`${id}-phone-help`}>{t("Outside Egypt? Include +country code.", "خارج مصر؟ اكتب + وكود البلد.")}</small>
    {includeName && (activeGroup ? <details className="guest-optional-name" open={errors.name ? true : undefined}><summary>{t("Add a name (optional)", "ضيف اسمك (اختياري)")}</summary>{input("name", t("Name", "الاسم"), 50)}</details> : input("name", t("Name (optional)", "الاسم (اختياري)"), 50))}
    </div>
    <div className={`guest-field-group ${activeGroup ? "guest-step-panel" : ""}`} data-step-panel="1" data-direction={direction} hidden={activeGroup !== undefined && activeGroup !== "vehicle"}>
    <div className="guest-vehicle-fields">
      <p id={`${id}-vehicle-help`}>{t("Type at least 2 characters and choose your model, or enter your plate.", "اكتب حرفين أو رقمين على الأقل واختار الموديل، أو اكتب رقم اللوحة.")}</p>
      <div className="form-row">
        <GuestCarModel id={`${id}-carModel`} helpId={`${id}-vehicle-help`} t={t}
          value={model.value} selected={model.selected} error={message("carModel", errors.carModel, t)}
          onEdit={value => { edited.current = true; setModel({ value, selected: "" }); }}
          onSelect={(value, form) => {
            edited.current = true;
            flushSync(() => setModel({ value, selected: value }));
            if (form) onModelSelection?.(form);
          }}/>
        {input("plate", t("License plate", "رقم اللوحة"), 24)}
      </div>
    </div>
    </div>
    {remember && !activeGroup && <details className="guest-disclosure"><summary>{t("How saved details work", "إزاي بنفتكر بياناتك")}</summary><p>{t("This device remembers your details for 90 days. Review and confirm each visit. You can forget saved details above when they are filled in.", "الجهاز ده بيفتكر بياناتك لمدة 90 يوم. راجعها وأكّد كل زيارة. تقدر تمسح البيانات المحفوظة من الزر اللي بيظهر فوق لما نملأها.")}</p></details>}
  </>;
}

export function KeyChoice({ value, onChange, returnEnabled, error, t }: { value: string; onChange: (value: string) => void; returnEnabled: boolean; error?: string; t: T }) {
  const id = useId();
  const options: {key: string; label: string; Icon: LucideIcon}[] = [{key:"yes", label:t("Handed to the team", "سلّمته للفريق"), Icon:KeyRound}];
  if (returnEnabled) options.push({key:"no", label:t("Still with me", "لسه معايا"), Icon:UserRound});
  return <fieldset className="guest-key-selector"><legend>{t("Where are your car keys?", "مفتاح العربية مع مين؟")}</legend><div className="guest-key-options">{options.map(({key, label, Icon}) => <label key={String(key)}><input type="radio" name="keys" value={String(key)} checked={value === key} required aria-invalid={error && !value ? true : undefined} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`} onChange={() => onChange(String(key))}/><span><Icon size={20} aria-hidden="true"/><b>{String(label)}</b><Check className="guest-key-check" size={16} aria-hidden="true"/></span></label>)}</div><small id={`${id}-help`}>{!returnEnabled ? t("Hand your keys to the team before checking in.", "سلّم المفتاح للفريق قبل التسجيل.") : value === "no" ? t("We’ll call you when it’s your turn.", "هنناديك لما ييجي دورك.") : value === "yes" ? t("Choose this only after physically handing over your keys.", "اختار ده بعد ما تسلّم المفتاح للفريق فعلاً.") : ""}</small>{error && <small className="guest-field-error" id={`${id}-error`}>{message("keys", error, t)}</small>}</fieldset>;
}
