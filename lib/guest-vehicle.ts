import { savedCatalogVehicle } from "./vehicle-catalog.ts";
import type { z } from "./validation.ts";
import { joinSchema, entranceJoinSchema } from "./vehicle.ts";

/**
 * Guests may type any car model. A value that names exactly one catalog model
 * (for example "corolla") is stored under its catalog label for consistency.
 */
function canonicalVehicle(details: z.output<typeof joinSchema>) {
  return {
    ...details,
    carModel: details.carModel && (savedCatalogVehicle(details.carModel) || details.carModel),
  };
}

export const guestVehicleDetailsSchema = joinSchema.transform(canonicalVehicle);
export const entranceVehicleDetailsSchema = entranceJoinSchema.transform(canonicalVehicle);
