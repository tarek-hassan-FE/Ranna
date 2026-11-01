"use client";
import { useEffect, useRef, useState } from "react";

// Browser UX only: durable server limits remain authoritative.
export function useAuthCooldown(action: string) {
  const deadlines = useRef<Record<string, number>>({});
  const [, render] = useState(0);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem("ranna-auth-cooldowns") || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved))
        deadlines.current = Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "number" && Number.isFinite(value)));
    } catch {}
    const timer = setInterval(() => render(n => n + 1), 1000);
    render(n => n + 1);
    return () => clearInterval(timer);
  }, []);
  function remaining() {
    return Math.max(0, Math.ceil(((deadlines.current[action] || 0) - Date.now()) / 1000));
  }
  function start(seconds: number, target = action) {
    const until = Date.now() + seconds * 1000;
    const targets = target === "recover" || target === "signup" ? ["recover", "signup"] : [target];
    for (const key of targets) deadlines.current[key] = Math.max(deadlines.current[key] || 0, until);
    try { sessionStorage.setItem("ranna-auth-cooldowns", JSON.stringify(deadlines.current)); } catch {}
    render(n => n + 1);
  }
  function response(res: Response, target = action) {
    if (res.status === 429) {
      const header = res.headers.get("Retry-After");
      const seconds = header && /^\d+$/.test(header) ? Number(header) : header ? Math.ceil((Date.parse(header) - Date.now()) / 1000) : 60;
      start(Number.isFinite(seconds) && seconds > 0 ? seconds : 60, target);
    }
  }
  return { seconds: remaining(), blocked: () => remaining() > 0, start, response };
}
