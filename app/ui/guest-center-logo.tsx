"use client";

import { useState } from "react";

/** The business logo beside its name on the live ticket. Decorative: the name next to it is the label.
 *  If the image cannot load, the header falls back to name-only rather than showing a broken box. */
export default function GuestCenterLogo({src}:{src:string}) {
  const [failed,setFailed]=useState(false);
  if(failed) return null;
  return <span className="guest-center-logo"><img src={src} alt="" width={36} height={36} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/></span>;
}
