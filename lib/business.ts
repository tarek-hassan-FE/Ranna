import { z } from "zod";

export const ownerBusinessTypeSchema = z.enum(["car_wash", "car_detailing"]);
export const businessTypeSchema = z.enum(["generic", ...ownerBusinessTypeSchema.options]);
export type BusinessType = z.infer<typeof businessTypeSchema>;

export const ownerBusinessTypes = [
  { value: "car_wash", en: "Car wash", ar: "مغسلة سيارات" },
  { value: "car_detailing", en: "Car detailing", ar: "عناية وتجميل السيارات" },
] as const;

// Metadata is a preference only; it never grants ownership or workspace access.
export function initialBusinessType(value: unknown): BusinessType {
  const result = ownerBusinessTypeSchema.safeParse(value);
  return result.success ? result.data : "generic";
}
