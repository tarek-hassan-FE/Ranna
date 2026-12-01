"use client";

import Image from "next/image";
import { ImagePlus, Images } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { photoTypes, photoUploadLimit, type CenterPhotos, type PhotoScope } from "../../lib/center-photos";
import { branchFetch } from "./branch-navigation";
import "./location-photos.css";

type T = (en:string,ar:string)=>string;

async function uploadFile(file:File, t:T) {
  if (!photoTypes.some(type=>type===file.type)) throw new Error(t("Choose a JPEG, PNG, or WebP photo.","اختار صورة JPEG أو PNG أو WebP."));
  if (file.size<=photoUploadLimit) return file;
  const source=URL.createObjectURL(file);
  try {
    const image=new window.Image();
    image.src=source;
    await image.decode();
    const ratio=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const context=canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.fillStyle="#fff";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const prepared=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.88));
    if (prepared && prepared.size<=photoUploadLimit) return prepared;
  } catch {
    throw new Error(t("Could not prepare this photo. Try another image.","تعذّر تجهيز الصورة. جرّب صورة تانية."));
  } finally { URL.revokeObjectURL(source); }
  throw new Error(t("Choose a smaller photo.","اختار صورة حجمها أصغر."));
}

function useLocationPhotos(branchId: string | undefined) {
  const [photos,setPhotos]=useState<CenterPhotos>();
  const [error,setError]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const load=useCallback(async (signal?:AbortSignal)=>{
    if (!branchId) return;
    setError("");
    setRefreshing(true);
    try {
      const response=await branchFetch("/api/location-photos",{cache:"no-store",signal},branchId);
      const result=await response.json();
      if(!response.ok) throw new Error(result.error);
      if(!signal?.aborted) setPhotos(result.photos);
    } catch (failure) {
      if(!signal?.aborted) setError(failure instanceof Error ? failure.message : "");
    } finally { if(!signal?.aborted) setRefreshing(false); }
  },[branchId]);
  useEffect(()=>{const request=new AbortController();void load(request.signal);return()=>request.abort();},[load]);

  return { photos, setPhotos, error, refreshing, load };
}

export function OnboardingPhoto({scope, branchId, t, onSaving}: {
  scope:PhotoScope; branchId?:string; t:T; onSaving:(saving:boolean)=>void;
}) {
  const {photos,setPhotos,error,refreshing,load}=useLocationPhotos(branchId);
  const title=scope==="center"
    ? t("Place photo (optional)", "صورة المكان (اختياري)")
    : t("Branch photo (optional)", "صورة الفرع (اختياري)");
  const description=scope==="center"
    ? t("Shared across all branches.", "مشتركة بين كل الفروع.")
    : t("Shown to customers for this branch.", "بتظهر لعملاء الفرع ده.");
  if (branchId && !photos) return <div className="onboarding-photo-loading">
    <strong>{title}</strong>
    {error ? <p role="alert">{error} <button type="button" className="text-link" onClick={()=>void load()}>{t("Retry","حاول تاني")}</button></p>
      : <p role="status">{t("Loading photo…","بنحمّل الصورة…")}</p>}
  </div>;
  return <PhotoEditor scope={scope} title={title} description={description} id={photos?.[scope]??null}
    inherited={scope==="branch"?photos?.center:undefined} branchId={branchId} t={t}
    refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>current && {...current,[scope]:id})}
    onSaving={onSaving}/>;
}

export function LocationPhotos({branchId, branchName, t}: {branchId:string;branchName:string;t:T}) {
  const {photos,setPhotos,error,refreshing,load}=useLocationPhotos(branchId);

  return <section className="center-profile-card location-photos" aria-labelledby="profile-photos">
    <h2 id="profile-photos"><Images size={20} aria-hidden />{t("Customer-facing photos","الصور اللي بتظهر للعملاء")}</h2>
    <p>{t("The center photo and logo are shared across all branches. Add a branch photo to show it for this branch.", "صورة المركز واللوجو مشتركين بين كل الفروع. ضيف صورة للفرع لو عايزها تظهر للعملاء في الفرع ده.")}</p>
    {!photos && !error && <p role="status">{t("Loading photos…","بنحمّل الصور…")}</p>}
    {error && <p role="alert">{error} <button type="button" className="text-link" onClick={()=>void load()}>{t("Retry","حاول تاني")}</button></p>}
    {photos && <div className="location-photo-grid">
      <PhotoEditor scope="center" title={t("Center photo","صورة المركز")} description={t("Shared across all branches","مشتركة بين كل الفروع")} id={photos.center} branchId={branchId} t={t}
        refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>({...current!,center:id}))}/>
      <PhotoEditor scope="branch" title={t("Branch photo","صورة الفرع")} description={branchName} id={photos.branch} inherited={photos.center} branchId={branchId} t={t}
        refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>({...current!,branch:id}))}/>
      <PhotoEditor scope="logo" title={t("Center logo","لوجو المركز")} description={t("Shown next to your name on customers’ live tickets. A square image works best.","بيظهر جنب اسم المركز في متابعة العميل لعربيته. الأفضل صورة مربعة.")} id={photos.logo??null} branchId={branchId} t={t}
        refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>({...current!,logo:id}))}/>
    </div>}
  </section>;
}

function PhotoEditor({scope,title,description,id,inherited,branchId,t,refreshing,refresh,saved,onSaving}: {
  scope:PhotoScope; title:string; description:string; id:string|null; inherited?:string|null; branchId?:string; t:T;
  refreshing:boolean; refresh:()=>Promise<void>; saved:(id:string|null)=>void; onSaving?:(saving:boolean)=>void;
}) {
  const field=useRef<HTMLInputElement>(null);
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const inFlight=useRef(false);
  const Editor=onSaving?"div":"form";
  const active=id && branchId?"/api/location-photos?"+new URLSearchParams({scope,id,branch:branchId}):undefined;
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);

  async function save(remove:boolean) {
    if (!branchId || inFlight.current || refreshing || (remove ? !id : !file)) return;
    inFlight.current=true;
    setBusy(true);
    onSaving?.(true);
    setError("");
    setStatus("");
    try {
      const upload=remove?undefined:await uploadFile(file!,t);
      const response=await branchFetch("/api/location-photos?"+new URLSearchParams({scope,expected:id??"none"}),{
        method:remove?"DELETE":"POST",
        ...(upload?{headers:{"Content-Type":upload.type},body:upload}:{}),
      },branchId);
      const result=await response.json();
      if(!response.ok) {
        if(response.status===409) await refresh();
        throw new Error(result.error);
      }
      saved(result.id);
      if(field.current)field.current.value="";
      setFile(undefined);
      setStatus(remove?t("Photo removed.","اتحذفت الصورة."):t("Photo saved.","اتحفظت الصورة."));
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : t("Could not save photo.","تعذّر حفظ الصورة."));
    } finally {inFlight.current=false;setBusy(false);onSaving?.(false);}
  }
  function submit(event:FormEvent<HTMLElement>) {
    event.preventDefault();
    void save(false);
  }

  const fallback = !id && inherited && branchId ? "/api/location-photos?" + new URLSearchParams({ scope:"center", id:inherited, branch:branchId }) : undefined;
  const source = preview || active || fallback;
  function clearSelection() {
    if (field.current) field.current.value = "";
    setFile(undefined);
    setError("");
    setStatus("");
  }
  return <Editor className="location-photo-editor" onSubmit={onSaving?undefined:submit} aria-busy={busy}>
    <div>
      <h3>{title}</h3>
      <p className="workspace-scope" dir="auto">{description}</p>
    </div>
    {(!onSaving || source) && <div className={`location-photo-preview${scope==="logo"?" is-logo":""}`}>
      {source ? <Image src={source} alt="" fill unoptimized sizes="(min-width: 680px) 460px, 100vw" /> :
        <span><ImagePlus size={24} aria-hidden />{t("No photo added", "لسه مفيش صورة")}</span>}
    </div>}
    <div className="location-photo-meta">
      {file ? <p><bdi>{file.name}</bdi> · {onSaving && branchId ? t("Save to keep this photo", "احفظ الصورة علشان تفضل موجودة") : t("Ready to save", "جاهزة للحفظ")}</p> :
        fallback ? <p>{t("Using the center photo", "الفرع بيستخدم صورة المركز")}</p> : null}
      <p>{t("JPEG, PNG, or WebP · up to 24 MB", "JPEG أو PNG أو WebP · لحد ٢٤ ميجابايت")}</p>
    </div>
    <input ref={field} type="file" accept={photoTypes.join(",")} disabled={busy} hidden
      aria-label={scope === "logo" ? t("Choose center logo","اختار لوجو المركز") : t(`Choose ${scope} photo`, scope === "center" ? "اختار صورة المركز" : "اختار صورة الفرع")}
      onChange={event=>{
        const next=event.target.files?.[0];
        if(!next) return;
        clearSelection();
        if(next.size>24*1024*1024||!photoTypes.some(type=>type===next.type)){
          setError(t("Use a JPEG, PNG, or WebP up to 24 MB.","اختار صورة JPEG أو PNG أو WebP لحد ٢٤ ميجابايت."));
          return;
        }
        setFile(next);
      }}/>
    <div className="location-photo-actions">
      <button type="button" className="btn secondary" disabled={busy||refreshing} onClick={()=>field.current?.click()}>
        {file ? t("Choose another photo","اختار صورة تانية") : id ? t("Choose replacement","اختار صورة بديلة") : t("Choose photo","اختار صورة")}
      </button>
      {file ? <>
        {branchId && <button type={onSaving?"button":"submit"} className="btn primary" disabled={busy||refreshing}
          onClick={onSaving?()=>void save(false):undefined}>{busy?t("Saving…","بنحفظ…"):t("Save photo","احفظ الصورة")}</button>}
        <button type="button" className="btn secondary" disabled={busy} onClick={clearSelection}>{t("Discard photo","الغي اختيار الصورة")}</button>
      </> : id && <button type="button" className="btn secondary location-photo-remove" disabled={busy||refreshing} onClick={()=>void save(true)}>
        {busy?t("Removing…","بنحذف…"):t("Remove photo","احذف الصورة")}
      </button>}
    </div>
    <div className="location-photo-feedback">{error?<p role="alert" className="center-profile-error">{error}</p>:status?<p role="status">{status}</p>:null}</div>
  </Editor>;
}
