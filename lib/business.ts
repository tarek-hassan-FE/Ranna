import { z } from "./validation.ts";

export const ownerBusinessTypeSchema = z.enum(["car_wash", "car_detailing"]);
export const businessTypeSchema = z.enum(["generic", ...ownerBusinessTypeSchema.options]);
export type BusinessType = z.infer<typeof businessTypeSchema>;

export const ownerBusinessTypes = [
  { value: "car_wash", en: "Car wash / detailing center", ar: "مركز غسيل وعناية السيارات" },
] as const;

// Metadata is a preference only; it never grants ownership or workspace access.
export function initialBusinessType(value: unknown): BusinessType {
  const result = ownerBusinessTypeSchema.safeParse(value);
  return result.success ? result.data : "generic";
}

export const vehiclePickupInstruction = "Please collect your vehicle at reception · استلم عربيتك من الاستقبال";
export const genericPickupInstruction = "Collect at the pickup counter · الاستلام من الكاونتر";
