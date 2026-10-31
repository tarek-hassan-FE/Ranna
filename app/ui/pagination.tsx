"use client";
import {useState} from "react";
export function usePage<T>(items:T[],key:unknown="",size=8){const [state,set]=useState({key,page:1});const total=Math.max(1,Math.ceil(items.length/size));const page=Math.min(state.key===key?state.page:1,total);return {items:items.slice((page-1)*size,page*size),page,total,setPage:(page:number)=>set({key,page})};}
export default function Pagination({page,total,onChange,t}:{page:number;total:number;onChange:(n:number)=>void;t:(en:string,ar:string)=>string}) {
 if(total<=1)return null;return <nav className="pagination" aria-label={t("Pagination","التنقل بين الصفحات")}><button className="btn secondary" disabled={page<=1} onClick={()=>onChange(page-1)}>{t("Previous","اللي فات")}</button><span aria-live="polite">{t(`Page ${page} of ${total}`,`صفحة ${page.toLocaleString("ar-EG-u-nu-latn")} من ${total.toLocaleString("ar-EG-u-nu-latn")}`)}</span><button className="btn secondary" disabled={page>=total} onClick={()=>onChange(page+1)}>{t("Next","اللي جاي")}</button></nav>;
}
