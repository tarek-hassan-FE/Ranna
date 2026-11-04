"use client";
import { useEffect } from 'react';
import type { Workspace } from '../../lib/model';
import { saveGuestVisit } from '../../lib/guest-visits';
export function GuestVisitMemory({state,kind,id}:{state:Workspace;kind:'ticket'|'guest';id:string}) {
  useEffect(()=>{
    const access=new URLSearchParams(location.search).get('access')||'';
    saveGuestVisit(state,kind,id,access);
  },[state,kind,id]);
  return null;
}
