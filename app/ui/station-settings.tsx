"use client";
// Settings → Stations. One switch with good defaults; everything a manager rarely changes
// sits in the page's collapsed "Advanced" sections, which open by themselves when changed.
import { useDialogs } from "./confirm-dialog";
import "./station-settings.css";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Eye, EyeOff, Loader2, QrCode, Trash2, X } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { activeEmployees } from "../../lib/vehicle";
import { allStations, defaultStationConfig, deviceLive, stationName, visibleSections, MVP_STATIONS, type StationConfig, type StationLabel } from "../../lib/stations";
import AdvancedSettings from "./advanced-settings";
import BrandedQR from "./branded-qr";
import { SettingsTitle } from "./settings-help";
import { branchFetch } from "./branch-navigation";

type T = (en: string, ar: string) => string;
type Props = { state: Workspace; t: T; run: (cmd: Command, success?: string) => Promise<Workspace | null>; busy: boolean; reload: () => void };
type Until = "shift" | "7" | "30";

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const label = (x: StationLabel, ar: boolean) => ar ? x.ar : x.en || x.ar;
const sameAsDefault = (c: StationConfig) => {
  const d = defaultStationConfig(), ids = (xs: StationLabel[]) => xs.map(x => x.id + ":" + x.ar).join();
  return ids(c.stations) === ids(d.stations) && ids(visibleSections(c.sections)) === ids(d.sections) && !Object.keys(c.routes).length;
};
async function stationQr(body: unknown) {
  const response = await branchFetch("/api/station-qr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json() as { url?: string; error?: string; passwords?: Record<string, string> };
  if (!response.ok) throw new Error(data.error || "Could not save.");
  return data;
}

export default function StationSettings(props: Props) {
  const { state, t, run, busy } = props;
  const config = state.business.stations;
  const on = Boolean(config?.enabled);
  const ar = t("en", "ar") === "ar";
  const route = allStations(state);
  return <div className="station-settings">
    <section className="panel form-panel">
      <SettingsTitle title={t("Station mode", "وضع المحطات")} topic="stations" t={t} />
      <div className="business-feature">
        <div><b id="stations-switch">{t("Use station mode", "شغّل وضع المحطات")}</b>
          <p id="stations-switch-help">{MVP_STATIONS
            ? t("Two phones. Reception registers a car and its wash starts. Pickup marks it ready, then handed off. My shift keeps working as before.", "موبايلين: الاستقبال يسجّل العربية والغسيل يبدأ على طول، والتسليم يعلّمها جاهزة وبعدين اتسلّمت. ورديتي بتفضل زي ما هي.")
            : t("Each phone stays on one station and moves a car on with one button. My shift keeps working as before.", "كل موبايل يبقى على محطة وينقل العربية بزرار واحد. ورديتي بتفضل زي ما هي.")}</p></div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="stations-switch" aria-describedby="stations-switch-help" className={`toggle ${on ? "on" : ""}`} disabled={busy}
          onClick={() => void run({ action: "stations.configure", config: { ...(config ?? defaultStationConfig()), enabled: !on } }, on ? t("Station mode is off", "وضع المحطات اتقفل") : t("Station mode is on", "وضع المحطات اشتغل"))}><span /></button>
      </div>
      {on && config && <>
        <div className="station-summary">
          <span className="station-summary-label">{t("Every car goes", "العربية بتمشي")}</span>
          <ol className="station-path" aria-label={t("Station order", "ترتيب المحطات")}>{route.map((x, i) => <li key={x.id}>{label(x, ar)}{i < route.length - 1 && <span aria-hidden className="station-path-arrow">{ar ? "←" : "→"}</span>}</li>)}</ol>
          {!MVP_STATIONS && <><span className="station-summary-label">{t("Sections", "الأقسام")}</span>
          <ul className="station-path is-sections">{visibleSections(config.sections).map(x => <li key={x.id}>{label(x, ar)}</li>)}</ul></>}
        </div>
        {/* MVP: middle stations, sections and per-service routes are hidden (kept in the saved config). */}
        {!MVP_STATIONS && <AdvancedSettings changed={!sameAsDefault(config)} t={t}>
          <StationEditor key={JSON.stringify(config)} {...props} config={config} />
        </AdvancedSettings>}
      </>}
    </section>
    {on && <StationPhones {...props} />}
  </div>;
}

function StationEditor({ state, t, run, busy, config }: Props & { config: StationConfig }) {
  // VIP runs as its own branch: an old VIP section is left out here and dropped when the stations are saved.
  const [draft, setDraft] = useState(() => {
    const sections = visibleSections(config.sections);
    return { ...structuredClone(config), sections: sections.length ? structuredClone(sections) : defaultStationConfig().sections };
  });
  const ar = t("en", "ar") === "ar";
  const services = state.business.services?.items.filter(i => i.active) ?? [];
  const edit = (change: (d: StationConfig) => void) => setDraft(d => { const next = structuredClone(d); change(next); return next; });
  const names = (key: "stations" | "sections", title: string, help: string, add: string) => <fieldset className="station-names">
    <legend>{title}</legend>
    <p className="field-help">{help}</p>
    <ol>{draft[key].map((x, i) => <li key={x.id}>
      <input required maxLength={30} value={x.ar} aria-label={t(`${title} ${i + 1}`, `${title} ${i + 1}`)}
        onChange={e => edit(d => { d[key][i].ar = e.target.value; d[key][i].en = ""; })} />
      {key === "stations" && <button type="button" className="icon-button" disabled={i === 0} aria-label={t(`Move ${x.ar} earlier`, `قدّم ${x.ar}`)}
        onClick={() => edit(d => { [d.stations[i - 1], d.stations[i]] = [d.stations[i], d.stations[i - 1]]; })}><ArrowUp size={18} aria-hidden /></button>}
      <button type="button" className="icon-button" disabled={draft[key].length === 1} aria-label={t(`Remove ${x.ar}`, `شيل ${x.ar}`)}
        onClick={() => edit(d => {
          const [removed] = d[key].splice(i, 1);
          if (key === "stations") for (const id of Object.keys(d.routes)) { d.routes[id] = d.routes[id].filter(s => s !== removed.id); if (!d.routes[id].length) delete d.routes[id]; }
        })}><Trash2 size={18} aria-hidden /></button>
    </li>)}</ol>
    {draft[key].length < 6 && <button type="button" className="btn secondary" onClick={() => edit(d => { d[key].push({ id: newId(key === "stations" ? "st" : "sec"), ar: "", en: "" }); })}>{add}</button>}
  </fieldset>;
  const save = () => run({ action: "stations.configure", config: { ...draft, routes: Object.fromEntries(Object.entries(draft.routes).filter(([id]) => services.some(s => s.id === id))) } }, t("Stations saved", "اتحفظت المحطات"));
  return <form className="station-editor" onSubmit={e => { e.preventDefault(); void save(); }}>
    {names("stations", t("Stations between reception and pickup", "المحطات بين الاستقبال والتسليم"), t("In the order cars go through them.", "بالترتيب اللي العربية بتعدّي بيه."), t("Add a station", "ضيف محطة"))}
    {names("sections", t("Sections", "الأقسام"), t("Each section keeps its own line at this branch, like cars and trucks. VIP is set up as its own branch.", "كل قسم له دوره في الفرع ده، زي الملاكي والنقل. الـVIP بيتعمل فرع لوحده."), t("Add a section", "ضيف قسم"))}
    {services.length > 0 && <fieldset className="station-names">
      <legend>{t("Services that skip a station", "خدمات بتعدّي محطات أقل")}</legend>
      <p className="field-help">{t("By default every service goes through every station. Untick a station a service doesn't need, like Interior for an outside wash.", "كل الخدمات بتعدّي على كل المحطات. شيل العلامة من المحطة اللي الخدمة مش محتاجاها، زي الداخلي للغسيل الخارجي.")}</p>
      {services.map(service => {
        const path = draft.routes[service.id] ?? draft.stations.map(x => x.id);
        return <div className="station-service" key={service.id} role="group" aria-label={service.title}><b>{service.title}</b><div>{draft.stations.map(x =>
          <label key={x.id}><input type="checkbox" checked={path.includes(x.id)} disabled={path.length === 1 && path.includes(x.id)} onChange={e => edit(d => {
            const next = e.target.checked ? [...path, x.id] : path.filter(id => id !== x.id);
            if (next.length === d.stations.length) delete d.routes[service.id]; else d.routes[service.id] = d.stations.map(s => s.id).filter(id => next.includes(id));
          })} />{label(x, ar) || t("New station", "محطة جديدة")}</label>)}</div></div>;
      })}
    </fieldset>}
    <button type="submit" className="btn primary" disabled={busy}>{t("Save stations", "احفظ المحطات")}</button>
  </form>;
}

const dateLabel = (time: number, ar: boolean) => new Intl.DateTimeFormat(ar ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "Africa/Cairo", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(time);

/** Pair a worker's phone with one tap per station. Printed QRs, pairing length and PINs are advanced. */
function StationPhones({ state, t, run, busy, reload }: Props) {
  const { ask } = useDialogs();
  const ar = t("en", "ar") === "ar";
  const [qr, setQr] = useState<{ url: string; station: string; kind: "phone" | "wall" }>();
  const [until, setUntil] = useState<Until>("shift");
  // Saved passwords (managers only), what is typed in each field, and which are shown in plain text.
  const [saved, setSaved] = useState<Record<string, string>>({}), [draft, setDraft] = useState<Record<string, string>>({}), [shown, setShown] = useState<Record<string, boolean>>({});
  // First QR for a station with no password: ask for one in a modal, then show the QR.
  const [first, setFirst] = useState<{ station: string; kind: "phone" | "wall"; length: Until }>();
  const [firstPw, setFirstPw] = useState("");
  const passwordKey = Object.keys(state.stationPasswords ?? {}).sort().join();
  const [wallStation, setWallStation] = useState("pickup");
  const [wallUntil, setWallUntil] = useState<Until>("30");
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [pinFor, setPinFor] = useState("");
  const closeQr = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  // On a phone the QR covers the screen so it is easy to hold out for scanning.
  useEffect(() => {
    if (!qr) return;
    closeQr.current?.focus();
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setQr(undefined); };
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("keydown", escape); opener.current?.focus(); };
  }, [qr]);
  const stations = allStations(state);
  const name = (id: string) => stationName(state, id, ar ? "ar" : "en");
  // Phones paired to a station that is hidden now (MVP) no longer work, so they are not listed.
  const live = (state.stationDevices ?? []).filter(d => deviceLive(d) && stations.some(x => x.id === d.station));
  const workers = activeEmployees(state);
  const call = async (key: string, body: unknown, after?: (data: { url?: string; passwords?: Record<string, string> }) => void) => {
    setWorking(key); setError("");
    try { const data = await stationQr(body); after?.(data); reload(); }
    catch (e) { setError(e instanceof Error ? e.message : t("Could not save.", "ماتحفظش.")); }
    finally { setWorking(""); }
  };
  useEffect(() => {
    if (!passwordKey) return;
    let live = true;
    stationQr({ action: "reveal" }).then(data => { if (live && data.passwords) setSaved(data.passwords); }).catch(() => undefined);
    return () => { live = false; };
  }, [passwordKey]);
  const savePassword = (station: string, password: string, after?: () => void) =>
    void call(station + "pw", { action: "password", station, password }, () => { setSaved(x => ({ ...x, [station]: password })); setDraft(x => { const { [station]: _gone, ...rest } = x; return rest; }); after?.(); });
  const showQr = (station: string, kind: "phone" | "wall", length: Until, passwordSaved = false) => {
    opener.current = document.activeElement as HTMLElement | null;
    if (!passwordSaved && !state.stationPasswords?.[station]) { setFirstPw(""); setError(""); setFirst({ station, kind, length }); return; }
    void call(station + kind, { action: "create", station, kind, until: length }, data => data.url && setQr({ url: data.url, station, kind }));
  };
  const advancedChanged = until !== "shift" || live.some(d => d.kind === "wall") || workers.some(e => e.hasPin);
  return <section className="panel form-panel station-phones">
    <SettingsTitle title={t("Station phones", "موبايلات المحطات")} topic="stations" t={t} />
    <p>{t("Tap QR, then the worker scans it with their own phone. It opens that station only, with no account or app.", "اضغط QR وخلّي العامل يمسحه بموبايله. هيفتح المحطة دي بس، من غير حساب ولا تطبيق.")}</p>
    <p className="field-help">{t("Each station needs a password first. Workers type it after scanning, and every QR stays valid for at least 12 hours. Changing the password applies to all of that station's QR codes.", "كل محطة محتاجة كلمة سر الأول. العامل بيكتبها بعد المسح، وكل كود صالح 12 ساعة على الأقل. تغيير الكلمة بيسري على كل أكواد المحطة.")}</p>
    <ul className="station-list-rows" role="list">{stations.map(x => {
      const paired = live.filter(d => d.station === x.id && d.pairedAt).length;
      const has = Boolean(state.stationPasswords?.[x.id]), value = draft[x.id] ?? saved[x.id] ?? "", changed = value !== (saved[x.id] ?? "") && value.length >= 6;
      return <li key={x.id}>
        <div><b>{name(x.id)}</b><small>{paired ? t(`${paired} phone${paired > 1 ? "s" : ""} paired`, `${paired} موبايل متوصّل`) : t("No phone yet", "مفيش موبايل لسه")}</small></div>
        <button type="button" className="btn secondary" disabled={busy || Boolean(working)} onClick={() => showQr(x.id, "phone", until)}>
          {working === x.id + "phone" ? <Loader2 className="spin" size={18} aria-hidden /> : <QrCode size={18} aria-hidden />} QR</button>
        <form className="station-password" onSubmit={e => { e.preventDefault(); if (changed) savePassword(x.id, value); }}>
          <label><span>{t("Station password", "كلمة سر المحطة")}</span>
            <span className="station-password-field"><input type={shown[x.id] ? "text" : "password"} autoComplete="off" minLength={6} maxLength={64} value={value} placeholder={has && !saved[x.id] ? t("Saved. Type a new one to change it.", "محفوظة. اكتب واحدة جديدة لتغييرها.") : t("At least 6 characters", "6 حروف على الأقل")} onChange={e => setDraft(d => ({ ...d, [x.id]: e.target.value }))} />
              <button type="button" className="icon-button" aria-pressed={Boolean(shown[x.id])} aria-label={shown[x.id] ? t("Hide password", "اخفي كلمة السر") : t("Show password", "اظهر كلمة السر")} onClick={() => setShown(v => ({ ...v, [x.id]: !v[x.id] }))}>{shown[x.id] ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}</button></span></label>
          {changed && <button type="submit" className="btn primary" disabled={Boolean(working)}>{working === x.id + "pw" ? <Loader2 className="spin" size={18} aria-hidden /> : null}{t("Save", "احفظ")}</button>}
        </form>
      </li>;
    })}</ul>
    {error && <p className="field-error" role="alert">{error}</p>}
    {first && <div className="station-qr station-first-password" role="dialog" aria-modal="true" aria-label={t(`Set a password for ${name(first.station)}`, `كلمة سر ${name(first.station)}`)}>
      <button type="button" className="icon-button station-qr-close" onClick={() => setFirst(undefined)} aria-label={t("Close", "اقفل")}><X size={20} aria-hidden /></button>
      <form className="station-password" onSubmit={e => { e.preventDefault(); const f = first; savePassword(f.station, firstPw, () => { setFirst(undefined); showQr(f.station, f.kind, f.length, true); }); }}>
        <h3>{t(`Set a password for ${name(first.station)}`, `اكتب كلمة سر ${name(first.station)}`)}</h3>
        <p className="field-help">{t("Workers type it after scanning this station's QR. You can view or change it any time under the station.", "العامل بيكتبها بعد مسح كود المحطة. تقدر تشوفها أو تغيّرها في أي وقت تحت المحطة.")}</p>
        <label><span>{t("Station password", "كلمة سر المحطة")}</span><input type="text" autoComplete="off" autoFocus required minLength={6} maxLength={64} value={firstPw} onChange={e => setFirstPw(e.target.value)} placeholder={t("At least 6 characters", "6 حروف على الأقل")} /></label>
        <button type="submit" className="btn primary" disabled={firstPw.length < 6 || Boolean(working)}>{t("Save and show QR", "احفظ واظهر الكود")}</button>
      </form>
    </div>}
    {qr && <div className="station-qr" role="dialog" aria-modal="true" aria-label={t(`QR for ${name(qr.station)}`, `كود ${name(qr.station)}`)}>
      <button ref={closeQr} type="button" className="icon-button station-qr-close" onClick={() => setQr(undefined)} aria-label={t("Close", "اقفل")}><X size={20} aria-hidden /></button>
      <BrandedQR value={qr.url} label={name(qr.station)} caption={qr.kind === "wall" ? t("STATION · PIN", "محطة · رقم سري") : t("STATION · 10 MIN", "محطة · 10 دقايق")} loading={t("Making the QR…", "بنجهّز الكود…")} error={t("Could not draw the QR.", "الكود ماتعملش.")} />
      <p className="field-help">{qr.kind === "wall" ? t("Print it and stick it at the station. Workers type their PIN after scanning.", "اطبعه والزقه عند المحطة. العامل بيكتب رقمه السري بعد المسح.") : t("Needs the station password. Valid for at least 12 hours.", "محتاج كلمة سر المحطة. صالح 12 ساعة على الأقل.")}</p>
      {qr.kind === "wall" && <button type="button" className="btn secondary" onClick={() => window.print()}>{t("Print", "اطبع")}</button>}
      <button type="button" className="btn primary station-qr-done" onClick={() => setQr(undefined)}>{t("Done", "تمام")}</button>
    </div>}
    {live.length > 0 && <>
      <h3 className="station-subhead">{t("Paired now", "متوصّل دلوقتي")}</h3>
      <ul className="station-list-rows" role="list">{live.map(d => <li key={d.id}>
        <div><b>{d.label}</b><small>{d.kind === "wall" ? t("Printed QR", "كود مطبوع") : d.pairedAt ? t("Paired", "متوصّل") : t("Waiting for scan", "مستني المسح")} · {t("until", "لحد")} {dateLabel(d.expiresAt, ar)}</small></div>
        <button type="button" className="btn secondary" disabled={busy} onClick={async () => { if (await ask({ t, title: t(`Unpair ${d.label}?`, `تفصل ${d.label}؟`), text: t("It stops working at once.", "هيقف فوراً."), action: t("Unpair", "افصل"), danger: true })) void run({ action: "device.revoke", id: d.id }, t("Phone unpaired", "الموبايل اتفصل")); }}>{t("Unpair", "افصل")}</button>
      </li>)}</ul>
    </>}
    <AdvancedSettings changed={advancedChanged} t={t}>
      <label>{t("Phones stay paired until", "الموبايل يفضل متوصّل لحد")}
        <select value={until} onChange={e => setUntil(e.target.value as Until)}>
          <option value="shift">{t("End of the shift", "آخر الوردية")}</option>
          <option value="7">{t("7 days", "7 أيام")}</option>
          <option value="30">{t("30 days", "30 يوم")}</option>
        </select></label>
      <fieldset className="station-names">
        <legend>{t("Printed QR for a fixed spot", "كود مطبوع لمكان ثابت")}</legend>
        <p className="field-help">{t("Stays until you unpair it. Customers can scan it too, so workers need a PIN to use it.", "بيفضل لحد ما تفصله. العملاء ممكن يمسحوه، علشان كده العامل محتاج رقم سري.")}</p>
        <div className="station-inline">
          <label>{t("Station", "المحطة")}<select value={wallStation} onChange={e => setWallStation(e.target.value)}>{stations.map(x => <option key={x.id} value={x.id}>{name(x.id)}</option>)}</select></label>
          <label>{t("Works for", "شغّال لمدة")}<select value={wallUntil} onChange={e => setWallUntil(e.target.value as Until)}><option value="7">{t("7 days", "7 أيام")}</option><option value="30">{t("30 days", "30 يوم")}</option></select></label>
        </div>
        <button type="button" className="btn secondary" disabled={busy || Boolean(working)} onClick={() => showQr(wallStation, "wall", wallUntil)}><QrCode size={18} aria-hidden /> {t("Make a printed QR", "اعمل كود للطباعة")}</button>
      </fieldset>
      {workers.length > 0 && <fieldset className="station-names">
        <legend>{t("Worker PINs", "الأرقام السرية للعمال")}</legend>
        <p className="field-help">{t("Optional. Stops workers tapping in as someone else. Needed for printed QRs.", "اختياري. بيمنع حد يسجّل باسم حد تاني. لازم للكود المطبوع.")}</p>
        <ul className="station-list-rows" role="list">{workers.map(e => <li key={e.id}>
          <div><b>{e.name}</b><small>{e.hasPin ? t("Has a PIN", "ليه رقم سري") : t("No PIN", "من غير رقم سري")}</small></div>
          {pinFor === e.id ? <form className="station-pin-form" onSubmit={ev => { ev.preventDefault(); const pin = String(new FormData(ev.currentTarget).get("pin")); void call("pin", { action: "pin", employee: e.id, pin }, () => setPinFor("")); }}>
            <input name="pin" type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} required autoFocus dir="ltr" aria-label={t(`New PIN for ${e.name}`, `رقم سري جديد لـ ${e.name}`)} />
            <button type="submit" className="btn primary" disabled={Boolean(working)}>{t("Save", "احفظ")}</button>
          </form> : <div className="station-row-actions">
            <button type="button" className="btn secondary" onClick={() => setPinFor(e.id)}>{e.hasPin ? t("Change", "غيّر") : t("Set PIN", "اعمل رقم سري")}</button>
            {e.hasPin && <button type="button" className="icon-button" disabled={Boolean(working)} aria-label={t(`Remove ${e.name}'s PIN`, `امسح رقم ${e.name} السري`)} onClick={() => void call("pin", { action: "pin", employee: e.id, pin: null })}><Trash2 size={18} aria-hidden /></button>}
          </div>}
        </li>)}</ul>
      </fieldset>}
    </AdvancedSettings>
  </section>;
}
