"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { brandedQROptions } from "../../lib/qr";
import "./branded-qr.css";

type Props = { value: string; label: string; caption: string; loading: string; error: string };

/** Branding stays outside the real QR matrix and its four-module quiet zone. */
export default function BrandedQR({ value, label, caption, loading, error }: Props) {
  const [result, setResult] = useState({ value: "", src: "", failed: false });
  useEffect(() => {
    let alive = true;
    if (value) void import("qrcode")
      .then(q => q.toDataURL(value, brandedQROptions))
      .then(src => { if (alive) setResult({ value, src, failed: false }); })
      .catch(() => { if (alive) setResult({ value, src: "", failed: true }); });
    return () => { alive = false; };
  }, [value]);
  const current = result.value === value;
  return <figure className="ranna-qr-card" aria-label={label}>
    <div className="ranna-qr-brand" dir="ltr"><BellRing size={19} aria-hidden="true"/><span>ranna <span lang="ar">/ رنّة</span></span><i aria-hidden="true"/></div>
    <div className="ranna-qr-code">
      {current && result.src ? <img src={result.src} width={720} height={720} alt={label}/> : <span role="status">{current && result.failed ? error : loading}</span>}
    </div>
    <figcaption><span dir="ltr">RANNA / {caption}</span><strong>{label}</strong></figcaption>
  </figure>;
}
