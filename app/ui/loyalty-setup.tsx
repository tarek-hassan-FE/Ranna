"use client";
import { useDialogs } from "./confirm-dialog";
import { vehicleName } from "../../lib/vehicle-catalog";

import { useState, type FormEvent } from "react";
import { CarFront, Check, Circle, Trash2 } from "lucide-react";
import { garageLimit, type GarageVehicle } from "../../lib/garage";
import "./loyalty-setup.css";

type T = (en: string, ar: string) => string;
type Car = { carModel: string; plate: string };

/** After joining loyalty: what is done, what is left, and the member's garage. */
export default function LoyaltySetup({ member, garage, visitCar, t }: {
  member: { stamps: number; target: number }; garage: GarageVehicle[]; visitCar: Car | null; t: T;
}) {
  const { ask } = useDialogs();
  const [cars, setCars] = useState(garage);
  const [draft, setDraft] = useState<Car>(() => garage.length || !visitCar ? { carModel: "", plate: "" } : visitCar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const steps = [
    { done: true, label: t("Account created", "الحساب اتعمل") },
    { done: true, label: t("Joined the loyalty program", "اشتركت في برنامج الولاء") },
    { done: cars.length > 0, label: t("Add your cars to your garage", "ضيف عربياتك للجراج") },
  ];
  const left = steps.filter(step => !step.done).length;

  async function send(command: Record<string, string>) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/customer/garage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setCars(data.vehicles);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Please retry", "حاول تاني"));
      return false;
    } finally { setBusy(false); }
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (await send({ action: "add", carModel: draft.carModel, plate: draft.plate })) setDraft({ carModel: "", plate: "" });
  }

  return <div className="loyalty-setup">
    <h2>{t("You’re a member", "إنت مشترك في البرنامج")}</h2>
    <p>{member.stamps} / {member.target} {t("completed visits", "زيارات خلصت")}. {t("This visit counts at handover.", "الزيارة دي هتتحسب عند التسليم.")}</p>
    <section aria-labelledby="loyalty-setup-progress">
      <h3 id="loyalty-setup-progress">{left ? t(`Finish your setup · ${left} step left`, `كمّل الإعداد · فاضل ${left} خطوة`) : t("Setup complete", "الإعداد خلص")}</h3>
      <progress max={steps.length} value={steps.length - left} aria-label={t("Setup progress", "تقدّم الإعداد")}/>
      <ol className="loyalty-setup-steps">{steps.map(step => <li key={step.label} className={step.done ? "done" : ""}>
        {step.done ? <Check size={18} aria-hidden/> : <Circle size={18} aria-hidden/>}<span>{step.label}</span>
        <span className="sr-only">{step.done ? t("done", "خلصت") : t("not done yet", "لسه")}</span></li>)}</ol>
    </section>
    <section className="loyalty-garage" aria-labelledby="loyalty-garage-title">
      <h3 id="loyalty-garage-title"><CarFront size={20} aria-hidden/>{t("My garage", "جراجي")}</h3>
      {cars.length ? <ul>{cars.map(car => <li key={car.id}>
        <span><b>{vehicleName(car.carModel, t("en", "ar") === "ar")}</b> · <bdi dir="ltr">{car.plate}</bdi></span>
        <button type="button" className="icon-button" disabled={busy} aria-label={t(`Remove ${car.plate}`, `امسح ${car.plate}`)}
          onClick={async () => { if (await ask({ t, title: t("Remove this car from your garage?", "تمسح العربية دي من جراجك؟"), action: t("Remove car", "امسح العربية"), danger: true })) void send({ action: "remove", id: car.id }); }}><Trash2 size={18}/></button>
      </li>)}</ul> : <p>{t("Add the cars you bring so reception finds you faster.", "ضيف العربيات اللي بتجيبها علشان الاستقبال يلاقيك أسرع.")}</p>}
      {cars.length < garageLimit && <form onSubmit={add}>
        <label>{t("Car type", "نوع العربية")}<input name="carModel" required maxLength={60} placeholder={t("e.g. Toyota Corolla", "مثلًا تويوتا كورولا")} value={draft.carModel} disabled={busy} onChange={e => setDraft({ ...draft, carModel: e.target.value })}/></label>
        <label>{t("Plate number", "رقم اللوحة")}<input name="plate" required maxLength={24} dir="ltr" value={draft.plate} disabled={busy} onChange={e => setDraft({ ...draft, plate: e.target.value })}/></label>
        <button className="btn primary full" disabled={busy}>{t("Add to my garage", "ضيف للجراج")}</button>
      </form>}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  </div>;
}
