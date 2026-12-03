"use client";
import { useDialogs } from "./confirm-dialog";
import { Gift, UserRound, Ban } from "lucide-react";
import { code, type Command, type Ticket, type Workspace } from "../../lib/model";
import { currentProgram, cardExpired, programOpen } from "../../lib/vehicle";
import { cairoDate } from "../../lib/cairo-time";
import Pagination, { usePage } from "./pagination";
import "./loyalty-visit.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, success?: string) => Promise<Workspace | null>;
const when = (t: T, at: number) => new Date(at).toLocaleString(t("en-GB", "ar-EG-u-nu-latn"), { timeZone: "Africa/Cairo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Account cards only: a reward is used inside the card owner's own active visit, confirmed by staff.
export function RewardRedeem({ state: s, ticket, t, run, busy }: { state: Workspace; ticket: Ticket; t: T; run: Run; busy: boolean }) {
  const { ask } = useDialogs();
  if (!s.business.loyalty) return null;
  if (ticket.loyaltyRedeem) return <p className="loyalty-redeem done"><Gift size={16} aria-hidden />{t("Loyalty reward used on this visit", "مكافأة الولاء اتصرفت في الزيارة دي")}</p>;
  const m = s.members.find(m => m.id === ticket.memberId && m.customerId);
  if (!m || !["preparing", "ready"].includes(ticket.status)) return null;
  const p = m.program ?? currentProgram(s);
  if (m.stamps < p.target || cardExpired(m, Date.now()) || !programOpen(p, Date.now())) return null;
  return <div className="loyalty-redeem" role="group" aria-label={t("Loyalty reward", "مكافأة الولاء")}>
    <p><Gift size={16} aria-hidden /><b>{t("Reward available", "فيه مكافأة متاحة")}</b> · {m.stamps}/{p.target}</p>
    <small>{t("The customer signed in to their loyalty account on this visit. Apply the reward, then redeem.", "العميل مسجّل دخوله بحساب الولاء في الزيارة دي. طبّق المكافأة وبعدين أكّد الاستبدال.")}</small>
    <button type="button" className="btn secondary" disabled={busy} onClick={async () => { if (await ask({ t, title: t("Confirm the reward was given on this visit?", "تأكيد إن المكافأة اتقدمت في الزيارة دي؟"), action: t("Yes, redeem", "أيوه، استبدل") })) void run({ action: "visit.redeem", id: ticket.id }, t("Reward redeemed", "تم استبدال المكافأة")); }}>{t("Redeem with this visit", "استبدل مع الزيارة دي")}</button>
  </div>;
}

export function LoyaltyActivity({ state: s, t, run, busy, owner }: { state: Workspace; t: T; run: Run; busy: boolean; owner: boolean }) {
  const { askText } = useDialogs();
  const today = cairoDate(Date.now());
  const events = s.tickets.flatMap(o => [
    ...(o.loyaltyAward ? [{ id: o.id + ":earn", ticket: o, kind: "earn" as const, at: o.loyaltyAward.at }] : []),
    ...(o.loyaltyRedeem ? [{ id: o.id + ":redeem", ticket: o, kind: "redeem" as const, at: o.loyaltyRedeem.at }] : []),
  ]).sort((a, b) => b.at - a.at);
  const todays = events.filter(e => cairoDate(e.at) === today && !(e.kind === "earn" && e.ticket.loyaltyAward?.voidedAt));
  const byWorker = new Map<string, number>();
  for (const e of todays) if (e.kind === "earn") { const name = s.employees?.find(w => w.id === e.ticket.employeeId)?.name ?? t("Not assigned", "من غير موظف"); byWorker.set(name, (byWorker.get(name) ?? 0) + 1); }
  const page = usePage(events, events.length, 10);
  const member = (id?: string) => s.members.find(m => m.id === id);
  const cancel = async (o: Ticket) => {
    const reason = await askText({ t, title: t("Why cancel this loyalty visit? (3+ characters)", "سبب إلغاء زيارة الولاء دي؟ (3 حروف على الأقل)"), action: t("Cancel visit", "إلغاء الزيارة"), danger: true, minLength: 3, maxLength: 160 });
    if (reason) void run({ action: "loyalty.void", id: o.id, reason }, t("Loyalty visit cancelled", "اتلغت زيارة الولاء"));
  };
  return <section className="panel form-panel loyalty-activity" aria-labelledby="loyalty-activity-title">
    <h2 id="loyalty-activity-title">{t("Loyalty activity", "نشاط الولاء")}</h2>
    <p className="subtle-note">{t("Visits count automatically at handover for customers signed in to their loyalty account, once per customer per day. Staff can't add visits or link cards.", "الزيارات بتتحسب تلقائيًا عند التسليم للعملاء المسجلين بحساب الولاء، مرة واحدة لكل عميل في اليوم. الفريق مش بيضيف زيارات ولا بيربط كروت.")}</p>
    <dl className="loyalty-today"><div><dt>{t("Visits counted today", "زيارات اتحسبت النهارده")}</dt><dd>{todays.filter(e => e.kind === "earn").length}</dd></div><div><dt>{t("Rewards today", "مكافآت النهارده")}</dt><dd>{todays.filter(e => e.kind === "redeem").length}</dd></div></dl>
    {byWorker.size > 0 && <ul className="loyalty-workers" aria-label={t("Visits counted today by employee", "زيارات النهارده حسب الموظف")}>{[...byWorker].map(([name, n]) => <li key={name}><UserRound size={14} aria-hidden />{name} · {n}</li>)}</ul>}
    {events.length ? <ul className="loyalty-events">{page.items.map(e => { const award = e.ticket.loyaltyAward; const voided = e.kind === "earn" && award?.voidedAt; const m = member(e.kind === "earn" ? award?.memberId : e.ticket.loyaltyRedeem?.memberId); return <li key={e.id} className={voided ? "voided" : ""}>
      <span className={`loyalty-kind ${e.kind}`}>{e.kind === "earn" ? t("Visit counted", "زيارة اتحسبت") : t("Reward redeemed", "مكافأة اتصرفت")}</span>
      <span><b dir="ltr">{code(e.ticket.number)}</b> · {m?.name || t("Customer", "عميل")} · {when(t, e.at)}</span>
      {voided && <small>{t("Cancelled: ", "اتلغت: ")}{award?.voidReason}</small>}
      {owner && e.kind === "earn" && !voided && <button type="button" className="text-link small" disabled={busy} onClick={() => void cancel(e.ticket)}><Ban size={12} aria-hidden />{t("Cancel visit", "إلغاء الزيارة")}</button>}
    </li>; })}</ul> : <p>{t("No loyalty visits yet.", "لسه مفيش زيارات ولاء.")}</p>}
    <Pagination page={page.page} total={page.total} onChange={page.setPage} t={t} />
  </section>;
}

export function LoyaltyMembers({ state: s, t, run, busy }: { state: Workspace; t: T; run: Run; busy: boolean }) {
  const { ask } = useDialogs();
  const page = usePage(s.members, s.members.length, 8);
  return <section className="panel form-panel loyalty-members" aria-labelledby="loyalty-members-title">
    <h2 id="loyalty-members-title">{t("Members", "الأعضاء")} <small>({s.members.length})</small></h2>
    {s.members.length ? <ul>{page.items.map(m => { const p = m.program ?? currentProgram(s); const expired = cardExpired(m, Date.now()); return <li key={m.id}>
      <span><b>{m.name || t("Customer", "عميل")}</b> · {m.stamps}/{p.target} · {m.redeemed} {t("rewards", "مكافآت")}</span>
      <small>{m.customerId ? t("Loyalty account", "حساب ولاء") : t("Old card · earns again after the customer claims it", "كارت قديم · بيرجع يجمع بعد ما العميل يطالب بيه")}</small>
      {expired && <button type="button" className="text-link small" disabled={busy} onClick={async () => { if (await ask({ t, title: t("Archive this expired cycle and start a new one?", "احفظ الدورة المنتهية وابدأ دورة جديدة؟"), action: t("Renew card", "جدّد الكارت") })) void run({ action: "member.renew", id: m.id }); }}>{t("Renew expired card", "جدّد الكارت المنتهي")}</button>}
    </li>; })}</ul> : <p>{t("Customers join from their ticket by creating a loyalty account.", "العملاء بيشتركوا من تذكرتهم بعمل حساب ولاء.")}</p>}
    <Pagination page={page.page} total={page.total} onChange={page.setPage} t={t} />
  </section>;
}
