"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { groupVehicleSearch, MIN_VEHICLE_QUERY, vehicleBrowseGroups, vehicleMakes, vehicleName, vehicleQuery } from "../../lib/vehicle-catalog";

const receptionLogos = new Set([
  "alfa-romeo", "audi", "bmw", "byd", "chery", "chevrolet",
  "citroen", "fiat", "hyundai", "jac", "jeep", "kia",
  "mazda", "mercedes-benz", "mg", "mitsubishi", "nissan", "opel",
  "proton", "renault", "seat", "skoda", "suzuki", "toyota",
]);

type Props = {
  id: string;
  value: string;
  selected: string;
  error: string;
  helpId: string;
  stationLayout?: boolean;
  t: (en: string, ar: string) => string;
  onEdit: (value: string) => void;
  onSelect: (value: string, form: HTMLFormElement | null) => void;
};

export function GuestCarModel({ id, value, selected, error, helpId, t, onEdit, onSelect, stationLayout = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<{ value: string; groups: ReturnType<typeof groupVehicleSearch> }>();
  const query = vehicleQuery(value);
  const searchable = !selected && query.replaceAll(" ", "").length >= MIN_VEHICLE_QUERY;
  const canSearch = open && searchable;
  const current = canSearch && results?.value === value ? results : undefined;
  const browse = stationLayout && open && (!query || Boolean(selected));
  const groups = browse ? vehicleBrowseGroups : current?.groups ?? [];
  const inputLogo = selected ? vehicleMakes.find(make => selected.startsWith(make.make + " "))?.logo : query ? groups[0]?.logo : "toyota";
  // Arrow keys and ids run over the models only; make headings are not selectable.
  const options = groups.flatMap(group => group.models);
  const expanded = options.length > 0;
  const logoSource = (slug: string) => stationLayout && receptionLogos.has(slug)
    ? `/car-logos/reception/${slug}.png`
    : `/car-logos/${slug}.webp`;
  const listId = `${id}-options`;
  const arabic = t("en", "ar") === "ar";

  useEffect(() => {
    if (!canSearch) return;
    const timeout = window.setTimeout(() => setResults({ value, groups: groupVehicleSearch(query) }), 200);
    return () => window.clearTimeout(timeout);
  }, [canSearch, query, value]);

  // Close on a tap or focus outside the field, not on input blur, so a tapped
  // suggestion stays mounted until its click selects it.
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && box.current?.contains(event.target)) return;
      setOpen(false);
      setActive(-1);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", outside); };
  }, [open]);

  useEffect(() => {
    if (expanded && active >= 0) list.current?.querySelector(`#${CSS.escape(`${listId}-${active}`)}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, active, listId]);

  function choose(label: string) {
    setOpen(false);
    setActive(-1);
    onSelect(label, input.current?.form ?? null);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!searchable && !(stationLayout && (!query || selected))) return;
      event.preventDefault();
      setOpen(true);
      if (!expanded) return;
      const last = options.length - 1;
      setActive(index => event.key === "ArrowDown" ? (index === last ? 0 : index + 1) : (index <= 0 ? last : index - 1));
    } else if (event.key === "Tab") {
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Enter" && expanded && options[active]) {
      event.preventDefault();
      choose(options[active].label);
    }
  }

  return <div className="guest-field">
    <label htmlFor={id}>{stationLayout ? t("Enter the model and make", "ادخل الموديل و الماركة") : t("Car make and model", "ماركة وموديل العربية")}</label>
    <div className="guest-car-model" ref={box}>
      <input ref={input} id={id} name="carModel" role="combobox" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && options[active] ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error ${helpId}` : helpId} data-selected-model={selected}
        autoComplete="off" dir="auto" maxLength={60} value={selected ? vehicleName(selected, arabic) : value}
        placeholder={stationLayout ? t("e.g. Toyota Corolla", "تويوتا كورولا مثلاً") : t("e.g. Toyota Corolla", "مثلاً تويوتا كورولا")}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={event => { onEdit(event.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={handleKey}/>
      {stationLayout && inputLogo && <img className="guest-car-input-logo" src={logoSource(inputLogo)} width={22} height={22} alt=""/>}
      {stationLayout && <button className="guest-car-toggle" type="button" aria-expanded={expanded}
        aria-label={t("Browse car makes and models", "اعرض ماركات وموديلات العربيات")}
        onClick={() => { input.current?.focus(); setOpen(!open); setActive(-1); }}>
        <ChevronDown size={16} aria-hidden/>
      </button>}
      {expanded && <div className="guest-car-options" id={listId} ref={list} role="listbox"
        aria-label={t("Matching car models", "موديلات العربيات المطابقة")}>
        {groups.map(group => <div key={group.make} role={stationLayout ? "presentation" : "group"} aria-labelledby={stationLayout ? undefined : `${listId}-${group.logo || "other"}`}>
          {!stationLayout && <div className="guest-car-make" id={`${listId}-${group.logo || "other"}`} role="presentation">
            {group.logo
              ? <img src={logoSource(group.logo)} alt="" width={28} height={28} loading="lazy"/>
              : <span className="guest-car-letter" aria-hidden>{group.make[0]}</span>}
            <b dir="auto">{t(group.make, group.makeArabic)}</b>{arabic && <small dir="ltr">{group.make}</small>}
          </div>}
          {group.models.map(model => {
            const index = options.indexOf(model);
            const label = stationLayout ? t(model.label, model.arabic) : t(model.model, model.modelArabic);
            const english = stationLayout ? model.label : model.model;
            return <div key={model.label} id={`${listId}-${index}`} className={stationLayout ? "guest-car-option with-make-logo" : "guest-car-option"}
              role="option" aria-selected={index === active}
              aria-label={arabic ? `${model.arabic} ${model.label}` : model.label}
              // No pointerdown preventDefault: WebKit then drops the tap's click event.
              onClick={() => choose(model.label)}>
              {stationLayout && (group.logo
                ? <img src={logoSource(group.logo)} alt="" width={28} height={28} loading="lazy"/>
                : <i className="guest-car-letter" aria-hidden>{t(group.make, group.makeArabic)[0]}</i>)}
              <span><bdi>{label}</bdi></span>{arabic && label !== english && <small dir="ltr">{english}</small>}
            </div>;
          })}
        </div>)}
      </div>}
    </div>
    <span className="guest-car-search-status" role="status">
      {current && !expanded ? t("No suggestions. You can keep the model you typed.", "مفيش اقتراحات. تقدر تسيب الموديل زي ما كتبته.") : ""}
    </span>
    {error && <small className="guest-field-error" id={`${id}-error`}>{error}</small>}
  </div>;
}
