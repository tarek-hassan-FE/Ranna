"use client";
import {useId,useState} from "react";
import {Info} from "lucide-react";

type T=(en:string,ar:string)=>string;
// A small ⓘ button that reveals the full explanation under a short line, so cards stay brief without losing detail.
export default function MoreInfo({detail,t}:{detail:string;t:T}){
 const [open,setOpen]=useState(false),id=useId();
 return <>
  <button type="button" className="more-info" aria-expanded={open} aria-controls={id} aria-label={t("Explain","اشرح")} onClick={event=>{event.preventDefault();setOpen(!open);}}><Info size={16} aria-hidden/></button>
  <span id={id} className="more-info-detail" hidden={!open}>{detail}</span>
 </>;
}
