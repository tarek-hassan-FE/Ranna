"use client";
import { useDialogs } from "./confirm-dialog";
import { useEffect,useRef,useState,type FormEvent } from "react";
import type { Branch } from "../../lib/branches";
import RoleSelect from "./role-select";
import {SettingsTitle} from "./settings-help";
import Pagination,{usePage} from "./pagination";
import type {Command,Workspace} from "../../lib/model";
import {activeEmployees} from "../../lib/vehicle";
type Member={id:string;email:string;role:string;role_ids:string[];revoked_at:string|null;signedIn?:boolean;branchIds?:string[]};
type AccessChange = { action: "add"; email: string; roles: FormDataEntryValue[]; branches?: string[] } | { action: "revoke"; id: string };
type Run=(command:Command,message?:string)=>Promise<Workspace|null>;
// One place per person: login access here, optionally linked to the worker who gets cars from the rotation.
export default function StaffSettings({t,state,run,roster=false,staffLimit,branches=[],activeBranch}:{t:(en:string,ar:string)=>string;state?:Workspace;run?:Run;roster?:boolean;staffLimit?:number;branches?:Branch[];activeBranch?:string}){
 const { ask } = useDialogs();
  const [members,setMembers]=useState<Member[]>([]);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
  const [email,setEmail]=useState("");
  const [available,setAvailable]=useState<{id:string;name:string}[]>([]);
  const [roles,setRoles]=useState<string[]>([]);
  const [assigned,setAssigned]=useState<string[]>(activeBranch?[activeBranch]:[]);
  // The member whose roles are being edited. The form sits above a possibly long list,
  // so editing must bring it into view; otherwise "Edit roles" looks like it does nothing.
  const [editing,setEditing]=useState<string>();
  const formRef=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    const form=formRef.current;if(!editing||!form)return;
    // Open after the tap finishes: the picker closes itself on clicks outside it.
    // Scroll last, since moving focus would cancel a smooth scroll in WebKit.
    const frame=requestAnimationFrame(()=>{const picker=form.querySelector<HTMLDetailsElement>(".role-select");
      if(picker){picker.open=true;picker.querySelector("summary")?.focus({preventScroll:true});}
      form.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});});
    return()=>cancelAnimationFrame(frame);
  },[editing]);
  function stopEditing(){setEditing(undefined);setEmail("");setRoles([]);setAssigned(activeBranch?[activeBranch]:[]);}
  const paged=usePage(members);
  const workers=state&&roster?activeEmployees(state):[];
  const seats=members.filter(m=>m.role!=="owner"&&!m.revoked_at).length;
  async function load(){const [team,roleResponse]=await Promise.all([fetch("/api/staff",{cache:"no-store"}),fetch("/api/roles",{cache:"no-store"})]);const [data,roleData]=await Promise.all([team.json(),roleResponse.json()]);if(!team.ok)throw new Error(data.error);if(!roleResponse.ok)throw new Error(roleData.error);setMembers(data.members);setAvailable(roleData.roles);}
  useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:"Unable to load team."));},[]);
  async function change(input: AccessChange, receipt: string):Promise<string|true|false>{setBusy(true);setError("");setMessage("");try{const res=await fetch("/api/staff",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});const data=await res.json();if(!res.ok)throw new Error(data.error);setMessage(receipt);await load().catch(()=>setError(t("Access saved. Refresh to update the team list.","الصلاحية اتحفظت. حدّث الصفحة عشان تشوف الفريق.")));return data.memberId||true;}catch(e){setError(e instanceof Error?e.message:"Unable to save.");return false;}finally{setBusy(false);}}
  async function add(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const fields=new FormData(form);if(!fields.getAll("roles").length){setError(t("Choose at least one role.","اختار دور واحد على الأقل."));return;}
    if(branches.length>1&&!assigned.length){setError(t("Choose at least one branch.","اختار فرع واحد على الأقل."));return;}
    const address = String(fields.get("email")).trim().toLowerCase();
    const worker=String(fields.get("worker")||"").trim();
    const canLinkHere = branches.length < 2 || assigned.includes(activeBranch ?? "");
    if (worker && !canLinkHere) {
      setError(t("Select this branch to create and link a worker here.", "اختار الفرع ده لو هتضيف وتربط موظف فيه."));
      return;
    }
    const exists = members.some(member => member.email === address);
    const saved = await change({ action:"add", email:address, roles:fields.getAll("roles"), ...(branches.length > 1 ? { branches:assigned } : {}) },
      exists ? t("Team access updated.", "صلاحيات الفريق اتحدّثت.")
        : t("Access saved. Share the sign-in page with your team member.", "الصلاحية اتحفظت. شارك صفحة الدخول مع الموظف."));
    if (!saved) return;
    // Optional: create the rotation worker and link it in the same flow.
    if (worker && run && typeof saved === "string") {
      setBusy(true);
      const existingIds = new Set(state?.employees?.map(employee => employee.id));
      const next = await run({ action: "employee.create", name: worker, shiftIds: [] });
      const created = next?.employees?.filter(employee => employee.name === worker && !existingIds.has(employee.id));
      const linked = created?.length === 1
        ? await run({ action: "employee.link", id: created[0].id, memberId: saved })
        : null;
      if (linked) setMessage(t("Login saved and worker linked.", "الحساب اتحفظ والموظف اتربط."));
      else setError(t("Login saved. Choose the existing worker in Linked worker, or add one under Workers & shifts.", "الحساب اتحفظ. اختار الموظف الموجود من الموظف المربوط، أو ضيفه من الموظفين والورديات."));
      setBusy(false);
    }
    form.reset();setEditing(undefined);setRoles([]);setEmail("");setAssigned(activeBranch?[activeBranch]:[]);}
  const roleLabel=(r:string)=>available.find(role=>role.id===r)?.name||({owner:t("Owner","صاحب النشاط"),cashier:t("Check-in","الاستقبال"),counter:t("Service team","فريق الخدمة"),operator:t("Pickup + service team","الاستقبال وفريق الخدمة"),admin:t("Admin","مدير"),handover:t("Vehicle handover","تسليم العربيات")}[r]||r);
  const status=(m:Member)=>m.revoked_at?t("Revoked","ملغي"):m.role==="owner"||m.signedIn?t("Active","نشط"):t("Not signed in yet","لسه ما سجّلش دخول");
  const linked=(m:Member)=>state?.employees?.find(e=>e.memberId===m.id&&!e.archivedAt);
  return <section className="panel form-panel staff-access-panel"><SettingsTitle title={t("Staff logins","حسابات الفريق")} topic="team" t={t}/><p>{t("Add an email and choose one or more roles. They create and confirm their own account at /auth. Revoking access takes effect on their next request.","ضيف البريد وحدد دور أو أكتر. الموظف يعمل حسابه ويأكد بريده من صفحة الدخول. إلغاء الصلاحية بيبدأ من أول طلب بعده.")}</p><p>{t("Create or edit roles in Settings → Roles & permissions. To change a member’s roles, save their email again. Only the owner manages roles and team access.","أنشئ أو عدّل الأدوار من الإعدادات ← الأدوار والصلاحيات. لتغيير أدوار موظف احفظ بريده مرة تانية. إدارة الأدوار والفريق لصاحب النشاط بس.")}</p>
    {staffLimit!==undefined&&<p className={`staff-seats${seats>=staffLimit?" full":""}`}>{t(`Team logins: ${seats} of ${staffLimit} used`,`حسابات الفريق: ${seats} من ${staffLimit}`)}{seats>=staffLimit?t(" · upgrade your package to add more."," · رقّي الباقة علشان تضيف أكتر."):""}</p>}
    <form ref={formRef} onSubmit={add} className={editing?"staff-editing-form":undefined}>{editing&&<div className="staff-editing" role="status"><span>{t("Editing roles for ","بتعدّل أدوار ")}<b dir="ltr">{email}</b></span><button type="button" className="btn secondary" disabled={busy} onClick={stopEditing}>{t("Cancel","إلغاء")}</button></div>}{roster&&state&&<p className="workspace-scope">{t("Worker linking at","ربط الموظفين في")} {state.business.branch}</p>}{roster&&run&&!members.some(m=>m.email===email.trim().toLowerCase())&&<label>{t("Also add to the car rotation as (optional)","ضيفه كمان لدور العربيات باسم (اختياري)")}<input name="worker" maxLength={50} placeholder={t("Worker name","اسم الموظف")}/></label>}<div className="form-row"><label>{t("Team email","إيميل الموظف")}<input type="email" name="email" value={email} onChange={e=>setEmail(e.target.value)} readOnly={Boolean(editing)} dir="ltr" required maxLength={254}/></label><RoleSelect options={available.map(r=>r.id)} value={roles} onChange={setRoles} t={t} label={roleLabel}/></div>
    {branches.length>1&&<fieldset><legend>{t("Branch access","صلاحيات الفروع")}</legend>
      {branches.map(branch=><label className="check-label" key={branch.id}><input type="checkbox" checked={assigned.includes(branch.id)}
        onChange={event=>setAssigned(current=>event.target.checked?[...current,branch.id]:current.filter(id=>id!==branch.id))}/>{branch.name}</label>)}
    </fieldset>}
    <button className="btn primary" disabled={busy}>{editing?t("Save roles","احفظ الأدوار"):t("Save access","احفظ الصلاحية")}</button></form>{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    <ul className="staff-list">{paged.items.map(m=>{const worker=linked(m);return <li key={m.id}><div><b dir="ltr">{m.email}</b><small>{m.role_ids?.length?m.role_ids.map(roleLabel).join(t(", ","، ")):roleLabel(m.role)} · {status(m)}{worker?t(` · Worker: ${worker.name}`,` · الموظف: ${worker.name}`):""}</small>
      {branches.length>1&&m.role!=="owner"&&<small>{branches.filter(b=>m.branchIds?.includes(b.id)).map(b=>b.name).join(t(", ","، "))}</small>}
      {roster&&run&&!m.revoked_at&&workers.length>0&&(m.role==="owner"||branches.length<2||m.branchIds?.includes(activeBranch??""))&&<label className="staff-link">{t("Linked worker","الموظف المربوط")}<select value={worker?.id??""} disabled={busy} onChange={e=>{const id=e.target.value;if(id)void run({action:"employee.link",id,memberId:m.id},t("Login linked","اتربط الحساب"));else if(worker)void run({action:"employee.link",id:worker.id,memberId:null},t("Login unlinked","اتفك الحساب"));}}><option value="">{t("Not a rotation worker","مش في دور العربيات")}</option>{workers.filter(w=>!w.memberId||w.memberId===m.id).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}</div>
      {m.role!=="owner"&&!m.revoked_at&&<button type="button" className="btn secondary" disabled={busy} aria-label={t(`Edit roles for ${m.email}`,`تعديل أدوار ${m.email}`)} onClick={()=>{setEmail(m.email);setRoles(m.role_ids||[]);setAssigned(m.branchIds??[]);setEditing(m.id);}}>{t("Edit roles","تعديل الأدوار")}</button>}
      {m.role!=="owner"&&!m.revoked_at&&<button className="btn secondary" disabled={busy} onClick={async()=>{if(await ask({ t, title: t(`Revoke access for ${m.email} at all assigned branches?`,`تلغي صلاحية ${m.email} في كل فروعه؟`), action: t("Revoke access","إلغاء الصلاحية"), danger: true }))void change({action:"revoke",id:m.id},t("Access revoked.","الصلاحية اتلغت."));}}>{t("Revoke","إلغاء الصلاحية")}</button>}
      {m.role!=="owner"&&m.revoked_at&&<button type="button" className="btn secondary" disabled={busy||!m.role_ids?.length} onClick={()=>void change({action:"add",email:m.email,roles:m.role_ids},t("Access restored at the assigned branches.","الصلاحية رجعت في الفروع المحددة."))}>{t("Restore access","رجّع الصلاحية")}</button>}
    </li>;})}</ul><Pagination page={paged.page} total={paged.total} onChange={paged.setPage} t={t}/></section>;
}
