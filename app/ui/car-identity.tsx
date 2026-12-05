"use client";
// How staff recognise a car, in one fixed order on every staff ticket: the car (make, model, plate),
// then the customer's mobile (tap the number to call), then the ticket number, small.
// Station cards show the ticket number in their top row instead.
// Customer tickets and the public display lead with the number and do not use this.
import { CarFront, Phone } from "lucide-react";
import { PlateNumber } from "./plate-number";
import { telHref } from "../../lib/vehicle";
import { vehicleName } from "../../lib/vehicle-catalog";

type T = (en: string, ar: string) => string;
type Car = { carModel?: string; plate?: string | null };

/** Plain words for a car in toasts and labels: the plate, or the model, or the ticket number. */
export const carRef = (t: T, car: Car & { number: string }) => car.plate || vehicleName(car.carModel, t("en", "ar") === "ar") || car.number;

export function CarName({ t, carModel, plate }: Car & { t: T }) {
  return <span className="car-name">
    {carModel && <span dir="auto">{vehicleName(carModel, t("en", "ar") === "ar")}</span>}
    <PlateNumber plate={plate} />
    {!carModel && !plate && <span>{t("No car details", "من غير بيانات عربية")}</span>}
  </span>;
}

/** Nothing when the number is missing or masked (some paired station phones), so there is never a dead link. */
export function CallCustomer({ t, phone, car }: { t: T; phone?: string; car: string }) {
  const href = telHref(phone);
  return href ? <a className="car-call" href={href} aria-label={`${t("Call customer", "اتصل بالعميل")} · ${car}`}><Phone size={20} aria-hidden /></a> : null;
}

export function CarNumber({ t, number, also }: { t: T; number: string; also?: string }) {
  return <p className="car-number">{t("Ticket", "تذكرة")} <bdi dir="ltr">{number}{also && ` · ${also}`}</bdi></p>;
}

export default function CarIdentity({ t, carModel, plate, phone, number, also, titleId, hideNumber = false }: Car & {
  t: T; phone?: string; number: string;
  /** The card already shows the ticket number elsewhere. */
  hideNumber?: boolean;
  /** A second number for the same visit. */
  also?: string;
  /** Makes the car the card's heading. */
  titleId?: string;
}) {
  // Nothing to tap when the number is missing or masked (paired station phones).
  const href = telHref(phone);
  const Title = titleId ? "h3" : "p";
  return <div className="car-identity">
    <Title className="car-title" id={titleId}><CarFront size={22} aria-hidden /><CarName t={t} carModel={carModel} plate={plate} /></Title>
    <div className="car-phone">
      {href
        ? <a className="car-phone-link" href={href} aria-label={`${t("Call customer", "اتصل بالعميل")} · ${carRef(t, { carModel, plate, number })} · ${phone}`}>
            <bdi dir="ltr">{phone}</bdi><Phone size="1em" aria-hidden />
          </a>
        : phone ? <bdi dir="ltr">{phone}</bdi> : <span>{t("No mobile", "من غير موبايل")}</span>}
    </div>
    {!hideNumber && <CarNumber t={t} number={number} also={also} />}
  </div>;
}
