"use client";
import {useId,useRef} from "react";
import {ChevronDown} from "lucide-react";
export default function RoleSelect({value,onChange,t,label,options}:{options:string[];value:string[];onChange:(v:string[])=>void;t:(en:string,ar:string)=>string;label:(r:string)=>string}){
 const ref=useRef<HTMLDetailsElement>(null),id=useId();
 return <div className="role-select-field"><span id={id}>{t("Roles · select more than one","الصلاحيات · اختار أكتر من واحدة")}</span><details ref={ref} className="role-select" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false;}} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();if(ref.current){ref.current.open=false;ref.current.querySelector('summary')?.focus();}}}}><summary aria-labelledby={id}><span>{value.length?value.map(label).join(t(", ","، ")):t("Choose roles","اختار الصلاحيات")}</span><ChevronDown size={18} aria-hidden="true"/></summary><div className="role-select-menu"><fieldset><legend className="sr-only">{t("Team permissions","صلاحيات الفريق")}</legend>{options.map(role=><label key={role}><input type="checkbox" name="roles" value={role} checked={value.includes(role)} onChange={e=>onChange(e.target.checked?[...value,role]:value.filter(v=>v!==role))}/>{label(role)}</label>)}</fieldset></div></details></div>;
}
