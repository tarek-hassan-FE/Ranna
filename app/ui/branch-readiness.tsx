"use client";

import {useContext, useEffect, useState} from "react";
import {planAllows} from "../../lib/entitlements";
import type {Workspace} from "../../lib/model";
import {publicCatalog} from "../../lib/service-packages";
import {activeEmployees, activeShifts} from "../../lib/vehicle";
import {branchFetch, withBranch} from "./branch-navigation";
import {PlanContext} from "./plan-access";

type Translate = (en:string, ar:string)=>string;
type Staff = {role:string; revoked_at:string|null; branchIds:string[]};

function dismissed(key:string) {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

export default function BranchReadiness({state, branch, primary, joinAccess, t}:{
  state:Workspace; branch:string; primary?:string; joinAccess?:string; t:Translate;
}) {
  const plan = useContext(PlanContext);
  const key = "ranna-branch-readiness:" + branch;
  const [hidden, setHidden] = useState(() => dismissed(key));
  const [staff, setStaff] = useState<Staff[]>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();
    branchFetch("/api/staff",{ cache:"no-store", signal:controller.signal },branch)
      .then(async response => { if(!response.ok) throw new Error(); setStaff((await response.json()).members); })
      .catch(() => { if(!controller.signal.aborted) setStaff(undefined); })
      .finally(() => { if(!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [branch, hidden]);

  function setDismissed(value:boolean) {
    setHidden(value);
    try { localStorage.setItem(key,value ? "1" : "0"); } catch {}
  }

  const b = state.business;
  if (hidden) return <button type="button" className="text-link" onClick={()=>setDismissed(false)}>{t("Show branch setup","اعرض إعداد الفرع")}</button>;
  const ready = b.configured && b.waitlist;
  const qrReady = Boolean(b.joinEnabled && joinAccess);
  const available = publicCatalog(b.services).items.length;
  const shared = b.services?.items.filter(item => item.active).length ?? 0;
  const staffCount = staff?.filter(member => member.role !== "owner" && !member.revoked_at && (member.branchIds ?? [primary]).includes(branch)).length;
  const policyPath = withBranch("/?view=settings-policy&returnBranch="+encodeURIComponent(branch),primary ?? branch);
  const staffStatus = staffCount !== undefined
    ? t(`${staffCount} logins assigned`,`${staffCount} حساب متعيّن`)
    : loading ? t("Checking access…","بنراجع الصلاحيات…") : t("Check assigned logins in Team","راجع الحسابات في الفريق");

  return <section className="panel form-panel branch-readiness">
    <header className="panel-heading">
      <div><h2>{t("Finish branch setup","كمّل إعداد الفرع")}</h2>
      <p className="workspace-scope">{b.branch} · {ready ? t("Reception can check in guests","الاستقبال يقدر يسجّل العملاء") : t("Check-in needs setup","التسجيل محتاج إعداد")}</p></div>
      <button type="button" className="btn secondary" onClick={()=>setDismissed(true)}>{t("Hide checklist","اخفي القائمة")}</button>
    </header>
    <ul className="staff-list">
      <li><div><b>{t("Entrance QR","كود المدخل")}</b><small>{qrReady?t("Ready to share","جاهز للمشاركة"):t("Optional · QR check-in is off","اختياري · التسجيل بالكود متوقف")}</small></div>
        <a className="text-link" href={withBranch(qrReady?"/?view=reception":"/?view=settings-waiting",branch)}>{qrReady?t("Open and print entrance QR","افتح واطبع كود المدخل"):t("Set up check-in","اضبط تسجيل العملاء")}</a>
        {qrReady && <a className="text-link" target="_blank" rel="noreferrer" href={"/join?access="+encodeURIComponent(joinAccess!)}>{t("Guest preview","معاينة العميل")}</a>}
      </li>
      <li><div><b>{t("Service menu","قائمة الخدمات")}</b><small>{!planAllows(plan,"services")?t("Optional · available on Growth and Business","اختيارية · متاحة على النمو والأعمال"):b.servicesEnabled
        ? t(`Shared menu · ${shared} active. This branch · ${available} available`,`القائمة المشتركة · ${shared} خدمة مفعّلة. الفرع ده · ${available} خدمة متاحة`)
        : t("Optional · turned off","اختيارية · متوقفة")}</small></div>
        <a className="text-link" href={withBranch("/?view=settings-services",branch)}>{t("Review menu","راجع القائمة")}</a>
      </li>
      <li><div><b>{t("Center policy","سياسة المركز")}</b><small>{b.placePolicy?t("Published for all branches","منشورة لكل الفروع"):t("Optional · unpublished","اختيارية · لسه متَنشرتش")}</small></div>
        <a className="text-link" href={policyPath}>{t("Review policy","راجع السياسة")}</a>
      </li>
      <li><div><b>{t("Team access","صلاحيات الفريق")}</b><small>{staffStatus}</small></div>
        <a className="text-link" href={withBranch("/?view=settings-team",branch)}>{t("Review access","راجع الصلاحيات")}</a>
      </li>
      <li><div><b>{t("Employees and shifts","الموظفين والورديات")}</b><small>{planAllows(plan,"assignment") && b.assignmentEnabled!==false
        ? t(`${activeEmployees(state).length} workers · ${activeShifts(state).length} shifts`,`${activeEmployees(state).length} موظف · ${activeShifts(state).length} وردية`)
        : t("Optional · manual assignment","اختياري · التعيين يدوي")}</small></div>
        <a className="text-link" href={withBranch("/?view=settings-shifts",branch)}>{t("Review shifts","راجع الورديات")}</a>
      </li>
    </ul>
    <div className="shift-shortcuts">
      <a className="btn primary" href={withBranch("/?view=shift&id=check-in",branch)}>{t("Check in a vehicle","سجّل عربية")}</a>
      <a className="text-link" href={withBranch("/?view=settings",branch)}>{t("Branch profile and handover","بيانات الفرع والتسليم")}</a>
      <a className="text-link" href={withBranch("/?view=settings-timing",branch)}>{t("Timing","المدد")}</a>
      <a className="text-link" href={withBranch("/?view=settings-payments",branch)}>{t("Payment instructions","تعليمات الدفع")}</a>
    </div>
  </section>;
}
