// Zakresy dat wyliczeń BMI: który limit obowiązuje danego dnia i co zrobi
// nowe wyliczenie od wybranej daty.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcFor, withRanges, previewFrom, dayLevel } from "../../frontend/src/lib/calcRanges.js";

const calcs = [
  { id: 1, validFrom: "2026-09-01", tdee: 2400 },
  { id: 2, validFrom: "2026-10-15", tdee: 2200 },
  { id: 3, validFrom: "2026-11-20", tdee: 2100 },
];

test("calcFor: dzień przed pierwszym bez limitu, potem wyliczenie w mocy", () => {
  assert.equal(calcFor(calcs, "2026-08-31"), null);
  assert.equal(calcFor(calcs, "2026-09-01").id, 1);
  assert.equal(calcFor(calcs, "2026-10-14").id, 1);
  assert.equal(calcFor(calcs, "2026-10-15").id, 2);
  assert.equal(calcFor(calcs, "2027-01-01").id, 3);
  assert.equal(calcFor([], "2026-10-15"), null);
});

test("withRanges: koniec zakresu to dzień przed następnym, także przez granicę miesiąca i roku", () => {
  assert.deepEqual(withRanges(calcs).map(c => c.validTo), ["2026-10-14", "2026-11-19", null]);
  assert.deepEqual(withRanges([{ validFrom: "2026-03-01" }, { validFrom: "2027-01-01" }]).map(c => c.validTo).slice(0, 1), ["2026-12-31"]);
  assert.equal(withRanges([{ validFrom: "2024-02-01" }, { validFrom: "2024-03-01" }])[0].validTo, "2024-02-29", "rok przestępny");
});

test("previewFrom: pierwsze, zastąpienie tej samej daty, wstawienie między dwa", () => {
  assert.equal(previewFrom([], "2026-11-25").first, true);
  const same = previewFrom(calcs, "2026-10-15");
  assert.equal(same.replaces.id, 2);
  assert.equal(same.after, null);
  assert.equal(same.until, "2026-11-19");
  const between = previewFrom(calcs, "2026-10-01");
  assert.equal(between.replaces, null);
  assert.equal(between.after.id, 1);
  assert.equal(between.until, "2026-10-14");
  const before = previewFrom(calcs, "2026-08-01");
  assert.equal(before.after, null, "przed pierwszym nic nie zastępuje");
  assert.equal(before.until, "2026-08-31");
  assert.equal(previewFrom(calcs, "2026-11-25").until, null, "po ostatnim — bez końca");
});

test("dayLevel: progi procentu od limitu dnia, bez limitu osobny stan", () => {
  assert.equal(dayLevel(0, 2000).key, "empty");
  assert.equal(dayLevel(1500, null).key, "nolimit");
  assert.equal(dayLevel(1000, 2000).key, "lt50");
  assert.equal(dayLevel(1700, 2000).key, "lt85");
  assert.equal(dayLevel(2000, 2000).key, "lt100");
  assert.equal(dayLevel(2400, 2000).key, "lt120");
  assert.equal(dayLevel(2401, 2000).key, "over");
  // Ten sam dzień, inny limit — inny kolor.
  assert.notEqual(dayLevel(2300, 2400).key, dayLevel(2300, 2100).key);
});
