"use client";

import { useState, type FormEvent } from "react";
import { Glasses, Smartphone, Wallet } from "lucide-react";
import { defaultReminder, type BelongingsReminder } from "../../lib/belongings-reminder";
import type { Command, Workspace } from "../../lib/model";
import "./belongings-reminder.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;

const seenKey = (kind: string, id: string) => `ranna-belongings:${kind}:${id}`;
// Per-device only: if storage is unavailable the guest simply sees the reminder again.
export function reminderSeen(kind: string, id: string) {
  try { return localStorage.getItem(seenKey(kind, id)) === "1"; } catch { return false; }
}
export function markReminderSeen(kind: string, id: string) {
  try { localStorage.setItem(seenKey(kind, id), "1"); } catch {}
}

export function BelongingsCard({ reminder, t }: { reminder: Pick<BelongingsReminder, "ar" | "en">; t: T }) {
  const english = Boolean(reminder.en) && t("en", "ar") === "en";
  return <section className="belongings-card" aria-labelledby="belongings-heading">
    <span className="belongings-icons" aria-hidden="true"><Smartphone size={22}/><Wallet size={22}/><Glasses size={22}/></span>
    <h2 id="belongings-heading">{t("Take your belongings", "خد حاجاتك المهمة")}</h2>
    <p lang={english ? "en" : "ar"} dir={english ? "ltr" : "rtl"}>{english ? reminder.en : reminder.ar}</p>
  </section>;
}

export function ReminderSettings({ state: s, t, run, busy }: { state: Workspace; t: T; run: Run; busy: boolean }) {
  const saved = s.business.belongingsReminder ?? defaultReminder;
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft.enabled && !draft.ar.trim()) { setError(t("Write the reminder in Arabic.", "اكتب التذكير بالعربي.")); return; }
    setError("");
    await run({ action: "reminder.configure", reminder: { enabled: draft.enabled, ar: draft.ar.trim(), en: draft.en.trim() } },
      t("Belongings reminder saved", "اتحفظ تذكير المتعلقات"));
  }
  return <section className="panel form-panel belongings-settings">
    <h2>{t("Belongings reminder", "تذكير المتعلقات")}</h2>
    <p>{t("Guests see this when they scan their ticket QR after reception registers the car, together with your center policy.", "العميل بيشوفه لما يمسح كود التذكرة بعد ما الاستقبال يسجّل العربية، ومعاه سياسة المركز.")}</p>
    <form onSubmit={save}>
      <label className="belongings-toggle"><input type="checkbox" checked={draft.enabled} disabled={busy} onChange={e => setDraft({ ...draft, enabled: e.target.checked })}/>
        {t("Show the reminder on guest tickets", "اعرض التذكير على تذكرة العميل")}</label>
      {draft.enabled && <>
        <label>{t("Reminder in Arabic", "التذكير بالعربي")}
          <textarea required rows={3} maxLength={400} dir="rtl" disabled={busy} value={draft.ar} onChange={e => setDraft({ ...draft, ar: e.target.value })}/></label>
        <label>{t("Reminder in English (optional)", "التذكير بالإنجليزي (اختياري)")}
          <textarea rows={3} maxLength={400} dir="ltr" disabled={busy} value={draft.en} onChange={e => setDraft({ ...draft, en: e.target.value })}/></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{t("Save reminder", "احفظ التذكير")}</button>
    </form>
  </section>;
}
