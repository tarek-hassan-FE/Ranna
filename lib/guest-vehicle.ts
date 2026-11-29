import { savedCatalogVehicle } from "./vehicle-catalog.ts";
import { joinSchema } from "./vehicle.ts";

/**
 * Guests may type any car model. A value that names exactly one catalog model
 * (for example "corolla") is stored under its catalog label for consistency.
 */
export const guestVehicleDetailsSchema = joinSchema.transform(details => ({
  ...details,
  carModel: details.carModel && (savedCatalogVehicle(details.carModel) || details.carModel),
}));
