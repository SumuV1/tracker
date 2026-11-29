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

test("posiłek z kolejki offline: ten sam clientId to ten sam wpis, także u drugiego konta osobno", async () => {
  const clientId = "3f2b8c1e-5a7d-4e9b-8c2a-1d0e9f8a7b6c";
  const body = { clientId, day: DAY, name: "Test API — z kolejki", grams: 100, kcal: 200, eatenAt: "08:15" };
  const first = await a("POST", "/meals", body);
  assert.equal(first.status, 201);
  assert.equal(first.data.clientId, clientId);
  // Ponowienie (odpowiedź zgubiona po drodze) z poprawką zrobioną w kolejce.
  const again = await a("POST", "/meals", { ...body, grams: 150, kcal: 300 });
  assert.equal(again.data.id, first.data.id, "bez duplikatu");
  assert.equal(Number(again.data.kcal), 300, "pełny stan z ponowienia");
  const day = (await a("GET", `/meals?day=${DAY}`)).data.filter(m => m.clientId === clientId);
  assert.equal(day.length, 1);
  const other = await b("POST", "/meals", body);
  assert.notEqual(other.data.id, first.data.id, "klucz liczy się w obrębie konta");
  assert.equal((await a("POST", "/meals", { ...body, clientId: "nie-uuid" })).status, 400);
  for (const [who, m] of [[a, first], [b, other]]) assert.equal((await who("DELETE", `/meals/${m.data.id}`)).status, 200);
});

test("wyliczenia BMI z datą: zakresy, zastąpienie tej samej daty, przyszłość to 400, cudze 404", async () => {
  const shift = n => { const d = new Date(DAY + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const base = { heightCm: 170, ageYears: 40, sex: "F", activity: 1 };
  const old = (await b("GET", "/profile/calcs")).data;
  for (const c of old) await b("DELETE", `/profile/calcs/${c.id}`);

  // Liczenie wstecz: miesiąc temu, potem nowsze od 10 dni wstecz.
  const first = await b("POST", "/profile/calcs", { ...base, weightKg: 70, validFrom: shift(-30) });
  assert.equal(first.status, 201);
  assert.equal(first.data.calc.validFrom, shift(-30));
  assert.ok(first.data.calc.tdee > 0 && first.data.calc.bmi > 0);
  const second = await b("POST", "/profile/calcs", { ...base, weightKg: 66, validFrom: shift(-10) });
  assert.deepEqual(second.data.calcs.map(c => c.validFrom), [shift(-30), shift(-10)], "od najstarszego");

  // Ta sama data zastępuje wyliczenie zamiast dopisywać drugie.
  const again = await b("POST", "/profile/calcs", { ...base, weightKg: 65, validFrom: shift(-10) });
  assert.equal(again.status, 201);
  assert.equal(again.data.calcs.length, 2);
  assert.equal(again.data.calcs[1].weightKg, 65);

  // Profil to ostatnie wyliczenie; pomiar trafia na dzień, od którego obowiązuje.
  const prof = (await b("GET", "/profile")).data;
  assert.equal(prof.validFrom, shift(-10));
  assert.equal(prof.weightKg, 65);
  const ms = (await b("GET", "/measurements")).data;
  assert.equal(Number(ms.find(m => m.day === shift(-10))?.weightKg), 65);

  assert.equal((await b("POST", "/profile/calcs", { ...base, weightKg: 65, validFrom: shift(3) })).status, 400, "data z przyszłości");
  assert.equal((await b("POST", "/profile/calcs", { ...base, weightKg: 65, validFrom: "2026-02-30" })).status, 400, "zła data");

  const id = again.data.calcs[1].id;
  assert.equal((await a("DELETE", `/profile/calcs/${id}`)).status, 404, "cudze wyliczenie");
  const del = await b("DELETE", `/profile/calcs/${id}`);
  assert.equal(del.status, 200);
  assert.deepEqual(del.data.calcs.map(c => c.validFrom), [shift(-30)]);
  assert.equal((await b("GET", "/profile")).data.validFrom, shift(-30), "po usunięciu obowiązuje wcześniejsze");
  await b("DELETE", `/profile/calcs/${first.data.calc.id}`);
  assert.equal((await b("GET", "/profile")).data.tdee, null, "bez wyliczeń nie ma limitu");
});

test("produkty wspólne: poprawia admin, zwykłe konto zapisuje własną wersję, danie per konto", async () => {
  const find = async (who, q) => (await who("GET", `/foods?q=${encodeURIComponent(q)}`)).data.items;
  const [off] = await find(a, "OFF-test");
  assert.equal(off?.source, "off", "test-env.sh wgrywa produkt z OFF");
  const [builtin] = (await a("GET", "/foods?limit=500")).data.items.filter(f => f.source === "builtin");

  // Admin (test) poprawia wspólny — widzą to wszyscy; zwykłe konto dostaje 403.
  assert.equal((await a("PATCH", `/foods/${off.id}`, { kcal: 62 })).status, 200);
  assert.equal((await find(b, "OFF-test"))[0].kcal, 62);
  assert.equal((await b("PATCH", `/foods/${off.id}`, { kcal: 999 })).status, 403);
  assert.equal((await b("DELETE", `/foods/${off.id}`)).status, 403);
  assert.equal((await a("PATCH", `/foods/${builtin.id}`, { kcal: 1 })).status, 403, "wbudowanych nie zmienia nikt");

  // Własna wersja: prywatna kopia zasłania oryginał tylko u siebie.
  const copy = await b("POST", `/foods/${off.id}/copy`);
  assert.equal(copy.status, 201);
  assert.equal(copy.data.source, "custom");
  assert.equal(copy.data.copiedFrom, off.id);
  assert.equal((await b("POST", `/foods/${off.id}/copy`)).data.id, copy.data.id, "druga kopia to ta sama");
  assert.equal((await b("PATCH", `/foods/${copy.data.id}`, { kcal: 70 })).status, 200);
  assert.deepEqual((await find(b, "OFF-test")).map(f => [f.id, f.kcal]), [[copy.data.id, 70]]);
  assert.deepEqual((await find(a, "OFF-test")).map(f => [f.id, f.kcal]), [[off.id, 62]]);
  assert.equal((await a("PATCH", `/foods/${copy.data.id}`, { kcal: 1 })).status, 404, "cudza kopia niewidoczna nawet dla admina");

  // „Gotowe danie” na wspólnym produkcie należy do konta.
  assert.equal((await b("PATCH", `/recipes/dish/${builtin.id}`, { isDish: true })).status, 200);
  assert.ok((await b("GET", "/recipes")).data.some(d => d.id === builtin.id));
  assert.ok(!(await a("GET", "/recipes")).data.some(d => d.id === builtin.id));
  await b("PATCH", `/recipes/dish/${builtin.id}`, { isDish: false });

  // Po usunięciu kopii oryginał wraca do katalogu.
  assert.equal((await b("DELETE", `/foods/${copy.data.id}`)).status, 200);
  assert.deepEqual((await find(b, "OFF-test")).map(f => f.id), [off.id]);
  await a("PATCH", `/foods/${off.id}`, { kcal: 61 });
});

test("rola administratora jest w danych sesji", async () => {
  assert.equal((await a("GET", "/auth/me")).data.user.isAdmin, true);
  assert.equal((await b("GET", "/auth/me")).data.user.isAdmin, false);
});

test("widoczne zakładki: zapis na koncie, start przechodzi z ukrytej, ostatniej nie da się ukryć", async () => {
  assert.equal((await b("PUT", "/auth/start-tab", { startTab: "/kalorie" })).status, 200);
  const r = await b("PUT", "/auth/tabs", { hiddenTabs: ["kalorie", "stabilizacja"] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.hiddenTabs, ["stabilizacja", "kalorie"]);
  assert.equal(r.data.startTab, "/nawyki", "start z ukrytych kalorii na pierwszą widoczną");
  const me = (await b("GET", "/auth/me")).data.user;
  assert.deepEqual([me.hiddenTabs, me.startTab], [["stabilizacja", "kalorie"], "/nawyki"], "ustawienie siedzi na koncie");
  assert.deepEqual((await a("GET", "/auth/me")).data.user.hiddenTabs, [], "inne konto bez zmian");
  assert.equal((await b("PUT", "/auth/start-tab", { startTab: "/kalorie" })).status, 400, "start na ukrytej");
  assert.equal((await b("PUT", "/auth/tabs", { hiddenTabs: ["stabilizacja", "nawyki", "kalorie", "miesnie"] })).status, 400);
  assert.equal((await b("PUT", "/auth/tabs", { hiddenTabs: ["nie-ma"] })).status, 400);
  assert.equal((await b("PUT", "/auth/tabs", { hiddenTabs: [] })).status, 200);
  assert.equal((await b("PUT", "/auth/start-tab", { startTab: null })).status, 200);
});
