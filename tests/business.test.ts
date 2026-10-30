import { test } from "node:test";
import assert from "node:assert/strict";
import { initialBusinessType, ownerBusinessTypeSchema } from "../lib/business.ts";
import { canCommand, emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Command } from "../lib/model.ts";

test("vehicle business preferences provision an empty workspace with waiting enabled", () => {
  for (const type of ownerBusinessTypeSchema.options) {
    const s = emptyWorkspace(type);
    assert.equal(s.business.type, type);
    assert.equal(s.business.waitlist, true);
    assert.equal(s.business.configured, false);
    assert.equal(s.business.loyalty, false);
    assert.equal(s.tickets.length + s.guests.length + s.members.length, 0);
  }
  for (const value of [undefined, null, "owner", "cafe", { role: "owner" }]) {
    assert.equal(initialBusinessType(value), "generic");
    assert.equal(emptyWorkspace(value).business.waitlist, false);
  }
});

test("owner settings validate business types and preserve the type for older clients", () => {
  const s = emptyWorkspace("car_wash");
  const command: Command = { action: "business.update", ...s.business, type: "car_detailing" };
  const updated = applyCommand(s, command, crypto.randomUUID());
  assert.equal(updated.business.type, "car_detailing");
  assert.equal(updated.business.configured, true);
  const { type, ...olderBusiness } = updated.business;
  assert.equal(applyCommand(updated, { action: "business.update", ...olderBusiness }, crypto.randomUUID()).business.type, type);
  assert.throws(() => applyCommand(s, { ...command, type: "unrecognized" } as unknown as Command, crypto.randomUUID()));
  assert.equal(canCommand("owner", command), true);
  for (const role of ["cashier", "counter", "display"] as const) assert.equal(canCommand(role, command), false);
});
