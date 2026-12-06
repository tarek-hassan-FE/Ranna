"use client";
import { useState } from "react";
import { Briefcase, Check, CheckCircle2, ChevronDown, FileText, Gift, KeyRound, Loader2, LogOut, ReceiptText, ArrowLeft, ArrowRight } from "lucide-react";
import type { PlacePolicy, PolicyAcceptance } from "../../lib/place-policy";
import type { Command, Guest, Ticket, Workspace } from "../../lib/model";
import { paymentVisible } from "../../lib/payment";
import { pickupPolicyText, type PickupPolicy } from "../../lib/pickup-policy";
import { servicePrice, type ServiceSelection } from "../../lib/service-packages";
import { amountDue, type WashPassSummary } from "../../lib/wash-passes";
import TicketSummary from "./ticket-summary";
import CustomerAlerts, { type Mode } from "./customer-alerts";
import CustomerCard, { CustomerReward } from "./customer-loyalty";
import type { GuestLoyaltyCard } from "../../lib/guest-loyalty";
import GuestReviewCard from "./guest-review";
import { PaymentCard } from "./payment-instructions";
import { ServiceSummary } from "./service-packages";
import { WashPassStatus } from "./wash-passes";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;
type Extras = Workspace & {
  ahead?: number; stationMode?: boolean; serviceSince?: number; estimatedWait?: { min: number; max: number } | null;
  queue?: { position: number; ahead: number; reason: "queue" | "confirmation" | "busy" | "unavailable" };
  queueEstimate?: { min: number | null; max: number | null; averageMinutes: number };
  rewardRedeemed?: true; passLinked?: true;
  customerCard?: { stamps: number; target: number; expiresAt?: number; expired: boolean; rewardReady: boolean; countedToday: boolean; redeemed: boolean };
};

/**
 * Car wash live ticket (variant G). Each state answers one question at the top, details sit in cards
 * below, and the one primary action stays in a bar at the bottom. Every card is gated by the center's
 * own settings, so a center that has not set something up never shows an empty card.
 */
export default function GuestTracking({ state, entry, kind, id, washPass, t, online, run, busy, onLeave }: {
  state: Workspace; entry: Ticket | Guest; kind: "ticket" | "guest"; id: string; washPass?: WashPassSummary;
  t: T; online: boolean; run: Run; busy: boolean; onLeave: () => void;
}) {
  const s = state as Extras;
  const [alertMode, setAlertMode] = useState<Mode>();
  const guest = kind === "guest" ? entry as Guest : undefined;
  const status = entry.status;
  const ready = status === "ready" || status === "called" && guest?.keysHandedOver !== true;
  const complete = ["collected", "seated", "completed"].includes(status);
  const cancelled = ["cancelled", "no_show"].includes(status);
  const active = !complete && !cancelled;
  const readyAt = kind === "ticket" ? (entry as Ticket).readyAt : guest?.status === "ready" ? guest.readyAt : guest?.calledAt;
  // The projection only says whether a reward or pass applies; amountDue then hides any amount staff must confirm.
  // Pickup screen only once the car is actually ready; a called guest still has to bring the car in.
  const pickup = status === "ready";
  const due = pickup ? amountDue({ services: entry.services, loyaltyRedeem: s.rewardRedeemed, washPassId: s.passLinked ? "linked" : undefined }, washPass) ?? undefined : undefined;
  const coveredPrice = washPass && washPass.state !== "released" ? washPass.coveredPrice : undefined;
  // Same rule as before: instructions only once payment is relevant, and not when a pass covers the whole visit.
  const payment = s.business.payment && (!washPass || washPass.state === "released" || (entry.services?.total ?? 0) > washPass.coveredPrice) && paymentVisible(status)
    ? <PaymentCard payment={s.business.payment} t={t}/> : null;
  const services = entry.services?.items.length ? entry.services : undefined;
  const policy = <GuestPickupPolicy policy={s.business.pickupPolicy} t={t}/>;
  const card = s.customerCard ? <CustomerCard state={s} visitId={`${kind}:${id}`} t={t}/> : null;
  const join = s.business.loyaltyEnrollmentEnabled && !s.customerCard && active
    ? <a className="guest-g-join" href={`/loyalty?access=${encodeURIComponent(new URLSearchParams(location.search).get("access") || "")}`}>
      <span className="guest-g-join-icon" aria-hidden="true"><Gift size={20}/></span>
      <span className="guest-g-join-copy"><b>{t("Earn rewards on visits", "اكسب مكافآت على زياراتك")}</b></span>
      <span className="guest-g-join-cta">{t("Join", "اشترك")}{t("en", "ar") === "ar" ? <ArrowLeft size={16} aria-hidden="true"/> : <ArrowRight size={16} aria-hidden="true"/>}</span>
    </a> : null;
  const keys = guest && ["waiting", "called"].includes(status) ? <KeysCard guest={guest} returnEnabled={s.business.returnEnabled !== false} t={t} online={online} run={run} busy={busy}/> : null;
  const offers = s.business.promotions && s.business.promotions.length > 0 ? <aside className="customer-offer"><span className="eyebrow">{t("OFFERS FROM YOUR SERVICE CENTRE", "عروض من مركز الخدمة")}</span>{s.business.promotions.map(offer => <div className="customer-offer-row" key={offer.id}><h2>{offer.title}</h2><p>{offer.description}</p>{offer.url ? <a className="btn secondary" href={offer.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{t("Explore this offer", "شوف العرض")}</a> : <p>{t("Ask reception about this offer.", "اسأل الاستقبال عن العرض.")}</p>}</div>)}</aside> : null;
  const pass = washPass ? <WashPassStatus pass={washPass} t={t}/> : null;

  return <section className={`customer-ticket guest-g ${ready ? "is-ready" : ""}`}>
    <div className="guest-g-main">
      <CustomerReward state={s} t={t}/>
      <TicketSummary queueEstimate={s.queueEstimate} business={s.business} entry={entry} kind={kind} ahead={s.ahead ?? 0} t={t} estimate={s.estimatedWait} queue={s.queue} stationMode={s.stationMode} serviceSince={s.serviceSince} due={due}/>
      {complete ? <GuestReviewCard key={`review:${kind}:${id}`} t={t} kind={kind} id={id} state={s} layout="g">
        {/* Done (G screen 5): rate first, then rewards, the receipt, and anything still to pay. */}
        {s.customerCard && <GuestRewardsCard card={s.customerCard} t={t}/>}
        {services && <section className="guest-g-card guest-receipt" aria-labelledby="guest-receipt-title">
          <h2 id="guest-receipt-title"><span className="guest-g-card-icon" aria-hidden="true"><ReceiptText size={18}/></span>{t("Visit receipt", "إيصال الزيارة")}</h2>
          <ServiceSummary services={services} t={t} coveredPrice={coveredPrice}/>
        </section>}
        {payment}{pass}{offers}
      </GuestReviewCard> : pickup ? <>
        {/* Ready: the pickup rules first, then what was done, then how to pay. */}
        {policy}
        {services && <GuestServicesCard services={services} coveredPrice={coveredPrice} t={t}/>}
        {payment}{pass}{card}
      </> : <>
        {keys}
        {services ? <GuestServicesCard services={services} coveredPrice={coveredPrice} t={t}/> : active && <ServiceSummary t={t} showUnquoted coveredPrice={coveredPrice}/>}
        {pass}
        {card}{join}
      </>}
      {!complete && offers}
    </div>
    {/* Pinned to the bottom only while it holds the one action; status-only notes stay in the flow. */}
    <div className={`guest-action-bar${ready && readyAt || active && (alertMode === "available" || alertMode === "error" || guest && ["waiting", "called"].includes(status)) ? " pinned" : ""}`}>
      <CustomerAlerts key={`alerts:${kind}:${id}`} kind={kind} id={id} readyAt={ready ? readyAt : undefined} acknowledgedAt={entry.acknowledgedAt} active={active} t={t} vibrationToggle={false} onModeChange={setAlertMode}/>
      {ready && readyAt && <div className="customer-acknowledgement" aria-live="polite">{entry.acknowledgedAt
        ? <><p className="acknowledgement-saved" role="status"><CheckCircle2 size={20} aria-hidden="true"/>{t("The team knows you’re on your way", "الفريق عرف إنك جاي")}</p>
          <small>{guest && status === "called" ? t("Please arrive before your deadline.", "اتوجّه قبل انتهاء المهلة.") : t("Head to pickup when you arrive.", "اتجه للاستلام أول ما توصل.")}</small></>
        : <><button className="btn primary full large" disabled={busy || !online} onClick={() => run({ action: "alert.acknowledge", kind, id, readyAt }, t("The team knows you’re on your way.", "الفريق عرف إنك جاي."))}>{busy ? <Loader2 size={18} className="spin"/> : <CheckCircle2 size={18}/>} {t("Noted, on my way", "تمام، جاي")}</button>
          <small>{t("Lets the team know you saw the alert. This doesn’t confirm arrival.", "بيعرّف الفريق إنك شفت التنبيه. ده مش تأكيد وصول.")}</small></>}</div>}
      {/* Last in the bar: leaving is destructive, so it is red and asks for confirmation first. */}
      {guest && ["waiting", "called"].includes(status) && <button type="button" className="btn danger full guest-g-leave" disabled={busy} onClick={onLeave}><LogOut size={18} aria-hidden="true"/>{t("Leave the list", "اخرج من القائمة")}</button>}
    </div>
  </section>;
}

/** Done screen rewards (G): a citron row with the progress bar; opens to the stamps and what is left. */
function GuestRewardsCard({ card, t }: { card: GuestLoyaltyCard; t: T }) {
  const target = Math.min(30, Math.max(1, card.target)), left = Math.max(0, target - card.stamps);
  const note = card.expired ? t("This cycle has expired. Ask reception to renew it.", "الدورة دي انتهت. اسأل الاستقبال لتجديدها.")
    : card.redeemed ? t("Your reward was used on this visit.", "مكافأتك اتصرفت في الزيارة دي.")
    : card.rewardReady ? t("Reward available. Tell the team on your next visit.", "عندك مكافأة متاحة. قول للفريق في الزيارة الجاية.")
    : t(`${left} ${left === 1 ? "visit" : "visits"} to your reward.`, left === 1 ? "باقي زيارة واحدة على المكافأة." : left === 2 ? "باقي زيارتين على المكافأة." : `باقي ${left} زيارات على المكافأة.`);
  return <details className={`guest-g-rewards${card.expired ? " expired" : ""}`}>
    <summary>
      <Gift size={20} aria-hidden="true"/>
      <span className="guest-g-rewards-head">
        <span><b>{t("Rewards card", "كارت المكافآت")}</b><span><bdi>{card.stamps}</bdi> {t("of", "من")} <bdi>{target}</bdi></span></span>
        <span className="guest-g-rewards-bar" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${target}, minmax(0, 1fr))` }}>{Array.from({ length: target }, (_, i) => <i key={i} className={i < card.stamps ? "on" : ""}/>)}</span>
      </span>
      <ChevronDown size={18} aria-hidden="true" className="guest-g-rewards-chevron"/>
    </summary>
    <div className="guest-g-rewards-body">
      <div className="guest-g-rewards-stamps" aria-hidden="true">{Array.from({ length: target }, (_, i) => <span key={i} className={i < card.stamps ? "on" : ""}>{i < card.stamps && <Check size={16} strokeWidth={3}/>}</span>)}</div>
      <p role="status">{note}</p>
    </div>
  </details>;
}

/** The services and their prices, always open: a plain card, no folding. */
function GuestServicesCard({ services, coveredPrice, t }: { services: ServiceSelection; coveredPrice?: number; t: T }) {
  return <section className="guest-g-card guest-services" aria-labelledby="guest-services-title">
    <h2 id="guest-services-title"><span className="guest-g-card-icon" aria-hidden="true"><ReceiptText size={18}/></span>{t("Services", "الخدمات")}</h2>
    <ServiceSummary services={services} t={t} coveredPrice={coveredPrice}/>
  </section>;
}

/** The center's pickup policy, shown only once the car is ready to collect. */
function GuestPickupPolicy({ policy, t }: { policy?: PickupPolicy; t: T }) {
  const ar = t("en", "ar") === "ar", text = pickupPolicyText(policy, ar);
  if (!text) return null;
  const english = !ar && Boolean(policy?.en);
  return <section className="guest-g-card guest-pickup-policy" aria-labelledby="pickup-policy-title">
    <h2 id="pickup-policy-title"><span className="guest-g-card-icon" aria-hidden="true"><FileText size={18}/></span>{t("Pickup policy", "سياسة الاستلام")}</h2>
    <p lang={english ? "en" : "ar"} dir={english ? "ltr" : "rtl"}>{text}</p>
  </section>;
}

function KeysCard({ guest, returnEnabled, t, online, run, busy }: { guest: Guest; returnEnabled: boolean; t: T; online: boolean; run: Run; busy: boolean }) {
  // Once the keys are with the team, the hero line already says so.
  if (guest.keysHandedOver === true) return null;
  return <section className="guest-keys guest-g-card">
    <h2><span className="guest-g-card-icon" aria-hidden="true"><KeyRound size={18}/></span>{t("Handed over your keys?", "سلّمت المفتاح للفريق؟")}</h2>
    <p>{t("Confirm only after you hand them over.", "أكّد بعد التسليم الفعلي بس.")}</p>
    <div className="guest-keys-actions">
      <button className="btn primary" disabled={busy || !online} onClick={() => run({ action: "guest.keys", id: guest.id, handedOver: true }, t("Keys handover recorded", "اتسجّل تسليم المفتاح"))}>{t("Yes, handed over", "أيوه، سلّمته")}</button>
      {guest.keysHandedOver === undefined && returnEnabled && <button className="btn secondary" disabled={busy || !online} onClick={() => run({ action: "guest.keys", id: guest.id, handedOver: false })}>{t("Still with me", "لسه معايا")}</button>}
    </div>
  </section>;
}

/**
 * Before tracking (G screen 0): the belongings reminder and the center policy on one screen, accepted
 * once from the bottom. Either part shows only when the center has it switched on.
 */
export function GuestGate({ reminder, policy, t, busy, onAccept }: {
  reminder?: { ar: string; en: string }; policy?: PlacePolicy; t: T; busy: boolean;
  onAccept: (acceptance?: PolicyAcceptance) => void;
}) {
  const english = t("en", "ar") === "en";
  const reminderText = reminder && (english && reminder.en ? reminder.en : reminder.ar);
  const policyEnglish = Boolean(policy?.en) && english;
  const lines = policy ? (policyEnglish ? policy.en! : policy.ar).split("\n").map(line => line.trim()).filter(Boolean) : [];
  const label = policy && reminder ? t("I’ve read the policy and taken my things", "قريت السياسة وخدت حاجتي")
    : policy ? t("I’ve read the policy. Continue", "قرأت سياسة المركز، كمّل") : t("Got it, follow my car", "تمام، تابع عربيتي");
  return <section className="customer-ticket guest-gate">
    {reminderText && <section className="guest-gate-bag" aria-labelledby="belongings-heading">
      <span className="guest-gate-bag-icon" aria-hidden="true"><Briefcase size={24}/></span>
      <div><h2 id="belongings-heading">{t("Take your belongings", "خد حاجاتك المهمة")}</h2>
        <p lang={english && reminder?.en ? "en" : "ar"} dir={english && reminder?.en ? "ltr" : "rtl"}>{reminderText}</p></div>
    </section>}
    {policy && lines.length > 0 && <section className="guest-gate-policy" aria-labelledby="place-policy-heading">
      <header><span className="guest-g-card-icon" aria-hidden="true"><FileText size={18}/></span>
        <h2 id="place-policy-heading">{t("Center policy", "سياسة المركز")}</h2>
        <small>{t("Read it before you confirm", "اقرأها قبل ما تأكّد")}</small></header>
      <ol lang={policyEnglish ? "en" : "ar"} dir={policyEnglish ? "ltr" : "rtl"}>{lines.map((line, i) => <li key={i}><b>{i + 1}</b><span>{line}</span></li>)}</ol>
    </section>}
    <div className="guest-gate-actions">
      <button type="button" className="btn primary full large" disabled={busy}
        onClick={() => onAccept(policy ? { version: policy.version, language: policyEnglish ? "en" : "ar" } : undefined)}>
        <Check size={20} aria-hidden="true"/>{label}</button>
      <p>{t("Then follow your car on this same page.", "بعدها تتابع عربيتك من نفس الصفحة.")}</p>
    </div>
  </section>;
}
