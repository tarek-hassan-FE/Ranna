"use client";

import { useEffect, useRef, useState } from "react";
import { CarFront, Gift, Sparkles } from "lucide-react";
import type { Workspace } from "../../lib/model";
import type { GuestLoyaltyCard } from "../../lib/guest-loyalty";
import "./customer-loyalty.css";

type Props = { state: Workspace & { customerCard?: GuestLoyaltyCard }; t: (en: string, ar: string) => string };

export function CustomerReward({ state, t }: Props) {
  const card = state.customerCard;
  if (!card || card.expired || card.redeemed || !(card.rewardReady || card.benefitNote && card.benefitOnThisVisit)) return null;
  return <aside key={`${card.cycle}:${card.benefitNote}:${card.rewardReady}`} className="guest-reward" role="status">
    <span className="guest-reward-icon"><Gift size={23} aria-hidden="true"/></span>
    <div><b>{card.rewardReady ? t("Your reward is ready", "مكافأتك مستنياك") : card.earnedAt ? t("A little extra for this visit", "ميزة مخصوص للزيارة دي") : t("A perk for this visit", "ميزة ليك في الزيارة دي")}</b>
      <p>{card.benefitNote || t("Tell the team at handover to use your loyalty reward.", "قول للفريق وقت التسليم علشان تستخدم مكافأة الولاء.")}</p>
      {!card.rewardReady && !card.earnedAt && <small>{t("Available when this visit is counted at handover.", "متاحة لما الزيارة تتحسب وقت التسليم.")}</small>}
    </div><Sparkles size={18} aria-hidden="true"/>
  </aside>;
}

export default function CustomerCard({ state, visitId, t }: Props & { visitId: string }) {
  const card = state.customerCard;
  const previous = useRef<{cycle?:string; stamps:number} | undefined>(undefined);
  const [newFrom, setNewFrom] = useState<number>();
  useEffect(() => {
    if (!card) return;
    const key = `ranna-stamp:${visitId}:${card.cycle}:${card.earnedAt}`;
    let unseen = false;
    try { unseen = Boolean(card.earnedAt) && sessionStorage.getItem(key) !== "seen"; if (card.earnedAt) sessionStorage.setItem(key, "seen"); } catch {}
    const last = previous.current;
    if (last && last.cycle === card.cycle && card.stamps > last.stamps) setNewFrom(last.stamps);
    else if (unseen && card.stamps > 0) setNewFrom(card.stamps - 1);
    else setNewFrom(undefined);
    previous.current = {cycle:card.cycle, stamps:card.stamps};
  }, [card?.stamps, card?.cycle, card?.earnedAt, visitId]);
  if (!card) return null;
  const target = Math.min(30, Math.max(1, card.target));
  return <aside className={`guest-stamp-card ${card.expired ? "expired" : ""}`} aria-label={t("Your loyalty card", "كارت الولاء بتاعك")}>
    <div className="guest-stamp-heading"><span><Sparkles size={16} aria-hidden="true"/>{t("A reason to return", "كل زيارة بتقرّبك")}</span><b dir="ltr">{card.stamps} / {target}</b></div>
    <h2>{t("Your loyalty progress", "تقدّم الولاء")}</h2>
    <div className="guest-stamps" aria-hidden="true">{Array.from({length:target}, (_, i) => <span key={`${card.cycle}:${i}`} className={`guest-stamp ${i < card.stamps ? "earned" : ""} ${newFrom !== undefined && i >= newFrom && i < card.stamps ? "new" : ""}`}><CarFront size={24} strokeWidth={1.6}/><small>{i + 1}</small></span>)}</div>
    <p role="status">{card.expired ? t("This cycle has expired. Ask reception to renew it.", "الدورة دي انتهت. اسأل الاستقبال لتجديدها.") : card.redeemed ? t("Your reward was used on this visit.", "مكافأتك اتصرفت في الزيارة دي.") : card.rewardReady ? t("Reward available. Tell the team at handover.", "عندك مكافأة متاحة. قول للفريق وقت التسليم.") : newFrom !== undefined ? t("New stamp collected. See you on the next visit!", "ختم جديد اتضاف. مستنيينك الزيارة الجاية!") : card.countedToday ? t("Today’s visit is already counted. One visit counts per day.", "زيارة النهارده اتحسبت. بتتحسب زيارة واحدة في اليوم.") : t("This visit counts after handover.", "الزيارة دي هتتحسب بعد التسليم.")}</p>
    {!card.expired && !card.rewardReady && <small>{t(`${Math.max(0,target-card.stamps)} visits to your next reward`, `باقي ${Math.max(0,target-card.stamps)} زيارات للمكافأة الجاية`)}</small>}
    {card.expiresAt && <small>{t("Expires: ", "ينتهي: ")}{new Date(card.expiresAt).toLocaleDateString(t("en-GB","ar-EG-u-nu-latn"),{timeZone:"Africa/Cairo"})}</small>}
  </aside>;
}
