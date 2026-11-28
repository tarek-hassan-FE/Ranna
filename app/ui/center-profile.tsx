"use client";

import { ArrowLeft, Check, ChevronDown, Eye, Loader2, MapPin, Phone, Store, Ticket } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { businessTypeSchema, ownerBusinessTypes } from "../../lib/business";
import type { Command, Workspace } from "../../lib/model";
import { mapUrlSchema, optionalBusinessPhone } from "../../lib/vehicle";
import { withBranch } from "./branch-navigation";
import SettingsHelp from "./settings-help";
import "./center-profile.css";

type Translate = (en: string, ar: string) => string;
type Business = Workspace["business"];
type Run = (command: Command) => Promise<Workspace | null>;
type ProfileDetails = Pick<Business, "type" | "name" | "nameAr" | "branch" | "phone" | "mapUrl" | "pickup">;
type ProfileField = "name" | "branch" | "pickup" | "phone" | "mapUrl";
type Errors = Partial<Record<ProfileField, string>>;

export function CenterProfile({ business, branchId, t, run, busy, setup, onSetupSaved, children }: {
  business: Business; branchId?: string; t: Translate; run: Run; busy: boolean;
  setup: boolean; onSetupSaved: () => void; children?: ReactNode;
}) {
  const [edits, setEdits] = useState<Partial<ProfileDetails>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const draft = { ...business, ...edits };
  const dirty = Object.keys(edits).some(key => {
    const field = key as keyof ProfileDetails;
    return (draft[field] ?? "").trim() !== (business[field] ?? "").trim();
  });
  const title = setup ? t("Business details", "بيانات النشاط") : t("Center profile", "بيانات المركز");
  const saving = saveState === "saving";
  const showType = setup || !business.type || business.type === "generic";
  const optional = t(" (optional)", " (اختياري)");
  const phone = optionalBusinessPhone.safeParse((draft.phone ?? "").trim());
  const map = mapUrlSchema.safeParse(draft.mapUrl ?? "");

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update<K extends keyof ProfileDetails>(key: K, value: ProfileDetails[K]) {
    setEdits(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: undefined }));
    setSaveState("idle");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || saving || (!dirty && !setup)) return;
    const form = event.currentTarget;
    const nextErrors: Errors = {};
    const name = draft.name.trim(), branch = draft.branch.trim(), pickup = draft.pickup.trim();
    if (!name) nextErrors.name = t("Enter the name customers will see.", "اكتب الاسم اللي هيظهر للعملاء.");
    if (!branch) nextErrors.branch = t("Enter the branch name.", "اكتب اسم الفرع.");
    if (!pickup) nextErrors.pickup = t("Tell customers where to collect.", "اكتب للعملاء هيستلموا منين.");
    if (!phone.success) nextErrors.phone = t("Enter a phone number with an area or country code.", "اكتب رقم تليفون بكود المنطقة أو البلد.");
    if (!map.success) nextErrors.mapUrl = t("Paste a map link that starts with https://.", "حط لينك الخريطة ويبدأ بـ https://.");
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      (form.elements.namedItem(firstError) as HTMLElement | null)?.focus();
      return;
    }
    if (!phone.success || !map.success || (setup && (!draft.type || draft.type === "generic"))) return;
    setSaveState("saving");
    const result = await run({
      action: "business.details", type: draft.type, name, nameAr: draft.nameAr.trim(), branch, pickup,
      phone: phone.data, mapUrl: map.data,
    });
    if (!result) {
      setSaveState("failed");
      return;
    }
    setEdits({});
    setSaveState("saved");
    if (setup) onSetupSaved();
  }

  function fieldError(field: ProfileField) {
    return errors[field] ? <small id={`center-profile-${field}-error`} className="center-profile-error" role="alert">{errors[field]}</small> : null;
  }

  function invalid(field: ProfileField, hint?: string) {
    return {
      "aria-invalid": Boolean(errors[field]) || undefined,
      "aria-describedby": [errors[field] && `center-profile-${field}-error`, hint].filter(Boolean).join(" ") || undefined,
    };
  }

  const previewName = t(draft.name.trim(), draft.nameAr.trim() || draft.name.trim());

  return <div className="center-profile">
    <header className="center-profile-heading">
      <a className="text-link settings-back" href={withBranch("/?view=settings-home", branchId)}>
        <ArrowLeft className="center-profile-back-arrow" size={16} aria-hidden />{t("All settings", "كل الإعدادات")}
      </a>
      <div className="center-profile-title">
        <h1>{title}</h1>
        <SettingsHelp title={title} topic="business" t={t}/>
      </div>
      <p>{t("Edit the details customers see on this branch’s page and tickets.", "عدّل البيانات اللي العملاء بيشوفوها على صفحة الفرع وفي تذاكرهم.")}</p>
      {!setup && <p className="center-profile-branch"><MapPin size={16} aria-hidden />{t("Editing branch", "بتعدّل بيانات فرع")} <bdi>{business.branch}</bdi></p>}
    </header>
    <div className="center-profile-layout">
      <form className="center-profile-form" onSubmit={save} aria-busy={saving}>
        <fieldset disabled={saving} className="center-profile-fields">
          <legend className="center-profile-visually-hidden">{title}</legend>
          <section className="center-profile-card" aria-labelledby="profile-identity">
            <h2 id="profile-identity"><Store size={20} aria-hidden />{t("Name and identity", "اسم المركز")}</h2>
            {showType && <label>{t("Business type", "نوع النشاط")}
              <select id="settings-business-type" required value={draft.type === "car_detailing" ? "car_wash" : draft.type === "car_wash" ? "car_wash" : setup ? "" : "generic"}
                onChange={event => update("type", businessTypeSchema.parse(event.target.value))}>
                {(setup || !business.type || business.type === "generic") &&
                  <option value={setup ? "" : "generic"} disabled={setup}>{setup ? t("Choose your business type", "اختار نوع نشاطك") : t("General business", "نشاط عام")}</option>}
                {ownerBusinessTypes.map(type => <option key={type.value} value={type.value}>{t(type.en, type.ar)}</option>)}
              </select>
            </label>}
            <div className="center-profile-field-row">
              <div className="center-profile-field">
                <label htmlFor="center-profile-name">{t("Display name", "الاسم اللي هيظهر للعملاء")}</label>
                <input id="center-profile-name" name="name" required dir="auto" maxLength={60} value={draft.name} onChange={event => update("name", event.target.value)} {...invalid("name")}/>
                {fieldError("name")}
              </div>
              <label>{t("Arabic name", "الاسم بالعربي")}{optional}
                <input name="nameAr" dir="rtl" maxLength={60} value={draft.nameAr} onChange={event => update("nameAr", event.target.value)}/>
              </label>
            </div>
          </section>

          <section className="center-profile-card" aria-labelledby="profile-location">
            <h2 id="profile-location"><MapPin size={20} aria-hidden />{t("Branch and contact", "الفرع والتواصل")}</h2>
            <div className="center-profile-field">
              <label htmlFor="center-profile-branch">{t("Branch name", "اسم الفرع")}</label>
              <input id="center-profile-branch" name="branch" required dir="auto" maxLength={70} value={draft.branch} onChange={event => update("branch", event.target.value)} {...invalid("branch")}/>
              {fieldError("branch")}
            </div>
            <div className="center-profile-field-row">
              <div className="center-profile-field">
                <label htmlFor="center-profile-phone">{t("Phone", "رقم التليفون")}{optional}</label>
                <input id="center-profile-phone" name="phone" type="tel" dir="ltr" maxLength={40} value={draft.phone ?? ""} onChange={event => update("phone", event.target.value)} placeholder="+20 2 1234 5678" {...invalid("phone")}/>
                {fieldError("phone")}
              </div>
              <div className="center-profile-field">
                <label htmlFor="center-profile-mapUrl">{t("Map link", "لينك الخريطة")}{optional}</label>
                <input id="center-profile-mapUrl" name="mapUrl" type="url" dir="ltr" maxLength={500} value={draft.mapUrl ?? ""} onChange={event => update("mapUrl", event.target.value)} placeholder="https://maps.app.goo.gl/…" {...invalid("mapUrl")}/>
                {fieldError("mapUrl")}
              </div>
            </div>
          </section>

          <section className="center-profile-card" aria-labelledby="profile-pickup">
            <h2 id="profile-pickup"><Ticket size={20} aria-hidden />{t("Customer pickup", "استلام العميل")}</h2>
            <div className="center-profile-field">
              <label htmlFor="center-profile-pickup">{t("Pickup instructions", "تعليمات الاستلام")}</label>
              <textarea id="center-profile-pickup" name="pickup" required dir="auto" rows={2} maxLength={100} value={draft.pickup} onChange={event => update("pickup", event.target.value)} {...invalid("pickup", "center-profile-pickup-hint")}/>
              {fieldError("pickup")}
              <small id="center-profile-pickup-hint">{t("Shown on the customer’s ticket.", "بتظهر على تذكرة العميل.")}</small>
            </div>
          </section>
        </fieldset>

        <div className="center-profile-save">
          {saveState === "failed" ?
            <p role="alert" className="center-profile-error">{t("Your edits are still here. Try saving again.", "تعديلاتك لسه موجودة. جرّب تحفظ تاني.")}</p> :
            <p role="status">{saveState === "saved" ? <><Check size={16} aria-hidden />{t("Changes saved.", "التغييرات اتحفظت.")}</> :
              dirty ? t("Unsaved changes", "فيه تغييرات لسه متحفظتش") : null}</p>}
          <div className="center-profile-actions">
            {dirty && <button type="button" className="btn secondary" disabled={saving} onClick={() => {
              setEdits({}); setErrors({}); setSaveState("idle");
            }}>{t("Discard changes", "امسح التعديلات")}</button>}
            <button type="submit" className="btn primary" disabled={busy || saving || (!dirty && !setup)}>
              {saving && <Loader2 size={16} className="spin" aria-hidden />}
              {saving ? t("Saving…", "بنحفظ…") : t("Save changes", "احفظ التغييرات")}
            </button>
          </div>
        </div>
      </form>

      <details className="center-profile-preview center-profile-card" open>
        <summary><Eye size={20} aria-hidden />{t("Customer preview", "معاينة للعميل")}<ChevronDown size={18} aria-hidden /></summary>
        <div className="center-profile-preview-body">
          <div className="center-profile-preview-identity">
            <Store size={24} aria-hidden />
            <div><strong dir="auto">{previewName || t("Center name", "اسم المركز")}</strong>
              <p dir="auto">{draft.branch.trim() || t("Branch name", "اسم الفرع")}</p></div>
          </div>
          {(phone.data || map.data) && <div className="center-profile-preview-contact">
            {phone.data && <span><Phone size={15} aria-hidden /><bdi dir="ltr">{phone.data}</bdi></span>}
            {map.data && <a href={map.data} target="_blank" rel="noreferrer"><MapPin size={15} aria-hidden />{t("Open directions", "افتح الاتجاهات")}</a>}
          </div>}
          <div className="center-profile-preview-ticket">
            <h2><Ticket size={16} aria-hidden />{t("On the pickup ticket", "على تذكرة الاستلام")}</h2>
            <p dir="auto">{draft.pickup.trim() || t("Pickup instructions will appear here.", "تعليمات الاستلام هتظهر هنا.")}</p>
          </div>
        </div>
      </details>
    </div>
    {children}
  </div>;
}
