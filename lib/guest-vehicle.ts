import { isCatalogVehicle } from "./vehicle-catalog.ts";
import { joinSchema } from "./vehicle.ts";

export const guestVehicleDetailsSchema = joinSchema.refine(
  ({ carModel }) => !carModel || isCatalogVehicle(carModel),
  { path: ["carModel"], message: "Choose a car model from the list." },
);
