// Kolejka zapisów offline (frontend/src/lib/outbox.js): brak sieci nie gubi
// odhaczeń, nowszy stan zastępuje starszy, błędy serwera są rozróżniane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createOutbox, overlayLogs, overlayPlanLog, overlayMeals, overlayTotals, newClientId } from "../../frontend/src/lib/outbox.js";

const memStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m }; };
// Zegar, którego timery odpalamy ręcznie — testy nie czekają na ponowienia.
const manualTimers = () => { let fns = []; return { setTimeout: fn => (fns.push(fn), fns.length), clearTimeout: () => { fns = []; }, fire: () => { const f = fns; fns = []; f.forEach(x => x()); }, get count() { return fns.length; } }; };
const httpError = status => Object.assign(new Error(`HTTP ${status}`), { status });
const offline = () => new TypeError("Failed to fetch");

test("wysyła od razu, gdy sieć jest", async () => {
  const sent = [];
  const ob = createOutbox({ send: async (...a) => { sent.push(a); }, storage: memStorage(), timers: manualTimers() });
  await ob.start(1);
  await ob.put("log:5_2026-11-18", "PUT", "/habits/5/logs/2026-11-18");
  assert.deepEqual(sent, [["PUT", "/habits/5/logs/2026-11-18", null]]);
  assert.equal(ob.state().pending, 0);
});

test("bez sieci zapis czeka w localStorage i przeżywa przeładowanie", async () => {
  const storage = memStorage(), timers = manualTimers();
  const ob = createOutbox({ send: async () => { throw offline(); }, storage, timers });
  await ob.start(7);
  await ob.put("log:1_2026-11-18", "PUT", "/habits/1/logs/2026-11-18");
  assert.equal(ob.state().pending, 1);
  assert.equal(ob.state().offline, true);
  assert.equal(timers.count, 1, "zaplanowane ponowienie");

  // „Przeładowanie strony”: nowa kolejka czyta to samo localStorage.
  const sent = [];
  const ob2 = createOutbox({ send: async (...a) => { sent.push(a); }, storage, timers: manualTimers() });
  await ob2.start(7);
  assert.deepEqual(sent, [["PUT", "/habits/1/logs/2026-11-18", null]]);
  assert.equal(storage.getItem("sledzik:outbox:7"), null, "po wysłaniu kolejka znika z localStorage");
});

test("nowszy stan tego samego zasobu zastępuje starszy", async () => {
  let net = false; const sent = [];
  const ob = createOutbox({ send: async (...a) => { if (!net) throw offline(); sent.push(a); }, storage: memStorage(), timers: manualTimers() });
  await ob.start(1);
  await ob.put("log:1_d", "PUT", "/habits/1/logs/d");
  await ob.put("log:1_d", "DELETE", "/habits/1/logs/d");
  await ob.put("log:2_d", "PUT", "/habits/2/logs/d");
  assert.equal(ob.pending().length, 2);
  net = true; await ob.flush();
  assert.deepEqual(sent.map(s => s[0] + " " + s[1]), ["DELETE /habits/1/logs/d", "PUT /habits/2/logs/d"]);
});

test("zmiana w trakcie wysyłki tego samego klucza nie ginie", async () => {
  const sent = []; let release;
  const ob = createOutbox({
    send: (m, p) => { sent.push(m); return sent.length === 1 ? new Promise(r => { release = r; }) : Promise.resolve(); },
    storage: memStorage(), timers: manualTimers(),
  });
  await ob.start(1);
  const first = ob.put("log:1_d", "PUT", "/habits/1/logs/d");
  ob.put("log:1_d", "DELETE", "/habits/1/logs/d");   // tapnięcie, gdy PUT jeszcze leci
  release(); await first;
  assert.deepEqual(sent, ["PUT", "DELETE"]);
  assert.equal(ob.state().pending, 0);
});

test("4xx wyrzuca wpis i zgłasza błąd, kolejka idzie dalej", async () => {
  const dropped = [], sent = [];
  const ob = createOutbox({ send: async (m, p) => { if (p.includes("/9/")) throw httpError(404); sent.push(p); }, storage: memStorage(), timers: manualTimers() });
  await ob.start(1, { dropped: (e, entry) => dropped.push([e.status, entry.key]) });
  await ob.put("log:9_d", "PUT", "/habits/9/logs/d");
  await ob.put("log:1_d", "PUT", "/habits/1/logs/d");
  assert.deepEqual(dropped, [[404, "log:9_d"]]);
  assert.deepEqual(sent, ["/habits/1/logs/d"]);
  assert.equal(ob.state().pending, 0);
});

test("5xx traktuje jak chwilowy brak sieci i ponawia", async () => {
  let fail = true; const timers = manualTimers();
  const ob = createOutbox({ send: async () => { if (fail) throw httpError(502); }, storage: memStorage(), timers });
  await ob.start(1);
  await ob.put("log:1_d", "PUT", "/x");
  assert.equal(ob.state().pending, 1);
  fail = false; timers.fire(); await ob.flush();
  assert.equal(ob.state().pending, 0);
  assert.equal(ob.state().offline, false);
});

test("401 zatrzymuje kolejkę do ponownego zalogowania, nic nie wyrzuca", async () => {
  const storage = memStorage(); let auth = 0;
  const ob = createOutbox({ send: async () => { throw httpError(401); }, storage, timers: manualTimers() });
  await ob.start(3, { auth: () => auth++ });
  await ob.put("log:1_d", "PUT", "/x");
  assert.equal(auth, 1);
  assert.equal(ob.state().blocked, true);
  assert.equal(ob.state().pending, 1);
  ob.start(null);                                      // wylogowanie
  assert.ok(storage.getItem("sledzik:outbox:3"), "kolejka konta 3 czeka w localStorage");
});

test("kolejki kont są rozdzielone", async () => {
  const storage = memStorage();
  const ob = createOutbox({ send: async () => { throw offline(); }, storage, timers: manualTimers() });
  await ob.start(1); await ob.put("log:1_d", "PUT", "/a");
  await ob.start(2);
  assert.equal(ob.state().pending, 0);
  await ob.start(1);
  assert.equal(ob.state().pending, 1);
});

test("overlayLogs nakłada czekające odhaczenia i odznaczenia", () => {
  const map = { "1_2026-11-17": true, "2_2026-11-18": true };
  const pending = [
    { key: "log:1_2026-11-18", method: "PUT" },
    { key: "log:2_2026-11-18", method: "DELETE" },
    { key: "plan:x", method: "POST", body: {} },
  ];
  assert.deepEqual(overlayLogs(map, pending), { "1_2026-11-17": true, "1_2026-11-18": true });
  assert.deepEqual(map, { "1_2026-11-17": true, "2_2026-11-18": true }, "wejście bez zmian");
});

test("overlayPlanLog bierze tylko wpisy z danego dnia", () => {
  const keyOf = (p, k, d, i) => `${p}|${k}|${d}|${i}`;
  const map = { "2|ex|mon|0": { done: true, maxLoad: 60 } };
  const b = (i, date, done, maxLoad) => ({ key: `plan:${i}`, method: "POST", body: { planId: 2, kind: "ex", dayKey: "mon", exIndex: i, date, done, maxLoad } });
  const out = overlayPlanLog(map, [b(0, "2026-11-18", false, null), b(1, "2026-11-18", true, 62.5), b(2, "2026-11-17", true, 10)], "2026-11-18", keyOf);
  assert.equal(out["2|ex|mon|0"], undefined, "odznaczone bez ciężaru znika");
  assert.equal(out["2|ex|mon|1"].maxLoad, 62.5);
  assert.equal(out["2|ex|mon|2"], undefined, "wpis z innego dnia pominięty");
});

const meal = (clientId, day, kcal, extra = {}) => ({ key: `meal:${clientId}`, method: "POST", path: "/meals", body: { clientId, day, name: "Ryż", grams: 100, kcal, ...extra } });

test("posiłek z kolejki: zgłasza wysłanie, a usunięty przed wysłaniem nie idzie wcale", async () => {
  let net = false; const sent = [], done = [];
  const timers = manualTimers();
  const ob = createOutbox({ send: async (...a) => { if (!net) throw offline(); sent.push(a); }, storage: memStorage(), timers });
  await ob.start(1, { sent: e => done.push(e.key) });
  const a = meal("a", "2026-11-26", 300), b = meal("b", "2026-11-26", 120);
  await ob.put(a.key, a.method, a.path, a.body);
  await ob.put(b.key, b.method, b.path, b.body);
  ob.remove("meal:a");
  assert.deepEqual(ob.pending().map(e => e.key), ["meal:b"]);
  net = true; await ob.flush();
  assert.deepEqual(sent.map(x => x[2].clientId), ["b"]);
  assert.deepEqual(done, ["meal:b"]);
});

test("overlayMeals dokłada posiłki z kolejki danego dnia bez dublowania tych, które serwer już ma", () => {
  const server = [{ id: 10, day: "2026-11-26", kcal: 200, clientId: "x" }, { id: 11, day: "2026-11-26", kcal: 50, clientId: null }];
  const pending = [meal("x", "2026-11-26", 200), meal("y", "2026-11-26", 90), meal("z", "2026-11-25", 400),
    { key: "log:1_2026-11-26", method: "PUT", path: "/habits/1/logs/2026-11-26", body: null }];
  const out = overlayMeals(server, pending, "2026-11-26");
  assert.deepEqual(out.map(e => e.id), [10, 11, "p:y"]);
  assert.equal(out[2].pending, true);
  // Ponowne nałożenie (po zmianie w kolejce) zastępuje stare wpisy z kolejki.
  assert.deepEqual(overlayMeals(out, [meal("y", "2026-11-26", 45)], "2026-11-26").map(e => [e.id, e.kcal]), [[10, 200], [11, 50], ["p:y", 45]]);
});

test("overlayTotals dolicza kolejkę do sum z serwera", () => {
  assert.deepEqual(overlayTotals({ "2026-11-26": 1000 }, [meal("y", "2026-11-26", 90.4), meal("z", "2026-11-25", 400)]),
    { "2026-11-26": 1090, "2026-11-25": 400 });
});

test("newClientId daje UUID v4 także bez crypto.randomUUID", () => {
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newClientId(), re);
  assert.match(newClientId({ getRandomValues: a => a.fill(255) }), re);
});
