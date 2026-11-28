"use client";

import { withBranch } from "./branch-navigation";
import { ChevronRight, Settings2 } from "lucide-react";
import { permittedSettings, type SettingsView } from "../../lib/settings-pages";

type Translate = (en: string, ar: string) => string;
type Navigation = { role?: string; go: (view: SettingsView) => void; t: Translate; vehicle?: boolean };

const groups = [
  { en: "Center and branches", ar: "المركز والفروع", views: ["settings"] },
  { en: "Check-in and service", ar: "الاستقبال والخدمة", views: ["settings-waiting", "settings-timing", "settings-policy"] },
  { en: "Services and guest experience", ar: "الخدمات وتجربة العميل", views: ["settings-services", "settings-loyalty", "settings-promotions", "settings-payments"] },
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
    && (vehicle || page.view !== "settings-policy"));
  return <div className="settings-index">
    <h1>{t("Settings", "الإعدادات")}</h1>
    <div className="settings-index-grid">
      {groups.map(group => {
        const links = pages.filter(page => group.views.some(view => view === page.view));
        if (!links.length) return null;
        const teamEntry = links.some(page => page.view === "settings-team") ? "settings-team" : "settings-shifts";
        return <section key={group.en} className="panel form-panel">
          <h2>{t(group.en, group.ar)}</h2>
          {links.filter(page => !["settings-team", "settings-shifts", "settings-roles"].includes(page.view) || page.view === teamEntry)
            .map(page => <a key={page.view} className="settings-index-link" href={withBranch(`/?view=${page.view}`)}>
              <span>{page.view === "settings-team" ? t("Team", "الفريق") : t(page.en, page.ar)}</span><ChevronRight size={17} aria-hidden/>
            </a>)}
        </section>;
      })}
    </div>
  </div>;
}

export function TeamTabs({ role, view, go, t }: Navigation & { view: string }) {
  const tabs = [
    ["settings-team", t("People & logins", "الناس والحسابات")],
    ["settings-shifts", t("Workers & shifts", "الموظفين والورديات")],
    ["settings-roles", t("Roles", "الأدوار")],
  ] as const;
  const allowed = tabs.filter(([page]) => permittedSettings(role).some(setting => setting.view === page));
  if (allowed.length < 2) return null;
  return <nav className="team-tabs" aria-label={t("Team settings", "إعدادات الفريق")}>
    {allowed.map(([page, label]) => <button key={page} type="button" aria-current={view === page ? "page" : undefined}
      onClick={() => go(page)}>{label}</button>)}
  </nav>;
}
