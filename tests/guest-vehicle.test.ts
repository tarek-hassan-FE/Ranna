import test from "node:test";
import assert from "node:assert/strict";
import { guestVehicleDetailsSchema } from "../lib/guest-vehicle.ts";
import { savedCatalogVehicle, searchVehicleCatalog } from "../lib/vehicle-catalog.ts";

test("catalog searches English and Arabic after two characters", () => {
  assert.deepEqual(searchVehicleCatalog("ن "), []);
  assert.equal(searchVehicleCatalog("صني")[0]?.label, "Nissan Sunny");
  assert.equal(searchVehicleCatalog("كورولا تويوتا")[0]?.label, "Toyota Corolla");
  assert.equal(searchVehicleCatalog("mazda cx5")[0]?.label, "Mazda CX-5");
  assert.equal(searchVehicleCatalog("هيونداى إلنترا سى إن ٧")[0]?.label, "Hyundai Elantra CN7");
});

test("only unambiguous saved values can be reused as a canonical selection", () => {
  assert.equal(savedCatalogVehicle("Corolla"), "Toyota Corolla");
  assert.equal(savedCatalogVehicle("نيسان جوك"), "Nissan Juke");
  assert.equal(savedCatalogVehicle("Lanos"), "");
  assert.equal(savedCatalogVehicle("Unknown vehicle"), "");
});

test("guest vehicle payloads accept any typed model or a plate, and canonicalize exact catalog matches", () => {
  const details = { name: "", phone: "01012345678", carModel: "", plate: "" };
  assert.equal(guestVehicleDetailsSchema.safeParse(details).success, false);
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, plate: "أ ب ١٢٣" }).plate, "أ ب 123");
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, carModel: "Toyota Corolla" }).carModel, "Toyota Corolla");
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, carModel: "corolla" }).carModel, "Toyota Corolla");
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, carModel: "Toyota" }).carModel, "Toyota");
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, carModel: "  Lada 2107 Classic " }).carModel, "Lada 2107 Classic");
  assert.equal(guestVehicleDetailsSchema.parse({ ...details, carModel: "", plate: "ABC" }).carModel, "");
  assert.equal(guestVehicleDetailsSchema.safeParse({ ...details, carModel: "x".repeat(61) }).success, false);
});
