import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Command } from "../lib/model.ts";
import { egyptianPlate, joinPlate, plateKey, plateSearchable, plateWarning, samePlate, splitPlate } from "../lib/plate.ts";
import { joinSchema, noPhoneVisitSchema } from "../lib/vehicle.ts";
import { searchVisits, type Visit } from "../lib/shift-board.ts";

const spellings: [string, string][] = [
  ["ص ن ب ١٢٣٤", "صنب1234"], ["ص-ن-ب 1234", "صنب1234"], ["صـنـب۱۲۳۴", "صنب1234"], ["1234 ص ن ب", "صنب1234"], ["صَ نِ بٌ 1234", "صنب1234"],
  ["\u200Fص ن ب\u00A01234\u200E", "صنب1234"], ["أ إ آ 12", "ااا12"], ["ى ة ؤ 5", "يهو5"], ["ئ ک ی 5", "يكي5"], ["abc-123", "ABC123"], ["CD 12/34", "CD1234"],
  ["123 ABC", "123ABC"], ["  ", ""], ["", ""], ["شرطة 55", "شرطه55"],
];

test("every way of typing a plate gives one key", () => {
  for (const [typed, key] of spellings) assert.equal(plateKey(typed), key, typed);
  assert.ok(samePlate("ص ن ب ١٢٣٤", "صنب1234"));
  assert.ok(!samePlate("ص ن ب 1234", "ص ن ب 1235"));
});

test("only Egyptian plates are drawn as a plate; the rest stay plain text", () => {
  assert.deepEqual(egyptianPlate("صنب١٢٣٤"), { letters: "صنب", digits: "1234" });
  assert.deepEqual(egyptianPlate("أ ب 12"), { letters: "أب", digits: "12" });
  for (const other of ["ABC123", "شرطة 55", "جيش 123", "ص ن ب 12345", "1234", "ص ن ب", "", null]) assert.equal(egyptianPlate(other), null, String(other));
  const parts = splitPlate("ص-ن ب١٢٣");
  assert.deepEqual(parts, { letters: "صنب", digits: "123" });
  assert.equal(joinPlate(parts), "ص ن ب 123");
  assert.equal(joinPlate(splitPlate(joinPlate({ letters: "أب", digits: "" }))), "أ ب");
  assert.ok(joinPlate({ letters: "صنبصنبصنب", digits: "123456789012" }).length <= 24);
});

test("odd plates warn softly and are always accepted", () => {
  assert.equal(plateWarning({ letters: "", digits: "" }), null);
  assert.equal(plateWarning({ letters: "", digits: "123" }), "letters-missing");
  assert.equal(plateWarning({ letters: "صنبم", digits: "123" }), "letters");
  assert.equal(plateWarning({ letters: "AB", digits: "123" }), "letters");
  assert.equal(plateWarning({ letters: "صنب", digits: "" }), "digits-missing");
  assert.equal(plateWarning({ letters: "صنب", digits: "12345" }), "digits");
  assert.equal(plateWarning({ letters: "صنب", digits: "1234" }), null);
  for (const plate of ["12345", "ص", "CD 12/34", "شرطة ٥٥", "؟؟", "ص ن ب 123456"]) {
    assert.ok(noPhoneVisitSchema.safeParse({ name: "", carModel: "", plate }).success, plate);
    assert.ok(joinSchema.safeParse({ name: "", phone: "01012345678", carModel: "", plate }).success, plate);
  }
  assert.ok(plateSearchable("ص ن 12")); assert.ok(!plateSearchable("ص 12")); assert.ok(!plateSearchable("صنبم"));
});

test("staff search finds a plate however either side was typed", () => {
  const visit = { id: "1", stage: "waiting", number: "W-009", plate: "أ ن ب 1234", since: 0 } as Visit;
  for (const q of ["ا ن ب ١٢٣٤", "انب", "1234 أ ن ب", "أ-ن-ب"]) assert.equal(searchVisits([visit], q).length, 1, q);
  assert.equal(searchVisits([visit], "س ن ب").length, 0);
});

test("the database uses the same key, fills existing rows and finds a returning car", async t => {
  const db = new PGlite();
  await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
  const files = (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort();
  const at = files.findIndex(f => f.endsWith("_plate_key.sql"));
  const run = async (list: string[]) => { for (const f of list) await db.exec(await readFile("supabase/migrations/" + f, "utf8")); };
  await run(files.slice(0, at));
  const owner = crypto.randomUUID(), other = crypto.randomUUID();
  let current = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
  for (const id of [owner, other]) {
    await db.query("insert into auth.users values ($1)", [id]);
    await db.query("select public.ranna_provision_owner($1,$2,$3)", [id, id + "@example.test", JSON.stringify(current)]);
  }
  // Saved before the migration, as guests typed it.
  await db.query("insert into public.ranna_guest_profiles(workspace_id,phone,name,car_model,plate) values($1,'+201000000001','منى','Kia Rio','أ-ن-ب ١٢٣٤'),($1,'+201000000002','No plate','Fiat','')", [owner]);
  await db.query("insert into public.ranna_ticket_archive(workspace_id,kind,id,data) values($1,'guest',$2,$3)",
    [owner, crypto.randomUUID(), JSON.stringify({ phone: "+201000000001", carModel: "BMW X5", plate: "س م ٧٧", name: "Customer", createdAt: 1 })]);
  await run(files.slice(at));
  const find = async (plate: string, wid = owner) => (await db.query<{ car: Record<string, string> | null }>("select public.ranna_find_plate($1,$2) car", [wid, plate])).rows[0]?.car ?? null;

  await t.test("SQL and TypeScript keys agree", async () => {
    for (const [typed] of [...spellings, ["ػ x-Y_z|1:2,3", ""]]) {
      const { rows } = await db.query<{ key: string }>("select public.ranna_plate_key($1) key", [typed]);
      assert.equal(rows[0].key, plateKey(typed), JSON.stringify(typed));
    }
  });
  await t.test("existing text is untouched and the key is filled in", async () => {
    const { rows } = await db.query("select plate,plate_key from public.ranna_guest_profiles where workspace_id=$1 order by phone", [owner]);
    assert.deepEqual(rows, [{ plate: "أ-ن-ب ١٢٣٤", plate_key: "انب1234" }, { plate: "", plate_key: null }]);
  });
  await t.test("finds the car from the profile, from older visits, and only at this branch", async () => {
    assert.deepEqual(await find("انب1234"), { plate: "أ-ن-ب ١٢٣٤", phone: "+201000000001", name: "منى", carModel: "Kia Rio" });
    assert.deepEqual(await find("س م 77"), { plate: "س م ٧٧", phone: "+201000000001", name: "منى", carModel: "BMW X5" });
    assert.equal(await find("انب1234", other), null);
    assert.equal(await find("انب123"), null);
    assert.equal(await find(" - "), null);
  });
  await t.test("a new check-in keeps the key in step, with or without a mobile", async () => {
    const save = async (command: Command) => {
      const rid = crypto.randomUUID(), next = applyCommand(current, command, rid);
      await db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), rid, owner, command.action, null]);
      current = next; version++;
    };
    await save({ action: "guest.create", name: "Omar", size: 1, phone: "+201000000003", carModel: "Toyota Corolla", plate: "ط ع 901", note: "", reference: "" });
    await save({ action: "guest.create", name: "", size: 1, carModel: "Lada", plate: "ف ق 5", note: "", reference: "" });
    const { rows } = await db.query("select plate_key from public.ranna_guest_profiles where workspace_id=$1 and phone='+201000000003'", [owner]);
    assert.deepEqual(rows, [{ plate_key: "طع901" }]);
    assert.equal((await find("٩٠١ ط ع"))?.name, "Omar");
    assert.deepEqual(await find("فق5"), { plate: "ف ق 5", phone: "", name: "", carModel: "Lada" });
  });
  await t.test("the browser roles cannot call either function", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(db.query("select public.ranna_find_plate($1,'x')", [owner]), /permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    assert.equal((await find("انب1234"))?.name, "منى");
    await db.exec("reset role");
  });
});
