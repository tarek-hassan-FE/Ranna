"use client";
// A plate as staff see it on the car: Arabic letters, then digits. Every other plate (foreign, police,
// motorcycle…) is plain text in its own direction-isolated run. Digits are Latin, like every number in the app.
import { egyptianPlate } from "../../lib/plate";

export function PlateNumber({ plate }: { plate?: string | null }) {
  if (!plate) return null;
  const parts = egyptianPlate(plate);
  return parts
    ? <bdi className="plate" dir="rtl"><span>{[...parts.letters].join(" ")}</span>{" "}<span dir="ltr">{parts.digits}</span></bdi>
    : <bdi className="plate-text" dir="auto">{plate}</bdi>;
}
