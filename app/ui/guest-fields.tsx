"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, KeyRound, UserRound, type LucideIcon } from "lucide-react";
import { recalledGuest, forgetGuests } from "../../lib/guest-memory";
import { joinSchema } from "../../lib/vehicle";
import "./guest-fields.css";

type T = (en: string, ar: string) => string;
type Field = "name" | "phone" | "carModel" | "plate" | "keys";
type Errors = Partial<Record<Field, string>>;

function validate(form: HTMLFormElement, withKeys: boolean): Errors {
  const data = new FormData(form);
  const parsed = joinSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, data.get(key) || ""])));
  const errors: Errors = {};
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const field = issue.path[0] as Field;
    errors[field] = issue.code === "too_big" ? "long" : field === "phone" ? "phone" : "vehicle";
  }
  if (withKeys && !data.get("keys")) errors.keys = "keys";
  return errors;
}

export function useGuestValidation(withKeys = false) {
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  function check(form: HTMLFormElement) {
    const next = validate(form, withKeys);
    setErrors(next); setSubmitted(true);
    if (Object.keys(next).length) {
      // Wait for inline errors to render before measuring or moving focus.
      requestAnimationFrame(() => {
        if (!form.isConnected) return;
        const first = form.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.focus({ preventScroll: true });
        first?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      });
      return false;
    }
    return true;
  }
  function update(e: FormEvent<HTMLFormElement>) {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    const next = validate(e.currentTarget, withKeys);
    const name = target.name as Field;
    setErrors(previous => {
      if (submitted) return next;
      const result = { ...previous, [name]: next[name] };
      // Either vehicle identifier resolves the shared requirement.
      if (name === "carModel" || name === "plate") result.carModel = next.carModel;
      return result;
    });
  }
  // Before submit, validate on blur; afterwards, also update while correcting.
  return { errors, check, onBlur: update, onChange: (e: FormEvent<HTMLFormElement>) => { const target = e.target; if (submitted || target instanceof HTMLInputElement && (errors[target.name as Field] || (["carModel", "plate"].includes(target.name) && errors.carModel))) update(e); } };
}

function message(field: Field, reason: string | undefined, t: T) {
  if (!reason) return "";
  if (reason === "long") return t(`Use ${field === "name" ? 50 : field === "plate" ? 24 : 60} characters or fewer.`, `استخدم ${field === "name" ? 50 : field === "plate" ? 24 : 60} حرف أو أقل.`);
  if (field === "phone") return t("Enter an 11-digit mobile starting with 010, 011, 012 or 015. For another country, include +country code.", "اكتب موبايل من 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015. لرقم من بلد تانية، اكتب + وكود البلد.");
  if (field === "keys") return t("Choose where your keys are before checking in.", "اختار المفتاح مع مين قبل التسجيل.");
  return t("Enter a car model or license plate — either one is enough.", "اكتب موديل العربية أو رقم اللوحة — واحد منهم كفاية.");
}

export function VehicleFields({ t, includeName = false, remember = true, errors = {} }: { t: T; includeName?: boolean; remember?: boolean; errors?: Errors }) {
  const id = useId();
  const [values, setValues] = useState({ name: "", phone: "", carModel: "", plate: "" });
  const [remembered, setRemembered] = useState(false);
  const edited = useRef(false);
  function fill(p: ReturnType<typeof recalledGuest>) { if (p) { setValues({ name: p.name || "", phone: p.phone, carModel: p.carModel, plate: p.plate }); setRemembered(true); } }
  useEffect(() => {
    if (!remember) return;
    let cancelled = false;
    const saved = recalledGuest();
    if (saved) fill(saved);
    else fetch("/api/customer/profile", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(data => { if (!cancelled && !edited.current && data?.profile) fill(data.profile); }).catch(() => {});
    return () => { cancelled = true; };
  }, [remember]);
  function input(field: Exclude<Field, "keys">, label: string, max: number, placeholder = "") {
    const error = message(field, errors[field], t);
    return <div className="guest-field"><label htmlFor={`${id}-${field}`}>{label}</label><input id={`${id}-${field}`} name={field} type={field === "phone" ? "tel" : "text"} dir={field === "phone" ? "ltr" : undefined} inputMode={field === "phone" ? "tel" : undefined} required={field === "phone"} maxLength={max} value={values[field]} autoComplete={field === "phone" ? "tel" : field === "name" ? "name" : "off"} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={[error ? `${id}-${field}-error` : "", field === "phone" ? `${id}-phone-help` : "", field === "carModel" || field === "plate" ? `${id}-vehicle-help` : ""].filter(Boolean).join(" ") || undefined} onChange={e => { edited.current = true; const value = e.target.value; setValues(previous => ({ ...previous, [field]: value })); if (field === "phone" && remember) { const saved = recalledGuest(value); if (saved) fill(saved); } }}/>{error && <small className="guest-field-error" id={`${id}-${field}-error`}>{error}</small>}</div>;
  }
  return <>
    {remembered && <div className="guest-saved"><span>{t("Saved details · review before submitting", "بيانات محفوظة · راجعها قبل التسجيل")}</span><button type="button" onClick={() => { edited.current = true; forgetGuests(); setValues({ name: "", phone: "", carModel: "", plate: "" }); setRemembered(false); }}>{t("Forget saved details", "امسح البيانات المحفوظة")}</button></div>}
    {input("phone", t("Mobile number", "رقم الموبايل"), 40, "010 1234 5678")}
    <small className="guest-field-hint" id={`${id}-phone-help`}>{t("Egyptian mobile, or +country code for other countries.", "موبايل مصري، أو + وكود البلد للأرقام الدولية.")}</small>
    <div className="guest-vehicle-fields"><p id={`${id}-vehicle-help`}>{t("Your vehicle · model or plate is enough", "عربيتك · الموديل أو اللوحة كفاية")}</p><div className="form-row">{input("carModel", t("Car model", "موديل العربية"), 60, t("e.g. Toyota Corolla", "مثلاً تويوتا كورولا"))}{input("plate", t("License plate", "رقم اللوحة"), 24)}</div></div>
    {includeName && input("name", t("Name (optional)", "الاسم (اختياري)"), 50)}
    {remember && <details className="guest-disclosure"><summary>{t("How saved details work", "إزاي بنفتكر بياناتك")}</summary><p>{t("This device remembers your details for 90 days. Review and confirm each visit. You can forget saved details above when they are filled in.", "الجهاز ده بيفتكر بياناتك لمدة 90 يوم. راجعها وأكّد كل زيارة. تقدر تمسح البيانات المحفوظة من الزر اللي بيظهر فوق لما نملأها.")}</p></details>}
  </>;
}

export function KeyChoice({ value, onChange, returnEnabled, error, t }: { value: string; onChange: (value: string) => void; returnEnabled: boolean; error?: string; t: T }) {
  const id = useId();
  const options: {key: string; label: string; Icon: LucideIcon}[] = [{key:"yes", label:t("Handed to the team", "سلّمته للفريق"), Icon:KeyRound}];
  if (returnEnabled) options.push({key:"no", label:t("Still with me", "لسه معايا"), Icon:UserRound});
  return <fieldset className="guest-key-selector"><legend>{t("Where are your car keys?", "مفتاح العربية مع مين؟")}</legend><div className="guest-key-options">{options.map(({key, label, Icon}) => <label key={String(key)}><input type="radio" name="keys" value={String(key)} checked={value === key} required aria-invalid={error && !value ? true : undefined} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`} onChange={() => onChange(String(key))}/><span><Icon size={20} aria-hidden="true"/><b>{String(label)}</b><Check className="guest-key-check" size={16} aria-hidden="true"/></span></label>)}</div><small id={`${id}-help`}>{!returnEnabled ? t("Hand your keys to the team before checking in.", "سلّم المفتاح للفريق قبل التسجيل.") : value === "no" ? t("We’ll call you to return with your car. Confirm handover from your ticket afterwards.", "هنناديك ترجع بعربيتك. بعدها أكّد تسليم المفتاح من تذكرتك.") : value === "yes" ? t("Choose this only after physically handing over your keys.", "اختار ده بعد ما تسلّم المفتاح للفريق فعلاً.") : t("Choose one option to continue.", "اختار اختيار واحد علشان تكمّل.")}</small>{error && <small className="guest-field-error" id={`${id}-error`}>{message("keys", error, t)}</small>}</fieldset>;
}
