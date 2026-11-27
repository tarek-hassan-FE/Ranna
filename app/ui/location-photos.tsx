"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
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

export function LocationPhotos({branchId, branchName, t}: {branchId:string;branchName:string;t:T}) {
  const [photos,setPhotos]=useState<CenterPhotos>();
  const [error,setError]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const load=useCallback(async (signal?:AbortSignal)=>{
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

  return <section className="panel form-panel location-photos">
    <h2>{t("Center and branch photos","صور المركز والفرع")}</h2>
    <p>{t("Guests see the branch photo when one is set. The center photo appears at branches without their own photo.","ضيف صورة للفرع عشان تظهر للعملاء. صورة المركز بتظهر في الفروع اللي ملهاش صورة خاصة.")}</p>
    {!photos && !error && <p role="status">{t("Loading photos…","بنحمّل الصور…")}</p>}
    {error && <p role="alert">{error} <button type="button" className="text-link" onClick={()=>void load()}>{t("Retry","حاول تاني")}</button></p>}
    {photos && <div className="location-photo-grid">
      <PhotoEditor scope="center" title={t("Center photo · All branches","صورة المركز · كل الفروع")} id={photos.center} branchId={branchId} t={t}
        refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>({...current!,center:id}))}/>
      <PhotoEditor scope="branch" title={t(`Photo override · ${branchName}`,`صورة خاصة بفرع ${branchName}`)} id={photos.branch} inherited={photos.center} branchId={branchId} t={t}
        refreshing={refreshing} refresh={load} saved={id=>setPhotos(current=>({...current!,branch:id}))}/>
    </div>}
  </section>;
}

function PhotoEditor({scope,title,id,inherited,branchId,t,refreshing,refresh,saved}: {
  scope:PhotoScope; title:string; id:string|null; inherited?:string|null; branchId:string; t:T;
  refreshing:boolean; refresh:()=>Promise<void>; saved:(id:string|null)=>void;
}) {
  const field=useRef<HTMLInputElement>(null);
  const statusId=useId();
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const inFlight=useRef(false);
  const active=id?"/api/location-photos?"+new URLSearchParams({scope,id,branch:branchId}):undefined;
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);

  async function save(remove:boolean) {
    if (inFlight.current || refreshing || (remove ? !id : !file)) return;
    inFlight.current=true;
    setBusy(true);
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
    } finally {inFlight.current=false;setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(false);
  }

  const fallback = !id && inherited ? "/api/location-photos?" + new URLSearchParams({ scope:"center", id:inherited, branch:branchId }) : undefined;
  const source = preview || active || fallback;
  return <form className="location-photo-editor" onSubmit={submit}>
    <h3>{title}</h3>
    {!preview && fallback && <p className="workspace-scope">{t("Using the center photo", "الفرع بيستخدم صورة المركز")}</p>}
    {source&&<div className="location-photo-preview"><Image src={source} alt="" fill unoptimized sizes="320px" /></div>}
    <label>{t("Choose photo","اختار صورة")} <span>{t("JPEG, PNG, or WebP","JPEG أو PNG أو WebP")}</span>
      <input ref={field} type="file" accept={photoTypes.join(",")} disabled={busy} aria-describedby={statusId}
        onChange={event=>{const next=event.target.files?.[0];setFile(undefined);setError("");setStatus("");
          if(!next) return;
          if(next.size>24*1024*1024||!photoTypes.some(type=>type===next.type)){
            event.target.value="";
            setError(t("Use a JPEG, PNG, or WebP up to 24 MB.","اختار صورة JPEG أو PNG أو WebP لحد ٢٤ ميجابايت."));
            return;
          }
          setFile(next);
        }}/>
    </label>
    <div className="location-photo-actions">
      <button className="btn primary" disabled={!file||busy||refreshing}>{busy?t("Saving…","بنحفظ…"):id?t("Replace photo","غيّر الصورة"):t("Upload photo","ارفع الصورة")}</button>
      {id&&<button type="button" className="btn secondary" disabled={busy||refreshing} onClick={()=>void save(true)}>{t("Remove photo","احذف الصورة")}</button>}
    </div>
    <div id={statusId}>{error?<p role="alert">{error}</p>:status?<p role="status">{status}</p>:null}</div>
  </form>;
}
