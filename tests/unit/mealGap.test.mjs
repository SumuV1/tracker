// Reguła odstępu między posiłkami (frontend/src/lib/mealGap.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mealsOf, earlyIds, checkTime, fmtGap, fmtMin, MEAL_GAP_MIN } from "../../frontend/src/lib/mealGap.js";

const e = (id, eatenAt, kcal = 100) => ({ id, eatenAt, kcal });

test("wpisy do 30 min od siebie to jeden posiłek", () => {
  const meals = mealsOf([e(1, "07:40"), e(2, "07:55"), e(3, "08:20"), e(4, "13:10")]);
  assert.equal(meals.length, 2);
  assert.deepEqual(meals[0].entries.map(x => x.id), [1, 2, 3]);
  assert.equal(meals[0].kcal, 300);
  assert.equal(meals[1].gap, 13 * 60 + 10 - (8 * 60 + 20));
});

test("wpisy bez godziny nie tworzą posiłków, kolejność wejścia bez znaczenia", () => {
  const meals = mealsOf([e(1, "13:10"), e(2, null), e(3, "07:40")]);
  assert.deepEqual(meals.map(m => m.entries[0].id), [3, 1]);
});

test("posiłek po mniej niż 3 h jest za wcześnie", () => {
  const meals = mealsOf([e(1, "07:30"), e(2, "10:00"), e(3, "13:00")]);
  assert.deepEqual(meals.map(m => m.early), [false, true, false]);
  assert.deepEqual([...earlyIds(meals)], [2]);
});

test("checkTime: same / early / tight / ok", () => {
  const meals = mealsOf([e(1, "07:30"), e(2, "13:00")]);
  assert.equal(checkTime(meals, "07:50").kind, "same");
  const early = checkTime(meals, "08:30");
  assert.equal(early.kind, "early");
  assert.equal(fmtMin(early.ok), "10:30");
  assert.equal(checkTime(meals, "11:00").kind, "tight");
  const ok = checkTime(meals, "16:00");
  assert.equal(ok.kind, "ok");
  assert.equal(ok.gap, MEAL_GAP_MIN);
  assert.equal(checkTime(mealsOf([]), "08:00").prev, null, "pierwszy posiłek dnia");
  assert.equal(checkTime(meals, ""), null);
});

test("formatowanie przerw", () => {
  assert.equal(fmtGap(56), "56 min");
  assert.equal(fmtGap(180), "3 h");
  assert.equal(fmtGap(195), "3 h 15 min");
});
