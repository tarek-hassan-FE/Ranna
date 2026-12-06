import test from "node:test";
import assert from "node:assert/strict";
import { guestVehicleDetailsSchema } from "../lib/guest-vehicle.ts";
import { existsSync } from "node:fs";
import { groupVehicleSearch, savedCatalogVehicle, searchVehicleCatalog, vehicleMakes, vehicleName } from "../lib/vehicle-catalog.ts";

test("catalog searches English and Arabic after two characters", () => {
  assert.deepEqual(searchVehicleCatalog("ن "), []);
  assert.equal(searchVehicleCatalog("صني")[0]?.label, "Nissan Sunny");
  assert.equal(searchVehicleCatalog("كورولا تويوتا")[0]?.label, "Toyota Corolla");
  assert.equal(searchVehicleCatalog("mazda cx5")[0]?.label, "Mazda CX-5");
  assert.equal(searchVehicleCatalog("هيونداى إلنترا سى إن ٧")[0]?.label, "Hyundai Elantra CN7");
});

test("Arabic labels transliterate vehicle names and retain model codes", () => {
  assert.equal(vehicleName("Alfa Romeo Giulia"), "ألفا روميو جوليا");
  assert.equal(vehicleName("Mercedes-Benz C-Class"), "مرسيدس سي كلاس");
  assert.equal(vehicleName("Mazda CX-5"), "مازدا CX-5");
  assert.equal(searchVehicleCatalog("باث فايندر")[0]?.label, "Nissan Pathfinder");
  assert.equal(searchVehicleCatalog("الفئة C")[0]?.label, "Mercedes-Benz C-Class");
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

test("suggestions are grouped under their make", () => {
  for (const query of ["toyota", "تويوتا"]) {
    const groups = groupVehicleSearch(query);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].make, "Toyota");
    assert.equal(groups[0].makeArabic, "تويوتا");
    assert.equal(groups[0].logo, "toyota");
    assert.equal(groups[0].models.length, 17);
  }
});

test("a model search keeps its make and drops the other models", () => {
  for (const query of ["corolla", "toyota cor", "كورولا"]) {
    assert.deepEqual(groupVehicleSearch(query).map(group => [group.make, group.models.map(model => model.model)]), [["Toyota", ["Corolla", "Corolla Cross"]]], query);
  }
  assert.deepEqual(groupVehicleSearch("lanos").map(group => group.make), ["Chevrolet", "Daewoo"]);
  assert.deepEqual(groupVehicleSearch("corolla")[0].models[0], { label: "Toyota Corolla", arabic: "تويوتا كورولا", model: "Corolla", modelArabic: "كورولا" });
});

test("broad and short queries stay bounded", () => {
  assert.deepEqual(groupVehicleSearch("t"), []);
  const rows = (query: string) => groupVehicleSearch(query).reduce((sum, group) => sum + group.models.length, 0);
  assert.equal(rows("an"), 40);
  assert.equal(groupVehicleSearch("ma")[0].make, "Mazda");
});

test("every make has a logo file, except Speranza which shows its letter", () => {
  const missing = vehicleMakes.filter(make => !make.logo || !existsSync(new URL(`../public/car-logos/${make.logo}.webp`, import.meta.url)));
  assert.deepEqual(missing.map(make => make.make), ["Speranza"]);
  assert.equal(vehicleMakes.length, 57);
});
