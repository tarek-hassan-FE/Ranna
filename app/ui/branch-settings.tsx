"use client";

import { ChevronDown, MapPin, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { branchSetupDefaults, type Branch } from "../../lib/branches";
import type { Workspace } from "../../lib/model";
import { operationDefaults } from "../../lib/operations";
import { waitingDefaults } from "../../lib/vehicle";
import { branchFetch, openBranch, withBranch } from "./branch-navigation";

type Translate = (en: string, ar: string) => string;

export function BranchSelect({ branches, active, fallback, busy, t }: {
  branches: Branch[]; active?: string; fallback: string; busy: boolean; t: Translate;
}) {
  if (branches.length < 2) {
    const only = branches[0]?.name ?? fallback;
    return only ? <span className="branch-select branch-label" title={only}>{only}</span> : null;
  }
  return <select className="branch-select" title={branches.find(branch => branch.id === active)?.name} aria-label={t("Active branch", "الفرع الحالي")}
    disabled={busy} value={active} onChange={event => openBranch(event.target.value)}>
    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
  </select>;
}

export function BranchSettings({ branches, active, primary, business, t }: {
  branches: Branch[]; active?: string; primary?: string; business: Workspace["business"]; t: Translate;
}) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | undefined>(undefined);
  const [remoteDefaults, setRemoteDefaults] = useState<ReturnType<typeof branchSetupDefaults>>();
  const [defaultsError, setDefaultsError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const defaults = !primary || active === primary ? branchSetupDefaults(business) : remoteDefaults;

  useEffect(() => {
    if (!creating || !primary || active === primary || remoteDefaults) return;
    const controller = new AbortController();
    branchFetch("/api/branches", { signal:controller.signal, cache:"no-store" }).then(async response => {
      if (!response.ok) throw new Error("Branch settings unavailable");
      setRemoteDefaults(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setDefaultsError(true); });
    return () => controller.abort();
  }, [active, primary, attempt, creating, remoteDefaults]);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !defaults) return;
    const fields = new FormData(event.currentTarget);
    requestId.current ??= crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      const response = await branchFetch("/api/branches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: requestId.current, name: fields.get("name"), mapUrl: "" }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status < 500) requestId.current = undefined;
        throw new Error(result.error);
      }
      location.assign(withBranch("/?view=overview", result.id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Could not save branch.", "تعذّر حفظ الفرع."));
      setBusy(false);
    }
  }

  return <section className="center-profile-card" aria-labelledby="profile-branches">
    <h2 id="profile-branches"><MapPin size={20} aria-hidden />{t("Branches", "الفروع")}</h2>
    {branches.length > 0 && <ul className="center-profile-branch-list">
      {branches.map(branch => <li key={branch.id}>
        <bdi><b>{branch.name}</b></bdi>
        {branch.id === active
          ? <span className="workspace-scope">{t("Current branch", "الفرع الحالي")}</span>
          : <a className="btn secondary" href={withBranch("/?view=settings", branch.id)}>{t("Open branch", "افتح الفرع")}</a>}
      </li>)}
    </ul>}
    <details className="center-profile-create-branch" onToggle={event => setCreating(event.currentTarget.open)}>
      <summary><Plus size={18} aria-hidden />{t("Add a branch", "ضيف فرع جديد")}<ChevronDown size={18} aria-hidden /></summary>
      <form onSubmit={add}>
        <label>{t("Branch name or location", "اسم الفرع أو المكان")}
          <input name="name" maxLength={70} required disabled={busy} /></label>
        {defaults ? <div className="branch-defaults">
          <p>{t("The center name, shared photos, menu and policy come from the center. The new branch has its own queue, team and settings.","اسم المركز والصور المشتركة والقائمة والسياسة من إعدادات المركز. الفرع الجديد له طابور وفريق وإعدادات خاصة بيه.")}</p>
          <dl>
            <div><dt>{t("Shared menu","قائمة الخدمات المشتركة")}</dt><dd>{defaults.menuEnabled?t("Enabled","مفعّلة"):t("No active menu","مفيش قائمة مفعّلة")}</dd></div>
            <div><dt>{t("Center policy","سياسة المركز")}</dt><dd>{defaults.policyPublished?t("Published","منشورة"):t("Optional · unpublished","اختيارية · لسه متَنشرتش")}</dd></div>
            <div><dt>{t("Check-in options","طرق تسجيل العملاء")}</dt><dd>{t("Entrance QR and direct pickup are on. QR check-in requires key handover.","كود المدخل والاستلام المباشر شغّالين. التسجيل بالكود بيحتاج تسليم المفتاح.")}</dd></div>
            <div><dt>{t("Arrival allowance","مهلة الوصول")}</dt><dd>{t(`${waitingDefaults.graceMinutes} min · staff confirm skips`,`${waitingDefaults.graceMinutes} د · الفريق يأكّد التخطي`)}</dd></div>
            <div><dt>{t("Service and alerts","مدد الخدمة والمتابعة")}</dt><dd>{t(`${operationDefaults.serviceMinutes} min usual service · follow up at ${operationDefaults.stalledMinutes} min in service and ${operationDefaults.pickupMinutes} min after ready`,`${operationDefaults.serviceMinutes} د مدة الخدمة · متابعة بعد ${operationDefaults.stalledMinutes} د في الخدمة و${operationDefaults.pickupMinutes} د بعد الجاهزية`)}</dd></div>
            <div><dt>{t("Handover instructions","تعليمات التسليم")}</dt><dd dir="auto">{defaults.pickup || t("None set","مفيش تعليمات")}</dd></div>
            <div><dt>{t("Payment instructions","تعليمات الدفع")}</dt><dd>{t("Off until configured for this branch","متوقفة لحد ما تضبطها للفرع ده")}</dd></div>
          </dl>
        </div> : defaultsError ? <p role="alert">{t("Could not load the new branch settings.","تعذّر تحميل إعدادات الفرع الجديد.")} <button type="button" className="text-link" onClick={()=>{setDefaultsError(false);setAttempt(n=>n+1);}}>{t("Retry","حاول تاني")}</button></p> : <p role="status">{t("Loading branch settings…","بنحمّل إعدادات الفرع…")}</p>}

        <label>{t("Branch name or location", "اسم الفرع أو المكان")}
          <input name="name" maxLength={70} required disabled={busy} /></label>
        <label>{t("Map link (optional)", "رابط الموقع (اختياري)")}
          <input name="mapUrl" type="url" maxLength={500} dir="ltr" disabled={busy} /></label>
        <button className="btn primary" disabled={busy || !defaults}>{t("Add branch", "ضيف فرع")}</button>
        {error && <p role="alert" className="center-profile-error">{error}</p>}
      </form>
    </details>
  </section>;
}
