"use client";
import { useDialogs } from "./confirm-dialog";
import { currentBranch, withBranch } from "./branch-navigation";
import { Fragment, useEffect, useRef, useState, type ComponentType, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CarFront, Droplets, Armchair, Wind, Sparkles, ShieldCheck, CircleDot, Cog, PanelsTopLeft, Waves, Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { groupServices, parseServicePrice, publicCatalog, serviceIcons, servicePrice, type ServiceCategory, type ServiceCatalog, type ServicePackage, type ServiceRequest, type ServiceSelection } from "../../lib/service-packages";
import type { Command, Workspace } from "../../lib/model";
import "./service-packages.css";
type T=(en:string,ar:string)=>string;
const icons:Record<ServicePackage["icon"],{Icon:ComponentType<{size?:number;"aria-hidden"?:boolean}>;en:string;ar:string}>={
 wash:{Icon:Droplets,en:"Exterior wash",ar:"غسيل خارجي"},interior:{Icon:Armchair,en:"Interior cleaning",ar:"تنظيف داخلي"},
 vacuum:{Icon:Wind,en:"Vacuuming",ar:"تنظيف بالمكنسة"},polish:{Icon:Sparkles,en:"Polish & wax",ar:"تلميع وشمع"},
 ceramic:{Icon:ShieldCheck,en:"Ceramic protection",ar:"حماية سيراميك"},wheels:{Icon:CircleDot,en:"Wheels & tires",ar:"جنوط وإطارات"},
 engine:{Icon:Cog,en:"Engine cleaning",ar:"تنظيف الموتور"},glass:{Icon:PanelsTopLeft,en:"Glass cleaning",ar:"تنظيف الزجاج"},
 steam:{Icon:Waves,en:"Steam cleaning",ar:"تنظيف بالبخار"},full:{Icon:CarFront,en:"Full detailing",ar:"عناية شاملة"},
};
// What each icon shows, for screen readers. Named after the picture, not a service, so no icon reads as a ready-made service.
const iconNames:Record<ServicePackage["icon"],{en:string;ar:string}>={
 wash:{en:"Water drops",ar:"نقط مية"},interior:{en:"Car seat",ar:"كرسي"},vacuum:{en:"Air",ar:"هوا"},polish:{en:"Sparkles",ar:"لمعة"},
 ceramic:{en:"Shield",ar:"درع"},wheels:{en:"Wheel",ar:"عجلة"},engine:{en:"Gear",ar:"ترس"},glass:{en:"Window",ar:"شباك"},
 steam:{en:"Steam",ar:"بخار"},full:{en:"Car",ar:"عربية"},
};
export function ServiceIcon({icon}:{icon:ServicePackage["icon"]}){const Icon=(icons[icon]??icons.wash).Icon;return <Icon size={26} aria-hidden/>;}
export function ServiceChoices({catalog,selection,onChange,t,disabled,receptionBranch,tiles:tileMenu=false,stationReception=false}:{catalog?:ServiceCatalog;selection:ServiceRequest;onChange:(next:ServiceRequest)=>void;t:T;disabled:boolean;receptionBranch?:string;
 /** Reception registration: the guest menu's big category tiles, then that category's service tiles, under the screen's own heading. */
 tiles?:boolean; stationReception?:boolean}){
 const items=publicCatalog(catalog).items;
 const groups=groupServices(catalog);
 const chosen = items.filter(item => selection.ids.includes(item.id));
 const total = chosen.reduce((sum, item) => sum + item.price, 0);
 const reception = receptionBranch !== undefined;
 const GroupHeading = reception ? "h4" : "h2";
 const groupKey = (category?: ServiceCategory) => category?.id ?? "other";
 const groupName = (category?: ServiceCategory) => category ? t(category.en || category.ar, category.ar) : t("Other services", "خدمات أخرى");
 // Guests start from category tiles when the menu has more than one category.
 const browse = (tileMenu || !reception) && groups.length > 1;
 const [openKey, setOpenKey] = useState<string>();
 const openGroup = browse ? groups.find(group => groupKey(group.category) === openKey) : undefined;
 const returnTo = useRef<string>(undefined);
 const categoryHeading = useRef<HTMLHeadingElement>(null);
 const tiles = useRef<HTMLDivElement>(null);
 const rtl = t("ltr", "rtl") === "rtl";
 const shownKey = openGroup ? openKey : undefined;
 // Move focus only when switching between the tiles and a category.
 useEffect(() => {
   if (shownKey) categoryHeading.current?.focus();
   else if (returnTo.current) tiles.current?.querySelector<HTMLButtonElement>(`[data-category="${CSS.escape(returnTo.current)}"]`)?.focus();
 }, [shownKey]);
 const toggle = (item: { id: string }, selected: boolean) => onChange({ ...selection, ids: selected ? selection.ids.filter(id => id !== item.id) : [...selection.ids, item.id] });
 const cards = (list: typeof items) => <div className="service-card-grid">{list.map(item => { const selected = selection.ids.includes(item.id); return <label className="service-choice-card" data-selected={selected} key={item.id}>
   <input type="checkbox" checked={selected} disabled={disabled} onChange={() => toggle(item, selected)}/>
   <span className="service-art"><ServiceIcon icon={item.icon}/></span><span className="service-check" aria-hidden>{selected ? <Check size={15}/> : <Plus size={15}/>}</span><strong>{stationReception && item.title.trim() === "دواسة كبيزة" ? "دواسة كبيرة" : item.title}</strong><span className="service-card-price"><bdi>{servicePrice(item.price)}</bdi> <small>{t("EGP", "ج.م")}</small></span>
  </label>; })}</div>;
 return <section className={tileMenu ? "service-choice service-choice-tiles" : reception ? "service-choice reception-service-choice" : "service-choice"} aria-label={t("Choose service packages","اختار باقات الخدمات")}>
  {tileMenu ? null : reception ? <div className="service-choice-heading">
    <h3>{t("Services and quote","الخدمات والسعر")}</h3>
    <p>{receptionBranch} · {t("Choose the wash and any extras the guest agreed to.","اختار الغسلة والإضافات اللي اتفقت عليها مع العميل.")}</p>
  </div> : <div className="service-choice-heading"><span>{t("MADE FOR YOUR CAR","عناية على مزاج عربيتك")}</span><h1 tabIndex={-1}>{t("What can we do for your car?","نعمل إيه لعربيتك؟")}</h1><p>{browse ? t("Open a category and choose as many services as you like. You can switch categories before you finish, or continue without choosing.","افتح قسم واختار أكتر من خدمة. تقدر تتنقّل بين الأقسام قبل ما تخلّص، أو تكمّل من غير اختيار.") : t("Choose as many services as you like, or continue without choosing.","اختار أكتر من خدمة، أو كمّل من غير اختيار.")}</p></div>}
  {browse ? openGroup ? <div className="service-category-view">
    <button type="button" className="service-category-back" onClick={() => setOpenKey(undefined)}>{rtl ? <ArrowRight size={18} aria-hidden/> : <ArrowLeft size={18} aria-hidden/>}{stationReception ? t("All services", "كل الخدمات") : t("All categories", "كل الأقسام")}</button>
    <GroupHeading className="service-group-title" ref={categoryHeading} tabIndex={-1}>{groupName(openGroup.category)}</GroupHeading>
    {cards(openGroup.items)}
  </div> : <div className="service-category-grid" ref={tiles} role="list" aria-label={t("Service categories", "أقسام الخدمات")}>
    {groups.map(({ category, items: list }) => { const key = groupKey(category); const picked = list.filter(item => selection.ids.includes(item.id)).length; return <div role="listitem" key={key}>
      <button type="button" className="service-category-card" data-category={key} data-selected={picked > 0} onClick={() => { returnTo.current = key; setOpenKey(key); }}>
        <span className="service-art"><ServiceIcon icon={list[0].icon}/></span>
        <strong>{groupName(category)}</strong>
        <small>{picked ? t(`${picked} of ${list.length} selected`, `${picked} من ${list.length} مختارة`) : (list.length === 1 ? t("1 service", "خدمة واحدة") : list.length === 2 ? t("2 services", "خدمتين") : t(`${list.length} services`, `${list.length} خدمات`))}</small>
        {picked > 0 && <span className="service-category-count" aria-hidden>{picked}</span>}
        <span className="service-category-go" aria-hidden>{rtl ? <ChevronLeft size={18}/> : <ChevronRight size={18}/>}</span>
      </button>
    </div>; })}
  </div> : groups.map(({ category, items: list }) => <Fragment key={groupKey(category)}>
    {catalog?.categories?.length ? <GroupHeading className="service-group-title">{groupName(category)}</GroupHeading> : null}
    {cards(list)}
  </Fragment>)}
  {!items.length&&<p>{t("The service menu is being prepared. You can still leave a note.","قائمة الخدمات لسه بتتجهّز. تقدر تسيب ملاحظة.")}</p>}
  {!reception && <label className="service-guest-note">{t("Anything we should know? (optional)","حاجة تحب نراعيها؟ (اختياري)")}<textarea rows={3} maxLength={500} disabled={disabled} value={selection.note} onChange={e=>onChange({...selection,note:e.target.value})} placeholder={t("For example: please pay extra attention to the back seats.","مثلاً: ياريت نهتم بتنظيف الكنبة الخلفية.")}/></label>}
  <div className={stationReception ? "service-total station-service-total" : "service-total"} role="status" aria-live="polite">
    {reception && !chosen.length ? <span>{stationReception ? t("Choose a service to see the total.", "اختار خدمة علشان تشوف الإجمالي.") : t("No service quote yet","لسه مفيش سعر متسجّل للخدمات")}</span> : <>
      <span>{reception ? t("Quoted total","سعر الخدمات") : t("Selected services total","إجمالي الخدمات المختارة")}
        <small>{t(`${chosen.length} selected`,`${chosen.length} خدمات مختارة`)}</small></span>
      <strong><bdi>{servicePrice(total)}</bdi> {t("EGP","ج.م")}</strong>
    </>}
  </div>
 </section>;
}
export function ServiceSummary({ services, t, coveredPrice, coveragePending = false, collect = false, showUnquoted = false }: {
  services?: ServiceSelection; t: T; coveredPrice?: number; coveragePending?: boolean; collect?: boolean; showUnquoted?: boolean;
}) {
  const quoted = Boolean(services?.items.length);
  if (!quoted && !services?.note && !coveragePending && !showUnquoted && coveredPrice === undefined) return null;
  const total = services?.total ?? 0;
  const money = (amount: number) => <bdi>{servicePrice(amount)} {t("EGP", "ج.م")}</bdi>;
  return <section className="service-summary" aria-label={t("Requested services", "الخدمات المطلوبة")}>
    <h3>{t("Service packages", "باقات الخدمات")}</h3>
    {services?.items.map(item => <div className="service-summary-row" key={item.id}>
      <ServiceIcon icon={item.icon}/><span>{item.title}</span>{money(item.price)}
    </div>)}
    {!quoted && !coveragePending && (showUnquoted || coveredPrice !== undefined) &&
      <p>{t("No service quote recorded. Confirm the price at reception.", "سعر الخدمات لسه مش متسجّل. أكّد السعر مع الاستقبال.")}</p>}
    {quoted && <div className="service-summary-total">
      <b>{coveredPrice !== undefined || coveragePending || collect ? t("Service total", "إجمالي الخدمات") : t("Total", "الإجمالي")}</b>
      <strong>{money(total)}</strong>
    </div>}
    {coveragePending ? <p role="status">{t("Pass coverage unavailable. Refresh before collecting.", "قيمة تغطية الاشتراك مش متاحة. حدّث الصفحة قبل التحصيل.")}</p>
      : quoted && (coveredPrice !== undefined || collect) && <>
        {coveredPrice !== undefined && <div className="service-summary-total">
          <span>{t("Covered by wash pass", "الاشتراك بيغطّي")}</span>{money(coveredPrice)}
        </div>}
        <div className="service-summary-total"><b>{collect ? t("Collect at handover", "المطلوب عند التسليم") : t("Payable after prepaid wash", "المطلوب بعد غسلة الاشتراك")}</b>
          <strong>{money(Math.max(0, total - (coveredPrice ?? 0)))}</strong>
        </div>
      </>}
    {services?.note && <div className="service-summary-note"><small>{t("Guest instructions", "تعليمات العميل")}</small><p>{services.note}</p></div>}
  </section>;
}
type MenuEditor =
  | { kind: "category"; id?: string }
  | { kind: "service"; id?: string; categoryId?: string };

export function ServicePackageSettings({state, busy, run, t}: {
  state: Workspace; busy: boolean; run: (command: Command, message?: string) => Promise<Workspace | null>; t: T;
}) {
  const { ask } = useDialogs();
  const returnBranch = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("returnBranch");
  const {items = [], categories = []} = state.business.services ?? {};
  const [editor, setEditor] = useState<MenuEditor>();
  const [error, setError] = useState("");
  const ungrouped = items.filter(item => !categories.some(category => category.id === item.categoryId));
  const categoryName = (category: ServiceCategory) => t(category.en || category.ar, category.ar);
  const showEditor = (next?: MenuEditor) => { setError(""); setEditor(next); };

  async function save(nextItems: ServicePackage[], nextCategories: ServiceCategory[]) {
    if (await run({action: "services.configure", items: nextItems, categories: nextCategories, expectedRevision: state.business.services?.revision ?? 0}, t("Service menu saved", "اتحفظت قائمة الخدمات"))) showEditor();
  }

  function saveCategory(event: FormEvent<HTMLFormElement>, category?: ServiceCategory) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const ar = String(data.get("ar")).trim();
    const en = String(data.get("en")).trim();
    if (!ar) { setError(t("Enter a category name in Arabic.", "اكتب اسم التصنيف بالعربي.")); return; }
    const next = {id: category?.id ?? crypto.randomUUID(), ar, en};
    void save(items, category ? categories.map(item => item.id === category.id ? next : item) : [...categories, next]);
  }

  function saveService(event: FormEvent<HTMLFormElement>, service?: ServicePackage) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get("title")).trim();
    const price = parseServicePrice(String(data.get("price")));
    if (!title || !Number.isSafeInteger(price) || price < 0 || price > 10000000) {
      setError(t("Enter a service name and a price from 0 to 100,000 EGP, with up to two decimals.",
        "اكتب اسم الخدمة وسعر من 0 لـ 100,000 جنيه بحد أقصى رقمين بعد العلامة."));
      return;
    }
    const costText = String(data.get("cost")).trim();
    const cost = costText ? parseServicePrice(costText) : undefined;
    if (cost !== undefined && (!Number.isSafeInteger(cost) || cost > 10000000)) {
      setError(t("Enter a cost from 0 to 100,000 EGP, or leave it empty.", "اكتب تكلفة من 0 لـ 100,000 جنيه، أو سيبها فاضية."));
      return;
    }
    const next: ServicePackage = {
      id: service?.id ?? crypto.randomUUID(), title, price, ...(cost === undefined ? {} : { cost }),
      categoryId: String(data.get("category") ?? "") || undefined,
      icon: data.get("icon") as ServicePackage["icon"], active: data.has("active"), passEligible: data.has("passEligible"),
    };
    void save(service ? items.map(item => item.id === service.id ? next : item) : [...items, next], categories);
  }

  function moveCategory(index: number, direction: -1 | 1) {
    const next = [...categories];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    void save(items, next);
  }

  const categoryForm = (category?: ServiceCategory) => <form className="service-editor" onSubmit={event => saveCategory(event, category)}>
    <fieldset disabled={busy}>
      <div className="form-row">
        <label>{t("Arabic category name", "اسم التصنيف بالعربي")}<input name="ar" required dir="rtl" maxLength={60} defaultValue={category?.ar}/></label>
        <label>{t("English name (optional)", "الاسم بالإنجليزي (اختياري)")}<input name="en" dir="ltr" maxLength={60} defaultValue={category?.en}/></label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="service-menu-actions">
        <button className="btn primary">{category ? t("Save category", "احفظ التصنيف") : t("Create category", "أنشئ التصنيف")}</button>
        <button className="btn secondary" type="button" onClick={() => showEditor()}>{t("Cancel", "إلغاء")}</button>
      </div>
    </fieldset>
  </form>;

  const serviceForm = (categoryId?: string, service?: ServicePackage) => <form className="service-editor" onSubmit={event => saveService(event, service)}>
    <fieldset disabled={busy}>
      <div className="form-row">
        <label>{t("Service name", "اسم الخدمة")}<input name="title" required dir="auto" maxLength={80} defaultValue={service?.title}/></label>
        <label>{t("Price (EGP)", "السعر (جنيه)")}<input name="price" required inputMode="decimal" dir="ltr" defaultValue={service ? service.price / 100 : undefined}/></label>
      </div>
      {/* Every icon is one tile; the saved icon is simply the selected tile. Native radios give arrow keys. */}
      <fieldset className="service-icon-picker">
        <legend>{t("Icon", "الأيقونة")}</legend>
        <div className="service-icon-grid">{serviceIcons.map(id => { const Icon = icons[id].Icon; return <label key={id} className="service-icon-option">
          <input type="radio" name="icon" value={id} defaultChecked={(service?.icon ?? serviceIcons[0]) === id} aria-label={t(iconNames[id].en, iconNames[id].ar)}/>
          <Icon size={24} aria-hidden/><span className="service-icon-check" aria-hidden><Check size={12}/></span>
        </label>; })}</div>
      </fieldset>
      <details className="service-editor-options">
        <summary>{t("Service options", "خيارات الخدمة")}<ChevronDown size={16} aria-hidden/></summary>
        <div className="form-row">
          {categories.length > 0 && <label>{t("Category", "التصنيف")}<select name="category" defaultValue={service?.categoryId ?? categoryId ?? ""}>
            <option value="">{t("Uncategorized", "من غير تصنيف")}</option>
            {categories.map(category => <option key={category.id} value={category.id}>{categoryName(category)}</option>)}
          </select></label>}
          <label>{t("Cost to you (EGP, optional)", "تكلفتها عليك (جنيه، اختياري)")}<input name="cost" inputMode="decimal" dir="ltr" aria-describedby="service-cost-note" defaultValue={service?.cost === undefined ? undefined : service.cost / 100}/>
            <small id="service-cost-note">{t("Only you see it, in your reports.", "بتظهر ليك إنت بس، في التقارير.")}</small></label>
        </div>
        <label className="policy-assisted"><input type="checkbox" name="active" defaultChecked={service?.active ?? true}/>{t("Available to guests", "متاحة للعملاء")}</label>
        <label className="policy-assisted"><input type="checkbox" name="passEligible" defaultChecked={service?.passEligible === true}/>{t("Can be sold on a wash pass", "تتباع في اشتراك غسيل")}</label>
      </details>
      {error && <p role="alert">{error}</p>}
      <div className="service-menu-actions">
        <button className="btn primary">{service ? t("Save service", "احفظ الخدمة") : t("Create service", "أنشئ الخدمة")}</button>
        <button type="button" className="btn secondary" onClick={() => showEditor()}>{t("Cancel", "إلغاء")}</button>
        {service && <button type="button" className="text-link" onClick={async () => {
          if (await ask({ t, title: t("Remove this service from the menu?", "تحذف الخدمة دي من القائمة؟"), action: t("Remove service", "احذف الخدمة"), danger: true })) void save(items.filter(item => item.id !== service.id), categories);
        }}><Trash2 size={15} aria-hidden/>{t("Remove service", "احذف الخدمة")}</button>}
      </div>
    </fieldset>
  </form>;

  return <section className="service-menu-catalog" aria-labelledby="service-categories">
    <div className="service-menu-header">
      <div><h2 id="service-categories">{t("Services across branches", "خدمات كل الفروع")}</h2>
        {returnBranch && <a className="text-link" href={withBranch("/?view=services", returnBranch)}>{t("Return to branch availability", "ارجع لخدمات الفرع")}</a>}
      </div>
      <button type="button" className="btn primary" disabled={busy || categories.length >= 20}
        onClick={() => showEditor({kind: "category"})}><Plus size={17} aria-hidden/>{t("Add category", "ضيف تصنيف")}</button>
    </div>
    {editor?.kind === "category" && !editor.id && categoryForm()}
    {[...categories, ...(!categories.length || ungrouped.length ? [undefined] : [])].map((category, index) => {
      const id = category?.id;
      const name = category ? categoryName(category) : t("Uncategorized", "من غير تصنيف");
      const group = category ? items.filter(item => item.categoryId === id) : ungrouped;
      const editingCategory = category && editor?.kind === "category" && editor.id === id;
      const addingService = editor?.kind === "service" && !editor.id && editor.categoryId === id;
      return <section key={id ?? "uncategorized"} className="panel service-menu-group" aria-labelledby={"menu-group-" + (id ?? "other")}>
        <div className="service-menu-header">
          <h3 id={"menu-group-" + (id ?? "other")} dir="auto">{name}</h3>
          {category && <button type="button" className="icon-button" disabled={busy} aria-label={t(`Edit category: ${name}`, `عدّل تصنيف: ${name}`)}
            onClick={() => showEditor(editingCategory ? undefined : {kind: "category", id})}><Pencil size={16} aria-hidden/></button>}
        </div>
        {editingCategory && <>
          {categoryForm(category)}
          <div className="service-menu-actions">
            <button type="button" className="btn secondary" disabled={busy || index === 0} onClick={() => moveCategory(index, -1)}>{t("Move up", "طلّع فوق")}</button>
            <button type="button" className="btn secondary" disabled={busy || index === categories.length - 1} onClick={() => moveCategory(index, 1)}>{t("Move down", "نزّل تحت")}</button>
            <button type="button" className="text-link" disabled={busy} onClick={async () => {
              if (await ask({ t, title: t("Remove this category?", "تحذف التصنيف؟"), text: t("Its services will move to Uncategorized.", "خدماته هتتنقل لقسم من غير تصنيف."), action: t("Remove category", "احذف التصنيف"), danger: true })) {
                void save(items.map(item => item.categoryId === id ? {...item, categoryId: undefined} : item), categories.filter(item => item.id !== id));
              }
            }}><Trash2 size={15} aria-hidden/>{t("Remove category", "احذف التصنيف")}</button>
          </div>
        </>}
        {group.length > 0 && <ul className="service-menu-list">{group.map(service => <li key={service.id}>
          <div className="service-menu-row">
            <ServiceIcon icon={service.icon}/><b dir="auto">{service.title}</b>
            {!service.active && <span className="service-availability">{t("Hidden", "مخفية")}</span>}
            <bdi>{servicePrice(service.price)} {t("EGP", "ج.م")}</bdi>
            <button type="button" className="icon-button" disabled={busy} aria-label={t(`Edit service: ${service.title}`, `عدّل خدمة: ${service.title}`)}
              onClick={() => showEditor(editor?.id === service.id ? undefined : {kind: "service", id: service.id})}><Pencil size={16} aria-hidden/></button>
          </div>
          {editor?.kind === "service" && editor.id === service.id && serviceForm(id, service)}
        </li>)}</ul>}
        {addingService ? serviceForm(id) : <button type="button" className="btn secondary service-menu-add" disabled={busy || items.length >= 30}
          onClick={() => showEditor({kind: "service", categoryId: id})}><Plus size={17} aria-hidden/>{t("Add service", "ضيف خدمة")}</button>}
      </section>;
    })}
  </section>;
}

export function BranchServiceAvailability({ catalog, primaryBranch, primary, t, run, busy }: {
  catalog?: ServiceCatalog; primaryBranch?: string; primary?: boolean; t:T; run:(command:Command,message?:string)=>Promise<Workspace|null>; busy:boolean;
}) {
  const [hidden,setHidden]=useState(()=>catalog?.hiddenIds??[]);
  const items=catalog?.items.filter(item=>item.active)??[];
  return <section className="panel form-panel" aria-labelledby={primary?"primary-branch-services":undefined}>
    <h2 id={primary?"primary-branch-services":undefined}>{primary?t("Services at this branch","الخدمات المتاحة في الفرع ده"):t("Branch service menu","خدمات الفرع")}</h2>
    <p>{!items.length
      ? t("No active services in the shared menu yet.", "لسه مفيش خدمات مفعّلة في قائمة كل الفروع.")
      : primary
        ? t("Untick services this branch doesn't offer, like services only sold at a VIP branch. Other branches keep their own choices.",
          "شيل علامة الخدمات اللي الفرع ده مش بيقدّمها، زي خدمات فرع الـVIP. كل فرع تاني له اختياراته.")
        : t("Choose the services available at this branch.", "اختار الخدمات المتاحة في الفرع ده.")}</p>
    {primaryBranch&&<a className="text-link" href={withBranch("/?view=services&returnBranch="+encodeURIComponent(typeof location === "undefined" ? "" : currentBranch() ?? ""),primaryBranch)}>{t("Edit the shared menu","عدّل قائمة كل الفروع")}</a>}
    {items.length>0&&<form onSubmit={event=>{event.preventDefault();void run({action:"services.availability",hiddenIds:hidden},t("Branch menu saved","اتحفظت خدمات الفرع"));}}>
      {items.map(item=><label className="policy-assisted" key={item.id}>
        <input type="checkbox" checked={!hidden.includes(item.id)} disabled={busy}
          onChange={event=>setHidden(current=>event.target.checked?current.filter(id=>id!==item.id):[...current,item.id])}/>
        {item.title}
      </label>)}
      <button className="btn primary" disabled={busy}>{t("Save branch availability","احفظ الخدمات المتاحة")}</button>
    </form>}
  </section>;
}
