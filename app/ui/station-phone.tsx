"use client";
// A worker's own phone, paired to one station by QR. No account or app: the server keeps a
// signed cookie for this phone and checks the pairing on every request.
import "./station-mode.css";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, LogOut, QrCode, TriangleAlert, UserRound } from "lucide-react";
import Brand from "./ranna-brand";
import StationMode from "./station-mode";
import type { CarLookup, GuestLookup } from "./quick-register";
import type { Command, Workspace } from "../../lib/model";
import { stationName } from "../../lib/stations";

type Worker = { id: string; name: string };
type View = { device: { station: string; label: string; kind: "phone" | "wall"; expiresAt: number }; worker?: Worker; needsWorker: boolean; workspace: Workspace; amounts?: Record<string, number | null> };
type Screen = { kind: "loading" } | { kind: "pair"; pair: string } | { kind: "pin"; pair: string; workers: Worker[] } | { kind: "unpaired"; message: string } | { kind: "ready"; view: View };

const post = async (body: unknown) => {
  const response = await fetch("/api/station", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
  return { status: response.status, data: await response.json() as View & { error?: string; workers?: Worker[]; needsPassword?: boolean; issued?: { id: string; url: string }; url?: string } };
};

export default function StationPhone() {
  const [ar, setAr] = useState(true);
  const t = useCallback((en: string, arabic: string) => ar ? arabic : en, [ar]);
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [links, setLinks] = useState<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (text: string, error = false) => { setNotice({ text, error }); clearTimeout(timer.current); timer.current = setTimeout(() => setNotice(undefined), 3800); };

  useEffect(() => { try { setAr((localStorage.getItem("ranna-language-v2") || "ar") === "ar"); } catch { /* private mode */ } }, []);
  useEffect(() => { document.documentElement.lang = ar ? "ar" : "en"; document.documentElement.dir = ar ? "rtl" : "ltr"; try { localStorage.setItem("ranna-language-v2", ar ? "ar" : "en"); } catch { /* private mode */ } }, [ar]);

  const load = useCallback(async () => {
    const response = await fetch("/api/station", { credentials: "same-origin", cache: "no-store" }).catch(() => null);
    if (!response) return;
    const data = await response.json();
    if (response.ok) setScreen(s => s.kind === "pair" || s.kind === "pin" ? s : { kind: "ready", view: data });
    else if (response.status === 401) setScreen(s => s.kind === "pair" || s.kind === "pin" ? s : { kind: "unpaired", message: data.error });
  }, []);
  useEffect(() => {
    // The pairing code travels in the URL fragment, so it never reaches server logs.
    const pair = new URLSearchParams(location.hash.slice(1)).get("pair");
    if (pair) { history.replaceState(null, "", "/station"); setScreen({ kind: "pair", pair }); } else void load();
  }, [load]);
  useEffect(() => {
    if (screen.kind !== "ready") return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5000);
    const wake = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", wake);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", wake); };
  }, [screen.kind, load]);

  const send = async (body: unknown, success?: string) => {
    setBusy(true);
    try {
      const { status, data } = await post(body);
      if (status === 428 && data.needsPassword) { say(t("Enter the station password.", "اكتب كلمة سر المحطة."), true); return null; }
      if (status === 428 && data.workers && screen.kind === "pair") { setScreen({ kind: "pin", pair: screen.pair, workers: data.workers }); return null; }
      if (status === 401) { setScreen({ kind: "unpaired", message: data.error ?? "" }); return null; }
      if (status >= 400) { say(data.error ?? t("Could not save. Try again.", "ماتحفظش. جرّب تاني."), true); if (screen.kind === "ready") void load(); return null; }
      const issued = data.issued;
      if (issued) setLinks(l => ({ ...l, [issued.id]: issued.url }));
      setScreen({ kind: "ready", view: data });
      if (success) say(success);
      return data.workspace;
    } catch { say(t("No connection. Try again.", "مفيش اتصال. جرّب تاني."), true); return null; }
    finally { setBusy(false); }
  };
  // Reopening a car's QR: the server signs the link only for a car this station shows.
  const tracking = async (id: string) => {
    const { status, data } = await post({ action: "link", id });
    if (status === 401) setScreen({ kind: "unpaired", message: data.error ?? "" });
    else if (status >= 400) say(data.error ?? t("Could not save. Try again.", "ماتحفظش. جرّب تاني."), true);
    return status < 400 ? data.url as string : undefined;
  };
  const run = (command: Command, success?: string) => send({ action: "command", command, requestId: crypto.randomUUID() }, success);

  const langButton = <button type="button" className="btn secondary station-phone-lang" onClick={() => setAr(!ar)}>{ar ? "English" : "عربي"}</button>;
  const toast = notice && <div role={notice.error ? "alert" : "status"} className={`toast is-${notice.error ? "error" : "success"}`}>{notice.error ? <TriangleAlert size={18} /> : <CheckCircle2 size={18} />} {notice.text}</div>;
  const frame = (children: React.ReactNode) => <div className="app-shell station-phone"><main className="app-main"><header className="station-phone-bar"><Brand />{langButton}</header>{children}</main>{toast}</div>;

  if (screen.kind === "loading") return frame(<div className="station-empty"><Loader2 className="spin" size={32} aria-hidden /></div>);
  if (screen.kind === "unpaired") return frame(<section className="station-phone-card">
    <QrCode size={44} aria-hidden />
    <h1>{t("Pair this phone", "وصّل الموبايل ده بمحطة")}</h1>
    <p>{screen.message || t("Ask the manager to show the station QR, then scan it with this phone's camera.", "اطلب من المدير يفتح كود المحطة، وامسحه بكاميرا الموبايل ده.")}</p>
  </section>);
  if (screen.kind === "pair") return frame(<section className="station-phone-card">
    <QrCode size={44} aria-hidden />
    <h1>{t("Use this phone at a station?", "تستخدم الموبايل ده في محطة؟")}</h1>
    <p>{t("It will show only the cars at that station. No account or app needed. The manager can unpair it at any time.", "هيظهر عليه عربيات المحطة بس. مش محتاج حساب ولا تطبيق. المدير يقدر يفصله في أي وقت.")}</p>
    <label className="station-password"><span>{t("Station password", "كلمة سر المحطة")}</span><input type="password" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} placeholder={t("From the manager", "من المدير")} /></label>
    <button type="button" className="btn primary station-go" disabled={busy} onClick={() => void send({ action: "pair", pair: screen.pair, password }, t("Phone paired", "الموبايل اتوصّل"))}>{busy && <Loader2 className="spin" size={20} aria-hidden />}{t("Pair this phone", "وصّل الموبايل")}</button>
  </section>);
  if (screen.kind === "pin") return frame(<WorkerPicker t={t} busy={busy} workers={screen.workers.map(w => ({ ...w, hasPin: true }))} title={t("Who is pairing this phone?", "مين بيوصّل الموبايل ده؟")}
    note={t("This printed QR needs a worker PIN.", "الكود المطبوع محتاج رقم سري لعامل.")}
    empty={t("No worker has a PIN yet. Ask the manager to set one in Settings → Stations.", "مفيش عامل ليه رقم سري لسه. اطلب من المدير يعمله من الإعدادات ← المحطات.")}
    choose={(worker, pin) => void send({ action: "pair", pair: screen.pair, password, worker, pin }, t("Phone paired", "الموبايل اتوصّل"))} />);

  const { view } = screen, state = view.workspace;
  const station = stationName(state, view.device.station, ar ? "ar" : "en");
  if (view.needsWorker) return frame(<WorkerPicker t={t} busy={busy} title={t(`${station}: who is working?`, `${station}: مين شغال؟`)}
    note={t("Tap your name once. It is saved with each car you move until the shift ends.", "اضغط على اسمك مرة واحدة. هيتسجّل مع كل عربية تنقلها لحد آخر الوردية.")}
    empty={t("No workers are on this shift. Ask the manager.", "مفيش عمال على الوردية دي. اسأل المدير.")}
    workers={(state.employees ?? []).map(e => ({ id: e.id, name: e.name, hasPin: Boolean(e.hasPin) }))}
    choose={(worker, pin) => void send({ action: "worker", worker, ...(pin ? { pin } : {}) })} />);

  const top = <div className="station-phone-worker">
    <span><UserRound size={16} aria-hidden /> {view.worker ? view.worker.name : t("No name", "من غير اسم")}</span>
    {view.worker && <button type="button" className="btn secondary" disabled={busy} onClick={() => void send({ action: "signout" })}><LogOut size={16} aria-hidden /> {t("Not me", "مش أنا")}</button>}
  </div>;
  const lookup = async (phone: string) => {
    const { status, data } = await post({ action: "lookup", phone });
    return status === 200 ? data as unknown as Awaited<ReturnType<GuestLookup>> : null;
  };
  const findCar = async (plate: string) => {
    const { status, data } = await post({ action: "plate", plate });
    return status === 200 ? (data as unknown as { car: Awaited<ReturnType<CarLookup>> }).car : null;
  };
  return frame(<StationMode state={state} amounts={view.amounts} t={t} run={run} busy={busy} phone={{ station: view.device.station, top }}
    tracking={tracking}
    registration={(view.device.station === "reception" || view.device.station === "both") ? { link: id => links[id], lookup, findCar } : undefined} />);
}

function WorkerPicker({ t, busy, workers, title, note, empty, choose }: {
  t: (en: string, ar: string) => string; busy: boolean; workers: (Worker & { hasPin: boolean })[]; title: string; note: string; empty: string;
  choose: (worker: string, pin?: string) => void;
}) {
  const [picked, setPicked] = useState<Worker & { hasPin: boolean }>();
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const pin = String(new FormData(e.currentTarget).get("pin") || ""); if (picked) choose(picked.id, pin); };
  if (picked) return <form className="station-phone-card" onSubmit={submit}>
    <h1>{picked.name}</h1>
    <label>{t("Your 4-digit PIN", "الرقم السري (4 أرقام)")}
      <input name="pin" type="password" inputMode="numeric" autoComplete="off" pattern="\d{4}" maxLength={4} required autoFocus dir="ltr" className="station-pin" />
    </label>
    <button type="submit" className="btn primary station-go" disabled={busy}>{busy && <Loader2 className="spin" size={20} aria-hidden />}{t("Continue", "كمّل")}</button>
    <button type="button" className="btn secondary" onClick={() => setPicked(undefined)}>{t("Back", "رجوع")}</button>
  </form>;
  return <section className="station-phone-card">
    <h1>{title}</h1>
    <p>{note}</p>
    {workers.length ? <ul className="station-workers" role="list">{workers.map(w => <li key={w.id}>
      <button type="button" disabled={busy} onClick={() => w.hasPin ? setPicked(w) : choose(w.id)}>{w.name}</button>
    </li>)}</ul> : <p className="station-muted">{empty}</p>}
  </section>;
}
