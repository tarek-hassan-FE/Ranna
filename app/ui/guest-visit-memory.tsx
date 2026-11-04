"use client";
import { useEffect } from 'react';
import type { Workspace } from '../../lib/model';
import { HOME_DELAY, guestVisits, visitKey, homeDue, saveGuestVisit, visitHome } from '../../lib/guest-visits';
export function GuestVisitMemory({state,kind,id}:{state:Workspace;kind:'ticket'|'guest';id:string}) {
  useEffect(()=>{
    const access=new URLSearchParams(location.search).get('access')||'';
    const visit=saveGuestVisit(state,kind,id,access);
    if(!visit)return;
    const check=()=>{if(homeDue(visit)&&guestVisits().some(v=>visitKey(v)===visitKey(visit)))location.replace(visitHome(visit));};
    check();
    const delay=visit.completedAt===undefined?undefined:Math.max(0,visit.completedAt+HOME_DELAY-Date.now());
    const timer=delay===undefined?undefined:setTimeout(check,Math.min(delay,2147483647));
    const resume=()=>{if(document.visibilityState==='visible')check();};
    document.addEventListener('visibilitychange',resume);window.addEventListener('pageshow',check);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('pageshow',check);};
  },[state,kind,id]);
  return null;
}
