// Walidacja planów treningowych (shared/planSchema.mjs) — wspólna dla
// formularza, importu pliku i serwera.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validatePlan, emptyPlan, DAY_KEYS } from "../../shared/planSchema.mjs";

test("dołączone plany przechodzą walidację", () => {
  const dir = new URL("../../shared/plans/", import.meta.url);
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
  assert.ok(files.length > 0);
  for (const f of files) {
    const { errors, plan } = validatePlan(JSON.parse(fs.readFileSync(new URL(f, dir))));
    assert.deepEqual(errors, [], f);
    assert.ok(plan, f);
  }
});

test("pusty szkielet ma siedem dni", () => {
  assert.deepEqual(Object.keys(emptyPlan().days), DAY_KEYS);
});

test("nie-obiekt i zły format są odrzucane", () => {
  assert.ok(validatePlan(null).errors.length);
  assert.ok(validatePlan([]).errors.length);
  assert.ok(validatePlan({ ...emptyPlan(), format: "inny/9" }).errors.length);
});
