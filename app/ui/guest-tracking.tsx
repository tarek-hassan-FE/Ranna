"use client";
import { Check, CheckCircle2, ChevronDown, FileText, Gift, KeyRound, Loader2, ReceiptText, ArrowLeft, ArrowRight } from "lucide-react";
import type { Command, Guest, Ticket, Workspace } from "../../lib/model";
import { code, waitCode } from "../../lib/model";
import { paymentVisible } from "../../lib/payment";
import { pickupPolicyText, type PickupPolicy } from "../../lib/pickup-policy";
import { servicePrice, type ServiceSelection } from "../../lib/service-packages";
import { amountDue, type WashPassSummary } from "../../lib/wash-passes";
import { vehicleName } from "../../lib/vehicle-catalog";
import TicketSummary from "./ticket-summary";
import CustomerAlerts from "./customer-alerts";
import CustomerCard, { CustomerReward } from "./customer-loyalty";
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
  const guest = kind === "guest" ? entry as Guest : undefined;
  const status = entry.status;
  const ready = status === "ready" || status === "called" && guest?.keysHandedOver !== true;
  const complete = ["collected", "seated", "completed"].includes(status);
  const cancelled = ["cancelled", "no_show"].includes(status);
  const active = !complete && !cancelled;
  const readyAt = kind === "ticket" ? (entry as Ticket).readyAt : guest?.status === "ready" ? guest.readyAt : guest?.calledAt;
  const number = kind === "ticket" ? code(entry.number) : waitCode(entry.number);
  // The projection only says whether a reward or pass applies; amountDue then hides any amount staff must confirm.
  // Pickup screen only once the car is actually ready; a called guest still has to bring the car in.
  const pickup = status === "ready";
  const due = pickup ? amountDue({ services: entry.services, loyaltyRedeem: s.rewardRedeemed, washPassId: s.passLinked ? "linked" : undefined }, washPass) ?? undefined : undefined;
  const coveredPrice = washPass && washPass.state !== "released" ? washPass.coveredPrice : undefined;
  // Same rule as before: instructions only once payment is relevant, and not when a pass covers the whole visit.
  const payment = s.business.payment && (!washPass || washPass.state === "released" || (entry.services?.total ?? 0) > washPass.coveredPrice) && paymentVisible(status)
    ? <PaymentCard payment={s.business.payment} t={t}/> : null;
  const services = entry.services?.items.length ? entry.services : undefined;
  const policy = <GuestPickupPolicy policy={s.business.pickupPolicy} ready={ready} t={t}/>;
  const card = s.customerCard ? <CustomerCard state={s} visitId={`${kind}:${id}`} t={t}/> : null;
  const join = s.business.loyaltyEnrollmentEnabled && !s.customerCard && active
    ? <a className="guest-g-join" href={`/loyalty?access=${encodeURIComponent(new URLSearchParams(location.search).get("access") || "")}`}>
      <span className="guest-g-join-icon" aria-hidden="true"><Gift size={20}/></span>
      <span className="guest-g-join-copy"><b>{t("Earn rewards on visits", "اكسب مكافآت على زياراتك")}</b><span>{t("Free account, and your cars saved.", "حساب مجاني وعربياتك محفوظة.")}</span></span>
      <span className="guest-g-join-cta">{t("Join", "اشترك")}{t("en", "ar") === "ar" ? <ArrowLeft size={16} aria-hidden="true"/> : <ArrowRight size={16} aria-hidden="true"/>}</span>
    </a> : null;
  const keys = guest && ["waiting", "called"].includes(status) ? <KeysCard guest={guest} returnEnabled={s.business.returnEnabled !== false} t={t} online={online} run={run} busy={busy}/> : null;
  const deadline = guest?.status === "called" && guest.deadlineAt ? <p className="vehicle-note">{Date.now() >= guest.deadlineAt
    ? t("Your arrival allowance expired. Please check with reception.", "مهلة الوصول انتهت. راجع الاستقبال.")
    : t("Please arrive before ", "الوصول قبل ") + new Date(guest.deadlineAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" })}</p> : null;
  const offers = s.business.promotions && s.business.promotions.length > 0 ? <aside className="customer-offer"><span className="eyebrow">{t("OFFERS FROM YOUR SERVICE CENTRE", "عروض من مركز الخدمة")}</span>{s.business.promotions.map(offer => <div className="customer-offer-row" key={offer.id}><h2>{offer.title}</h2><p>{offer.description}</p>{offer.url ? <a className="btn secondary" href={offer.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{t("Explore this offer", "شوف العرض")}</a> : <p>{t("Ask reception about this offer.", "اسأل الاستقبال عن العرض.")}</p>}</div>)}</aside> : null;
  const pass = washPass ? <WashPassStatus pass={washPass} t={t}/> : null;

  return <section className={`customer-ticket guest-g ${ready ? "is-ready" : ""}`}>
    <div className="guest-g-main">
      <CustomerReward state={s} t={t}/>
      <TicketSummary queueEstimate={s.queueEstimate} business={s.business} entry={entry} kind={kind} ahead={s.ahead ?? 0} t={t} estimate={s.estimatedWait} queue={s.queue} stationMode={s.stationMode} serviceSince={s.serviceSince} due={due}/>
      {complete ? <>
        {/* Done: what to pay first, then rewards, then the receipt. */}
        {payment}{card}
        {services && <section className="guest-g-card guest-receipt" aria-labelledby="guest-receipt-title">
          <h2 id="guest-receipt-title"><span className="guest-g-card-icon" aria-hidden="true"><ReceiptText size={18}/></span>{t("Visit receipt", "إيصال الزيارة")}</h2>
          <ServiceSummary services={services} t={t} coveredPrice={coveredPrice}/>
        </section>}
        {pass}
      </> : pickup ? <>
        {/* Ready: what to pay and how, the pickup rules, then what to say at the counter. */}
        {payment}{policy}
        <section className="guest-g-card guest-handover" aria-label={t("Your ticket", "تذكرتك")}>
          <span><small>{t("Say this number at pickup", "قول الرقم ده عند الاستلام")}</small><b dir="ltr">{number}</b></span>
          <Vehicle entry={entry} t={t}/>
        </section>
        {services && <GuestServicesCard services={services} coveredPrice={coveredPrice} t={t}/>}
        {pass}{card}
      </> : <>
        {keys}{deadline}
        {services ? <GuestServicesCard services={services} coveredPrice={coveredPrice} t={t}/> : active && <ServiceSummary t={t} showUnquoted coveredPrice={coveredPrice}/>}
        {pass}
        {["preparing", "in_service"].includes(status) && policy}
        {card}{join}
      </>}
      {guest && ["waiting", "called"].includes(status) && <button type="button" className="btn text guest-g-leave" disabled={busy} onClick={onLeave}>{t("Leave the list", "اخرج من القائمة")}</button>}
      {offers}
    </div>
    <div className="guest-action-bar">
      <CustomerAlerts key={`alerts:${kind}:${id}`} kind={kind} id={id} readyAt={ready ? readyAt : undefined} acknowledgedAt={entry.acknowledgedAt} active={active} t={t}/>
      {ready && readyAt && <div className="customer-acknowledgement" aria-live="polite">{entry.acknowledgedAt
        ? <><p className="acknowledgement-saved" role="status"><CheckCircle2 size={20} aria-hidden="true"/>{t("The team knows you’re on your way", "الفريق عرف إنك جاي")}</p>
          <small>{guest && status === "called" ? t("Please arrive before your deadline.", "اتوجّه قبل انتهاء المهلة.") : t("Show this number at pickup.", "اعرض الرقم ده عند الاستلام.")}</small></>
        : <><button className="btn primary full large" disabled={busy || !online} onClick={() => run({ action: "alert.acknowledge", kind, id, readyAt }, t("The team knows you’re on your way.", "الفريق عرف إنك جاي."))}>{busy ? <Loader2 size={18} className="spin"/> : <CheckCircle2 size={18}/>} {t("Noted, on my way", "تمام، جاي")}</button>
          <small>{t("Lets the team know you saw the alert. This doesn’t confirm arrival.", "بيعرّف الفريق إنك شفت التنبيه. ده مش تأكيد وصول.")}</small></>}</div>}
      {complete && <GuestReviewCard key={`review:${kind}:${id}`} t={t} kind={kind} id={id} state={s}/>}
    </div>
  </section>;
}

function Vehicle({ entry, t }: { entry: Ticket | Guest; t: T }) {
  if (!entry.carModel && !entry.plate) return null;
  const model = entry.carModel ? vehicleName(entry.carModel, t("en", "ar") === "ar") : "";
  return <span className="guest-handover-car">{model && <span>{model}</span>}{entry.plate && <bdi className="guest-plate">{entry.plate}</bdi>}</span>;
}

/** Services fold into one row while the car is in line or being washed; the guest opens it for the itemised list. */
function GuestServicesCard({ services, coveredPrice, t }: { services: ServiceSelection; coveredPrice?: number; t: T }) {
  return <details className="guest-g-card guest-services">
    <summary>
      <span className="guest-g-card-icon" aria-hidden="true"><ReceiptText size={18}/></span>
      <b>{t("Services", "الخدمات")}</b>
      <small><bdi>{services.items.length.toLocaleString("en-US")}</bdi> ·</small>
      <strong><bdi>{servicePrice(services.total)} {t("EGP", "ج.م")}</bdi></strong>
      <ChevronDown size={18} aria-hidden="true"/>
    </summary>
    <ServiceSummary services={services} t={t} coveredPrice={coveredPrice}/>
  </details>;
}

/** The center's pickup policy: a full card when the car is ready, folded while it is being washed. */
function GuestPickupPolicy({ policy, ready, t }: { policy?: PickupPolicy; ready: boolean; t: T }) {
  const ar = t("en", "ar") === "ar", text = pickupPolicyText(policy, ar);
  if (!text) return null;
  const english = !ar && Boolean(policy?.en);
  const body = <p lang={english ? "en" : "ar"} dir={english ? "ltr" : "rtl"}>{text}</p>;
  const icon = <span className="guest-g-card-icon" aria-hidden="true"><FileText size={18}/></span>;
  return ready
    ? <section className="guest-g-card guest-pickup-policy" aria-labelledby="pickup-policy-title"><h2 id="pickup-policy-title">{icon}{t("Pickup policy", "سياسة الاستلام")}</h2>{body}</section>
    : <details className="guest-g-card guest-pickup-policy"><summary>{icon}<span>{t("Pickup policy", "سياسة الاستلام")}</span><ChevronDown size={18} aria-hidden="true"/></summary>{body}</details>;
}

function KeysCard({ guest, returnEnabled, t, online, run, busy }: { guest: Guest; returnEnabled: boolean; t: T; online: boolean; run: Run; busy: boolean }) {
  if (guest.keysHandedOver === true) return <section className="guest-keys guest-keys-saved"><p role="status"><Check size={16} aria-hidden="true"/>{t("Keys handed to the team", "المفتاح متسلّم للفريق")}</p></section>;
  return <section className="guest-keys guest-g-card">
    <h2><span className="guest-g-card-icon" aria-hidden="true"><KeyRound size={18}/></span>{t("Handed over your keys?", "سلّمت المفتاح للفريق؟")}</h2>
    <p>{t("Confirm only after you hand them over.", "أكّد بعد التسليم الفعلي بس.")}</p>
    <div className="guest-keys-actions">
      <button className="btn primary" disabled={busy || !online} onClick={() => run({ action: "guest.keys", id: guest.id, handedOver: true }, t("Keys handover recorded", "اتسجّل تسليم المفتاح"))}>{t("Yes, handed over", "أيوه، سلّمته")}</button>
      {guest.keysHandedOver === undefined && returnEnabled && <button className="btn secondary" disabled={busy || !online} onClick={() => run({ action: "guest.keys", id: guest.id, handedOver: false })}>{t("Still with me", "لسه معايا")}</button>}
    </div>
  </section>;
}
