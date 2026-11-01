"use client";
import {useEffect,useState} from "react";
import {Settings2,ChevronDown} from "lucide-react";
import {permittedSettings,type SettingsView} from "../../lib/settings-pages";
export default function SettingsNavigation({role,view,go,t}:{role?:string;view:string;go:(v:SettingsView)=>void;t:(en:string,ar:string)=>string}){
 const active=view.startsWith("settings")||view==="loyalty",[open,setOpen]=useState(active);const pages=permittedSettings(role);
 useEffect(()=>{if(active)setOpen(true);},[view,active]);
 if(!pages.length)return null;
 return <div className="settings-navigation"><button type="button" className="settings-nav-toggle" aria-expanded={open} aria-controls="settings-subnav" onClick={()=>setOpen(!open)}><Settings2 size={19}/><span>{t("Settings","الإعدادات")}</span><ChevronDown size={17} className={open?"rotated":""}/></button><nav id="settings-subnav" hidden={!open} aria-label={t("Settings pages","صفحات الإعدادات")}>{pages.map(p=><button key={p.view} aria-current={view===p.view||view==="loyalty"&&p.view==="settings-loyalty"?"page":undefined} className={view===p.view?"active":""} onClick={()=>go(p.view)}>{t(p.en,p.ar)}</button>)}</nav></div>;
}
// One Team area: people and logins, workers and shifts, roles — linked as tabs.
export function TeamTabs({role,view,go,t}:{role?:string;view:string;go:(v:SettingsView)=>void;t:(en:string,ar:string)=>string}){
 const tabs=([["settings-team",t("People & logins","الناس والحسابات")],["settings-shifts",t("Workers & shifts","الموظفين والورديات")],["settings-roles",t("Roles","الأدوار")]] as const)
  .filter(([v])=>permittedSettings(role).some(p=>p.view===v));
 if(tabs.length<2)return null;
 return <nav className="team-tabs" aria-label={t("Team settings","إعدادات الفريق")}>{tabs.map(([v,label])=><button key={v} type="button" aria-current={view===v?"page":undefined} onClick={()=>go(v)}>{label}</button>)}</nav>;
}
