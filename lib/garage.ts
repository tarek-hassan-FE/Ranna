import { z } from "./validation.ts";
import { digits } from "./vehicle.ts";
import { savedCatalogVehicle } from "./vehicle-catalog.ts";

export const garageLimit = 5;
export type GarageVehicle = { id: string; carModel: string; plate: string };

const vehicle = z.strictObject({
  carModel: z.string().trim().min(1).max(60).transform(model => savedCatalogVehicle(model) || model),
  plate: z.string().trim().min(1).max(24).transform(digits),
});
export const garageCommand = z.discriminatedUnion("action", [
  vehicle.extend({ action: z.literal("add") }),
  z.strictObject({ action: z.literal("remove"), id: z.string().uuid() }),
]);
export type GarageCommand = z.infer<typeof garageCommand>;

const plateKey = (plate: string) => plate.replace(/[\s-]/g, "").toLowerCase();

/** Pure garage update; the database check constraint is the final guard on size. */
export function updateGarage(current: GarageVehicle[], command: GarageCommand, id = crypto.randomUUID()): GarageVehicle[] {
  if (command.action === "remove") return current.filter(car => car.id !== command.id);
  if (current.some(car => plateKey(car.plate) === plateKey(command.plate)))
    throw new Error("This plate is already in your garage. اللوحة دي موجودة في جراجك.");
  if (current.length >= garageLimit)
    throw new Error(`Your garage holds up to ${garageLimit} cars. جراجك بياخد ${garageLimit} عربيات بالكتير.`);
  return [...current, { id, carModel: command.carModel, plate: command.plate }];
}

export function readGarage(value: unknown): GarageVehicle[] {
  return Array.isArray(value) ? value.filter((car): car is GarageVehicle =>
    Boolean(car) && typeof car.id === "string" && typeof car.carModel === "string" && typeof car.plate === "string") : [];
}
