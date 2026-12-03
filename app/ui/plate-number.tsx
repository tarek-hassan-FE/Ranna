"use client";
// A plate as staff see it on the car: Arabic letters, then digits. Every other plate (foreign, police,
// motorcycle…) is plain text in its own direction-isolated run. Digits are Latin, like every number in the app.
import { egyptianPlate, type PlateParts } from "../../lib/plate";

const spaced = (letters: string) => [...letters].join(" ");

export function PlateNumber({ plate }: { plate?: string | null }) {
  if (!plate) return null;
  const parts = egyptianPlate(plate);
  return parts
    ? <bdi className="plate" dir="rtl"><span>{spaced(parts.letters)}</span>{" "}<span dir="ltr">{parts.digits}</span></bdi>
    : <bdi className="plate-text" dir="auto">{plate}</bdi>;
}

/** The plate being typed, drawn like the real one; empty parts show as dots. */
export function PlatePreview({ letters, digits }: PlateParts) {
  return <div className="plate-preview" dir="rtl" aria-hidden>
    <span className="plate-preview-band"><span>مصر</span><span dir="ltr">EGYPT</span></span>
    <span data-empty={!letters || undefined}>{spaced(letters) || "• • •"}</span>
    <span dir="ltr" data-empty={!digits || undefined}>{digits || "• • • •"}</span>
  </div>;
}
