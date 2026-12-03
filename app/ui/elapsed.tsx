"use client";
import { useEffect, useState } from "react";
import { elapsedLabel } from "../../lib/operations";

/** How long a car has been in service. Counts up on its own; never an estimate. */
export default function Elapsed({ since, t }: { since: number; t: (en: string, ar: string) => string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return <>{elapsedLabel(since, t("en", "ar") === "ar", Math.max(now, since))}</>;
}
