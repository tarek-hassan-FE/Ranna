"use client";

import {useContext, useEffect, useId, useState} from "react";
import {planAllows} from "../../lib/entitlements";
import type {Workspace} from "../../lib/model";
import {publicCatalog} from "../../lib/service-packages";
import {activeEmployees, activeShifts} from "../../lib/vehicle";
import {branchFetch, withBranch} from "./branch-navigation";
import {PlanContext} from "./plan-access";

type Translate = (en: string, ar: string) => string;
type Staff = {role: string; revoked_at: string | null; branchIds?: string[]};

export default function BranchReadiness({state, branch, primary, t}: {
  state: Workspace; branch: string; primary?: string; t: Translate;
}) {
  const plan = useContext(PlanContext);
  const headingId = useId();
  const storageKey = "ranna-branch-readiness:" + branch;
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(storageKey) === "1"; } catch { return false; }
  });
  const [staff, setStaff] = useState<Staff[]>();
  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();
    branchFetch("/api/staff", {cache: "no-store", signal: controller.signal}, branch)
      .then(async response => {
        if (!response.ok) throw new Error();
        const {members}: {members: Staff[]} = await response.json();
        if (!controller.signal.aborted) setStaff(members);
      })
      .catch(() => { if (!controller.signal.aborted) setStaff(undefined); });
    return () => controller.abort();
  }, [branch, hidden]);

  function setDismissed(value: boolean) {
    setHidden(value);
    try { localStorage.setItem(storageKey, value ? "1" : "0"); } catch {}
  }

  if (hidden) return <button type="button" className="text-link branch-readiness-show" onClick={() => setDismissed(false)}>
    {t("Show branch setup", "اعرض إعداد الفرع")}
  </button>;

  const {business} = state;
  const items = [
    {
      applicable: true,
      complete: Boolean(business.placePolicy),
      href: withBranch("/?view=settings-policy&returnBranch=" + encodeURIComponent(branch), primary ?? branch),
      label: t("Publish center policy", "انشر سياسة المركز"),
    },
    {
      applicable: true,
      complete: staff?.some(member => member.role !== "owner" && !member.revoked_at && (member.branchIds ?? [primary]).includes(branch)),
      href: withBranch("/?view=settings-team", branch),
      label: staff ? t("Set up team access", "اضبط صلاحيات الفريق") : t("Review team access", "راجع صلاحيات الفريق"),
    },
    {
      applicable: planAllows(plan, "services"),
      complete: business.servicesEnabled && publicCatalog(business.services).items.length > 0,
      href: withBranch("/?view=settings-services", branch),
      label: t("Set up service menu", "اضبط قائمة الخدمات"),
    },
    {
      applicable: planAllows(plan, "assignment") && business.assignmentEnabled !== false,
      complete: activeEmployees(state).length > 0 && activeShifts(state).length > 0,
      href: withBranch("/?view=settings-shifts", branch),
      label: t("Set up employees and shifts", "اضبط الموظفين والورديات"),
    },
  ].filter(item => item.applicable);
  const remaining = items.filter(item => !item.complete);
  const complete = items.length - remaining.length;
  const progress = staff
    ? t(`${complete} of ${items.length} complete`, `${complete} من ${items.length} خلصوا`)
    : t(`${complete} of ${items.length} confirmed`, `اتأكدنا من ${complete} من ${items.length}`);

  return <section className="branch-readiness" aria-labelledby={headingId}>
    <div className="branch-readiness-header">
      <div className="branch-readiness-progress">
        <h2 id={headingId}>{t("Optional branch setup", "إعدادات إضافية للفرع")}</h2>
        <span id={headingId + "-status"}>{progress}</span>
        <progress aria-labelledby={headingId} aria-describedby={headingId + "-status"} value={complete} max={items.length}/>
      </div>
      <button type="button" className="text-link" onClick={() => setDismissed(true)}>{t("Hide", "اخفي")}</button>
    </div>
    {remaining.length > 0 && <ul className="branch-readiness-links">
      {remaining.map(item => <li key={item.href}><a className="text-link" href={item.href}>{item.label}</a></li>)}
    </ul>}
  </section>;
}
