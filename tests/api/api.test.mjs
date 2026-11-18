// Testy API na żywym serwerze z bazą — uruchamia je `scripts/test.sh --full`
// na izolowanym środowisku (scripts/test-env.sh), nigdy na produkcji.
// TEST_URL (domyślnie http://127.0.0.1:3199), konta test/testtest12
// i test2/testtest12 zakłada test-env.sh.
import { test, before } from "node:test";
import assert from "node:assert/strict";

const BASE = (process.env.TEST_URL || "http://127.0.0.1:3199") + "/api";
const DAY = new Date().toISOString().slice(0, 10);

// Ciasteczko sesji jest `Secure`, a test chodzi po http — przenosimy je ręcznie.
async function login(user, password = "testtest12") {
  const r = await fetch(`${BASE}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: user, password }) });
  assert.equal(r.status, 200, `logowanie ${user}`);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  return async (method, path, body) => {
    const res = await fetch(BASE + path, { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let data = null; try { data = await res.json(); } catch { /* bez ciała */ }
    return { status: res.status, data };
  };
}

let a, b, habit;
before(async () => {
  a = await login("test");
  b = await login("test2");
  habit = (await a("POST", "/habits", { name: "Test API — nawyk", category: "Zdrowie" })).data;
});

test("bez sesji API odpowiada 401, złe hasło też 401", async () => {
  assert.equal((await fetch(`${BASE}/auth/me`)).status, 401);
  assert.equal((await fetch(`${BASE}/habits`)).status, 401);
  const r = await fetch(`${BASE}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ login: "test", password: "zle-haslo-123" }) });
  assert.equal(r.status, 401);
});

test("nieznana trasa API to 404 z JSON-em, nie strona aplikacji", async () => {
  const r = await a("GET", "/nie-ma-takiej");
  assert.equal(r.status, 404);
  assert.ok(r.data?.error);
});

// Kolejka offline (outbox.js) może wysłać ten sam stan dwa razy — serwer
// musi to znieść bez błędu i bez dublowania.
test("odhaczenie jest idempotentne w obie strony", async () => {
  for (let i = 0; i < 2; i++) assert.equal((await a("PUT", `/habits/${habit.id}/logs/${DAY}`)).status, 200);
  let logs = (await a("GET", `/habits/logs?from=${DAY}&to=${DAY}`)).data.filter(l => l.habitId === habit.id);
  assert.equal(logs.length, 1);
  for (let i = 0; i < 2; i++) assert.equal((await a("DELETE", `/habits/${habit.id}/logs/${DAY}`)).status, 200);
  logs = (await a("GET", `/habits/logs?from=${DAY}&to=${DAY}`)).data.filter(l => l.habitId === habit.id);
  assert.equal(logs.length, 0);
});

test("cudzy nawyk: 404 przy odhaczaniu, brak w liście", async () => {
  assert.equal((await b("PUT", `/habits/${habit.id}/logs/${DAY}`)).status, 404);
  assert.ok(!(await b("GET", "/habits")).data.some(h => h.id === habit.id));
});

test("zły format daty odhaczenia to 400", async () => {
  assert.equal((await a("PUT", `/habits/${habit.id}/logs/2026-13-45`)).status, 400);
});

test("dziennik planu: pełny stan pozycji, powtórka bez zmian, pusty stan kasuje", async () => {
  const plans = (await a("GET", "/plans")).data;
  assert.ok(plans.length, "test-env.sh wgrywa plan");
  const body = { planId: plans[0].id, dayKey: "mon", kind: "ex", exIndex: 0, exName: "Test API", date: DAY, done: true, maxLoad: 62.5 };
  const mine = r => r.planId === body.planId && r.dayKey === "mon" && r.kind === "ex" && r.exIndex === 0;
  for (let i = 0; i < 2; i++) assert.equal((await a("POST", "/plans/log", body)).status, 200);
  let log = (await a("GET", `/plans/log?date=${DAY}`)).data.today.filter(mine);
  assert.equal(log.length, 1);
  assert.equal(Number(log[0].maxLoad), 62.5);
  assert.equal((await a("POST", "/plans/log", { ...body, done: false, maxLoad: null })).status, 200);
  log = (await a("GET", `/plans/log?date=${DAY}`)).data.today.filter(mine);
  assert.equal(log.length, 0);
  assert.equal((await b("POST", "/plans/log", body)).status, 404, "cudzy plan");
});

test("posiłek z godziną: zapis, zmiana godziny, pusta zmiana to 400", async () => {
  const m = await a("POST", "/meals", { day: DAY, name: "Test API — posiłek", grams: 100, kcal: 200, eatenAt: "12:30" });
  assert.equal(m.status, 201);
  assert.equal(m.data.eatenAt, "12:30");
  const p = await a("PATCH", `/meals/${m.data.id}`, { eatenAt: "15:45" });
  assert.equal(p.status, 200);
  assert.equal(p.data.eatenAt, "15:45");
  assert.equal((await a("PATCH", `/meals/${m.data.id}`, {})).status, 400);
  assert.equal((await b("PATCH", `/meals/${m.data.id}`, { eatenAt: "10:00" })).status, 404, "cudzy wpis");
  assert.equal((await a("DELETE", `/meals/${m.data.id}`)).status, 200);
});
