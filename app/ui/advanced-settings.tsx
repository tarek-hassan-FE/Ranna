"use client";
import {useState,type ReactNode} from "react";
import {ChevronDown} from "lucide-react";

// One collapsed "Advanced" section per settings page. It opens by itself when any setting inside
// differs from its default, so a changed value is never hidden. Presentation only: fields inside
// still belong to their form and save exactly as before.
export default function AdvancedSettings({changed,t,children}:{changed:boolean;t:(en:string,ar:string)=>string;children:ReactNode}){
 const [open]=useState(changed);
 return <details className="settings-advanced" open={open}>
  <summary><span>{t("Advanced","متقدم")}</span>{changed&&<small>{t("Changed from default","متغيّر عن الافتراضي")}</small>}<ChevronDown size={18} aria-hidden/></summary>
  <div className="settings-advanced-body">{children}</div>
 </details>;
}
