"use client";

import {useContext, useEffect, useId, useState} from "react";
import {ClipboardList} from "lucide-react";
import {planAllows} from "../../lib/entitlements";
import type {Workspace} from "../../lib/model";
import {publicCatalog} from "../../lib/service-packages";
import {activeEmployees, activeShifts, isVehicleBusiness} from "../../lib/vehicle";
import {branchFetch, withBranch} from "./branch-navigation";
import {teamSetupKey} from "./settings-navigation";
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
  // Team access is the one step that needs a request, so the card (and its "Show" link) waits for it:
  // otherwise a finished branch would flash the card before we know there is nothing left to do.
  const [staffChecked, setStaffChecked] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    branchFetch("/api/staff", {cache: "no-store", signal: controller.signal}, branch)
      .then(async response => {
        if (!response.ok) throw new Error();
        const {members}: {members: Staff[]} = await response.json();
        if (!controller.signal.aborted) { setStaff(members); setStaffChecked(true); }
      })
      .catch(() => { if (!controller.signal.aborted) { setStaff(undefined); setStaffChecked(true); } });
    return () => controller.abort();
  }, [branch]);

  function setDismissed(value: boolean) {
    setHidden(value);
    try { localStorage.setItem(storageKey, value ? "1" : "0"); } catch {}
  }

  const {business} = state;
  const vehicle = isVehicleBusiness(state);
  const hasAccess = staff?.some(member => member.role !== "owner" && !member.revoked_at && (member.branchIds ?? [primary]).includes(branch));
  const needsRoster = vehicle && planAllows(plan, "assignment") && business.assignmentEnabled !== false
    && !(activeEmployees(state).length > 0 && activeShifts(state).length > 0);
  const steps = [
    {
      label: t("Check-in", "الاستقبال"),
      action: vehicle
        ? business.placePolicy ? undefined : {
          title: t("Publish your center policy", "انشر سياسة المركز"),
          detail: t("Show guests your policy before check-in.", "اعرض سياستك للعملاء قبل ما يسجّلوا."),
          href: withBranch("/?view=settings-policy&returnBranch=" + encodeURIComponent(branch), primary ?? branch),
        }
        : state.tickets.length || state.guests.length ? undefined : {
          title: t("Create your first ticket", "اعمل أول تذكرة"),
          detail: t("Give a guest a link to follow their visit.", "ادّي العميل رابط يتابع منه زيارته."),
          href: withBranch("/?view=cashier", branch),
        },
      available: true,
    },
    {
      label: t("Services", "الخدمات"),
      action: business.servicesEnabled && publicCatalog(business.services).items.length > 0 ? undefined : {
        title: t("Set up your service menu", "جهّز قائمة الخدمات"),
        detail: t("Add the services and prices guests can choose.", "ضيف الخدمات والأسعار اللي العملاء يقدروا يختاروا منها."),
        href: withBranch("/?view=services", branch),
      },
      available: vehicle && planAllows(plan, "services"),
    },
    {
      label: t("Team", "الفريق"),
      action: !hasAccess ? {
        title: staff ? t("Set up team access", "اضبط صلاحيات الفريق") : t("Review team access", "راجع صلاحيات الفريق"),
        detail: t("Decide who can sign in and work at this branch.", "حدد مين يقدر يسجّل دخول ويشتغل في الفرع ده."),
        href: withBranch(`/?view=settings-team&id=${teamSetupKey}`, branch),
      } : needsRoster ? {
        title: t("Set up employees and shifts", "اضبط الموظفين والورديات"),
        detail: t("Add workers and schedule the shifts they work.", "ضيف الموظفين وحدد وردياتهم."),
        href: withBranch("/?view=settings-shifts", branch),
      } : undefined,
      available: true,
    },
  ];
  const current = steps.find(step => step.available && step.action);
  const action = current?.action;

  // Once every step the plan offers is done there is nothing left to set up: show neither the card nor its "Show" link.
  if (!staffChecked || !action) return null;

  if (hidden) return <button type="button" className="text-link branch-readiness-show" onClick={() => setDismissed(false)}>
    {t("Show branch setup", "اعرض إعداد الفرع")}
  </button>;

  return <section className="branch-readiness" aria-labelledby={headingId}>
    <div className="branch-readiness-header">
      <h2 id={headingId}>{t("Optional branch setup", "إعدادات إضافية للفرع")}</h2>
      <button type="button" className="text-link" onClick={() => setDismissed(true)}>{t("Hide", "اخفي")}</button>
    </div>
    <div className="branch-readiness-action">
      <ClipboardList size={24} aria-hidden="true" />
      <div>
        <h3>{action.title}</h3>
        <p>{action.detail}</p>
      </div>
      <a className="btn secondary small" href={action.href} aria-label={action.title}>{t("Open", "افتح")}</a>
    </div>
    <ol className="branch-readiness-steps" aria-label={t("Branch setup progress", "تقدّم إعداد الفرع")}>
      {steps.map((step, index) => {
        const status = !step.available ? "unavailable" : step === current ? "current" : step.action ? "pending" : "complete";
        return <li key={step.label} data-status={status} aria-current={step === current ? "step" : undefined}>
          <span>{index + 1}. {step.label}</span>
          <span className="sr-only">{status === "unavailable" ? t("Unavailable", "مش متاح")
            : status === "complete" ? t("Complete", "تم") : status === "pending" ? t("Pending", "لسه") : t("Current step", "الخطوة الحالية")}</span>
        </li>;
      })}
    </ol>
  </section>;
}
