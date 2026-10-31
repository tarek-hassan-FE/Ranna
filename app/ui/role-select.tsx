"use client";
import {useEffect,useId,useRef} from "react";
import {ChevronDown} from "lucide-react";
export default function RoleSelect({value,onChange,t,label,options}:{options:string[];value:string[];onChange:(v:string[])=>void;t:(en:string,ar:string)=>string;label:(r:string)=>string}){
 const ref=useRef<HTMLDetailsElement>(null),id=useId();
 useEffect(()=>{
  const details=ref.current;if(!details)return;
  let pointerActivation=false;
  const closeOutside=(event:Event)=>{
   if(event.target instanceof Node&&!details.contains(event.target))details.open=false;
  };
  const pointerDown=()=>{pointerActivation=true;};
  const keyDown=()=>{pointerActivation=false;};
  const focusIn=(event:Event)=>{if(!pointerActivation)closeOutside(event);};
  const click=(event:Event)=>{pointerActivation=false;closeOutside(event);};
  // Let label activation finish before collapsing native details. Likewise, a
  // mobile in-flow menu must not move the Save button between down and click.
  document.addEventListener('pointerdown',pointerDown);
  document.addEventListener('keydown',keyDown);
  document.addEventListener('focusin',focusIn);
  document.addEventListener('click',click);
  return()=>{
   document.removeEventListener('pointerdown',pointerDown);
   document.removeEventListener('keydown',keyDown);
   document.removeEventListener('focusin',focusIn);
   document.removeEventListener('click',click);
  };
 },[]);
 return <div className="role-select-field"><span id={id}>{t("Roles · select more than one","الصلاحيات · اختار أكتر من واحدة")}</span><details ref={ref} className="role-select" onKeyDown={e=>{if(e.key==="Tab"&&!e.shiftKey&&ref.current?.open&&e.target===Array.from(ref.current.querySelectorAll("input")).at(-1)){
 const controls=Array.from(document.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]')).filter(el=>el.tabIndex>=0&&el.getClientRects().length>0&&!el.matches(":disabled"));
 const next=controls.slice(controls.indexOf(e.target as HTMLElement)+1).find(el=>!ref.current?.contains(el));
 if(next){e.preventDefault();ref.current.open=false;next.focus();}
 }if(e.key==="Escape"){e.preventDefault();if(ref.current){ref.current.open=false;ref.current.querySelector('summary')?.focus();}}}}><summary aria-labelledby={id}><span>{value.length?value.map(label).join(t(", ","، ")):t("Choose roles","اختار الصلاحيات")}</span><ChevronDown size={18} aria-hidden="true"/></summary><div className="role-select-menu"><fieldset><legend className="sr-only">{t("Team permissions","صلاحيات الفريق")}</legend>{options.map(role=><label key={role}><input type="checkbox" name="roles" value={role} checked={value.includes(role)} onChange={e=>onChange(e.target.checked?[...value,role]:value.filter(v=>v!==role))}/>{label(role)}</label>)}</fieldset></div></details></div>;
}
