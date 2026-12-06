"use client";

import { withBranch } from "./branch-navigation";
import { Building2, ChevronRight, ClipboardList, CreditCard, Gift, Gauge, Megaphone, MonitorSmartphone, ScrollText, Settings2, ShieldCheck, Timer, UserPlus, Users, Clock, type LucideIcon } from "lucide-react";
import { permittedSettings, type SettingsView } from "../../lib/settings-pages";

type Translate = (en: string, ar: string) => string;
type Navigation = { role?: string; go: (view: SettingsView) => void; t: Translate; vehicle?: boolean };

const pageIcons: Record<string, LucideIcon> = {
  settings: Building2, "settings-waiting": ClipboardList, "settings-stations": MonitorSmartphone, "settings-timing": Timer,
  "settings-policy": ScrollText, "settings-loyalty": Gift, "settings-promotions": Megaphone, "settings-payments": CreditCard,
  "settings-team": Users, "settings-shifts": Clock, "settings-roles": ShieldCheck, "settings-plan": Gauge,
};

const groups = [
  { en: "Center and branches", ar: "المركز والفروع", views: ["settings"] },
  { en: "Check-in and service", ar: "الاستقبال والخدمة", views: ["settings-waiting", "settings-stations", "settings-timing", "settings-policy"] },
  { en: "Services and guest experience", ar: "الخدمات وتجربة العميل", views: ["settings-loyalty", "settings-promotions", "settings-payments"] },
  { en: "Team and account", ar: "الفريق والحساب", views: ["settings-team", "settings-shifts", "settings-roles", "settings-plan"] },
] as const;

export default function SettingsNavigation({ role, view, go, t }: Navigation & { view: string }) {
  if (!permittedSettings(role).length) return null;
  const current = view.startsWith("settings") || view === "loyalty";
  return <nav className="sidebar-nav" aria-label={t("Business settings", "إعدادات النشاط")}>
    <button type="button" className={current ? "active" : undefined} aria-current={current ? "true" : undefined}
      onClick={() => go("settings-home")}><Settings2 size={19}/><span>{t("Settings", "الإعدادات")}</span></button>
  </nav>;
}

export function SettingsIndex({ role, t, vehicle }: Omit<Navigation, "go">) {
  const pages = permittedSettings(role).filter(page => page.view !== "settings-home"
    && (vehicle || (page.view !== "settings-policy" && page.view !== "settings-stations")));
  return <div className="settings-index">
    <h1>{t("Settings", "الإعدادات")}</h1>
    <div className="settings-index-grid">
      {groups.map(group => {
        const links = pages.filter(page => group.views.some(view => view === page.view));
        if (!links.length) return null;
        return <section key={group.en} className="settings-index-group">
          <h2>{t(group.en, group.ar)}</h2>
          {links.some(page => page.view === "settings-team") &&
            <a className="settings-index-link" href={withBranch(`/?view=settings-team&id=${teamSetupKey}`)}>
              <span className="settings-row-label"><span className="row-icon" aria-hidden="true"><UserPlus size={22}/></span>{t("Set up your team", "جهّز فريقك")}</span><ChevronRight size={17} aria-hidden/>
            </a>}
          {links.map(page => <a key={page.view} className="settings-index-link" href={withBranch(`/?view=${page.view}`)}>
            <span className="settings-row-label"><span className="row-icon" aria-hidden="true">{(() => { const Icon = pageIcons[page.view] ?? Settings2; return <Icon size={22}/>; })()}</span>{t(page.en, page.ar)}</span><ChevronRight size={18} aria-hidden/>
          </a>)}
        </section>;
      })}
    </div>
  </div>;
}

export const teamSetupKey = "team-setup";
const teamSteps = [
  { view: "settings-team", en: "People & logins", ar: "الناس والحسابات" },
  { view: "settings-shifts", en: "Workers & shifts", ar: "الموظفين والورديات" },
  { view: "settings-roles", en: "Roles", ar: "الأدوار" },
] as const;

export function TeamSetupGuide({ view, t }: { view: string; t: Translate }) {
  const active = teamSteps.findIndex(step => step.view === view);
  return <ol className="team-setup-guide" aria-label={t("Team setup progress", "تقدّم إعداد الفريق")}>
    {teamSteps.map((step, index) => <li key={step.view} aria-current={index === active ? "step" : undefined}>
      <span className="team-setup-number">{index + 1}</span>
      <span>{t(step.en, step.ar)}</span>
    </li>)}
  </ol>;
}

export function TeamSetupContinue({ view, t, go, busy }: {
  view: string; t: Translate; go: (view: SettingsView, id?: string) => void; busy: boolean;
}) {
  const next = teamSteps[teamSteps.findIndex(step => step.view === view) + 1];
  return <div className="team-setup-actions">
    <button type="button" className="btn primary" disabled={busy}
      onClick={() => next ? go(next.view, teamSetupKey) : go("settings-home")}>
      {next ? t("Continue", "كمّل") : t("Finish team setup", "خلّص إعداد الفريق")}
    </button>
  </div>;
}
