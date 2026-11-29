// Codzienne przepływy w prawdziwym Chrome na telefonie (390 px, dotyk):
// odhaczenie nawyku, posiłek w dwóch krokach, ćwiczenie z ciężarem
// i praca bez sieci. Uruchamia `scripts/test.sh --full` na środowisku
// z scripts/test-env.sh; Chrome w kontenerze na porcie CHROME_PORT.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const puppeteer = require("puppeteer-core");

const URL_ = process.env.TEST_URL || "http://127.0.0.1:3199";
const APP = process.env.TEST_APP_CONTAINER || "sledzik-test-app";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let browser, page;
const errors = [];

const clickText = (sel, re) => page.evaluate((sel, src) => {
  const el = [...document.querySelectorAll(sel)].find(x => new RegExp(src).test(x.textContent.trim()));
  if (el) el.click(); return !!el;
}, sel, re.source);
const text = () => page.evaluate(() => document.body.innerText);
const go = async path => { await page.goto(URL_ + path, { waitUntil: "networkidle0" }); await sleep(600); };
const habitCount = async () => +((await text()).match(/(\d+)\/\d+\s*\n?\s*dziś/) || [])[1];
async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(200); }
  return false;
}
async function openFinance() {
  await page.evaluate(() => [...document.querySelectorAll("[aria-expanded=false]")].find(x => /Finanse/.test(x.textContent))?.click());
  await sleep(500);
}

before(async () => {
  browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${process.env.CHROME_PORT || 9233}` });
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  page.on("pageerror", e => errors.push(e.message));
  await go("/");
  await page.type("input[autocomplete=username]", "test");
  await page.type("input[type=password]", "testtest12");
  await page.keyboard.press("Enter");
  assert.ok(await waitFor(async () => /Stabil/.test(await text())), "logowanie");
});
after(async () => { await page?.close(); await browser?.disconnect(); });

test("odhaczenie nawyku zostaje po przeładowaniu", async () => {
  await go("/nawyki");
  const before = await habitCount();
  await openFinance();
  assert.ok(await page.evaluate(() => { const b = document.querySelector("button[aria-label=Odhacz]"); b?.click(); return !!b; }));
  assert.ok(await waitFor(async () => (await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith("sledzik:outbox:"))) || "[]").length)) === 0));
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.equal(await habitCount(), before + 1);
});

test("posiłek: najpierw godzina, potem produkty, kilka bez zamykania okna", async () => {
  await go("/kalorie/licznik");
  const n = async () => +((await text()).match(/(\d+) produkt/) || [])[1];
  const before = await n();
  assert.ok(await clickText("button", /Dodaj posiłek/));
  await sleep(400);
  assert.ok(await page.$("[role=dialog] input[type=time]"), "krok 1: godzina");
  assert.ok(await clickText("[role=dialog] button", /Dalej/));
  await sleep(500);
  const s = await page.$("[role=dialog] input[placeholder*='zukaj produktu']");
  for (const q of ["ryż", "jogurt"]) {
    await s.click({ clickCount: 3 }); await s.type(q); await sleep(800);
    assert.ok(await page.evaluate(() => { const r = document.querySelector("[role=dialog] div[aria-pressed]"); r?.click(); return !!r; }), `produkt „${q}”`);
    await sleep(300);
    assert.ok(await clickText("[role=dialog] button", /Dodaj do posiłku/));
    await sleep(900);
  }
  assert.match(await text(), /W tym posiłku/);
  assert.ok(await clickText("[role=dialog] button", /Gotowe/));
  await sleep(500);
  assert.equal(await page.$("[role=dialog]"), null, "okno zamknięte");
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.equal(await n(), before + 2);
});

test("ćwiczenie z planu: odhaczenie i ciężar zostają po przeładowaniu", async () => {
  const openDay = async () => { await go("/miesnie"); await clickText("button", /^✓? ?Tyler Durden/); await sleep(400); await clickText("button", /^PON/); await sleep(600); };
  await openDay();
  const cb = await page.$("button[role=checkbox][aria-checked=false]");
  const label = await cb.evaluate(e => e.getAttribute("aria-label"));
  await cb.tap(); await sleep(500);
  const inp = await page.$("input[aria-label*='obciążenie']");
  await inp.click({ clickCount: 3 }); await inp.type("62,5"); await page.keyboard.press("Enter");
  await page.evaluate(() => document.activeElement.blur()); await sleep(1200);
  await openDay();
  const st = await page.evaluate(l => ({
    checked: document.querySelector(`button[aria-label="${l}"]`)?.getAttribute("aria-checked"),
    load: document.querySelector("input[aria-label*='obciążenie']")?.value,
  }), label);
  assert.deepEqual(st, { checked: "true", load: "62,5" });
});

// Pole kontrolowane przez Reacta: wartość przez natywny setter + zdarzenie input.
const setValue = (sel, v) => page.$eval(sel, (el, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}, v);
const dialogText = () => page.evaluate(() => document.querySelector("[role=dialog]")?.innerText || "");

test("edycja zapisanego posiłku: godzina, gramatura, usunięcie, dopisanie", async () => {
  await go("/kalorie/licznik");
  // test-env.sh: śniadanie 07:30 (owsianka) + 07:40 (kawa) to jeden posiłek.
  assert.ok(await page.evaluate(() => { const b = document.querySelector("button[aria-label^='Posiłek o 07:30']"); b?.click(); return !!b; }), "posiłek 07:30 na pasku");
  await sleep(400);
  assert.match(await dialogText(), /Kawa z mlekiem/);
  await setValue("#meal-edit-time", "08:00"); await sleep(200);
  assert.ok(await clickText("[role=dialog] button", /Zmień (godzinę|mimo to)/));
  assert.ok(await waitFor(async () => /Posiłek o 08:00/.test(await dialogText())), "nagłówek z nową godziną");

  const kawa = "[role=dialog] input[aria-label='Kawa z mlekiem — gramatura']";
  await setValue(kawa, "300"); await sleep(200);
  assert.ok(await page.evaluate(() => { const b = document.querySelector("[role=dialog] button[aria-label='Zapisz gramaturę']"); b?.click(); return !!b; }));
  assert.ok(await waitFor(async () => /72 kcal/.test(await dialogText())), "kcal przeliczone przez serwer (60 × 300/250)");

  assert.ok(await page.evaluate(() => { const b = document.querySelector("[role=dialog] button[aria-label='Usuń Kawa z mlekiem z posiłku']"); b?.click(); return !!b; }));
  await sleep(200);
  assert.ok(await clickText("[role=dialog] button", /^Na pewno\?$/));
  assert.ok(await waitFor(async () => !/Kawa z mlekiem/.test(await dialogText())), "kawa usunięta");

  assert.ok(await clickText("[role=dialog] button", /Dodaj produkt do tego posiłku/));
  await sleep(500);
  const add = await dialogText();
  assert.match(add, /Posiłek o 08:00/, "dopisywanie od razu z godziną posiłku");
  assert.match(add, /W tym posiłku[\s\S]*Owsianka/, "lista z dotychczasowym składem");
  await page.evaluate(() => document.querySelector("[role=dialog] button[aria-label=Zamknij]")?.click());
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.ok(await page.$("button[aria-label^='Posiłek o 08:00']"), "po przeładowaniu posiłek jest o 08:00");
  assert.equal(await page.$("button[aria-label^='Posiłek o 07:30']"), null);
});

test("bez sieci: aplikacja się otwiera, odhaczenie czeka i dochodzi po powrocie sieci", async () => {
  await go("/nawyki");
  assert.ok(await waitFor(() => page.evaluate(() => !!navigator.serviceWorker?.controller)), "service worker przejął stronę");
  const before = await habitCount();
  // Prawdziwy brak serwera (także dla service workera) + brak sieci w karcie.
  execFileSync("podman", ["stop", "-t", "2", APP]);
  await page.setOfflineMode(true);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.ok(await waitFor(async () => Number.isFinite(await habitCount())), "widok z kopii offline");
    assert.match(await text(), /Brak połączenia/);
    await openFinance();
    // Finanse mają jeden nawyk; pierwszy test go odhaczył — tu odznaczamy.
    assert.ok(await page.evaluate(() => { const b = document.querySelector("button[aria-label=Odznacz]"); b?.click(); return !!b; }));
    assert.ok(await waitFor(async () => /Zmiany czekające na wysłanie: 1/.test(await text())));
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.ok(await waitFor(async () => (await habitCount()) === before - 1), "zmiana zostaje po przeładowaniu bez sieci");
  } finally {
    execFileSync("podman", ["start", APP]);
    for (let i = 0; i < 30; i++) { try { if ((await fetch(URL_)).ok) break; } catch { /* jeszcze wstaje */ } await sleep(500); }
    await page.setOfflineMode(false);
  }
  assert.ok(await waitFor(async () => !/Brak połączenia/.test(await text()), 15000), "baner znika po wysłaniu");
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.equal(await habitCount(), before - 1, "serwer ma zmianę zrobioną offline");
});

// Telefon „w sieci”, ale serwer milczy (Tailscale rozłączony, wdrożenie) —
// dokładnie wtedy przeglądarka zgłaszała gołe „Failed to fetch” i posiłek
// przepadał. Teraz czeka w kolejce, widać go na liście i dochodzi sam.
test("posiłek, gdy serwer nie odpowiada: czeka w kolejce i dochodzi raz", async () => {
  await go("/kalorie/licznik");
  assert.ok(await waitFor(() => page.evaluate(() => !!navigator.serviceWorker?.controller)), "service worker przejął stronę");
  // Ryż jest już w tym dniu (test wyżej), więc liczymy wpisy, nie produkty.
  const n = async () => { const t = await text(); return +((t.match(/· (\d+) wpis/) || t.match(/(\d+) produkt/) || [])[1]); };
  const before = await n();
  execFileSync("podman", ["stop", "-t", "2", APP]);
  try {
    assert.ok(await clickText("button", /Dodaj posiłek/)); await sleep(400);
    assert.ok(await clickText("[role=dialog] button", /Dalej/)); await sleep(500);
    const s = await page.$("[role=dialog] input[placeholder*='zukaj produktu']");
    await s.type("ryż"); await sleep(800);
    assert.ok(await page.evaluate(() => { const r = document.querySelector("[role=dialog] div[aria-pressed]"); r?.click(); return !!r; }), "produkt z listy offline");
    await sleep(300);
    assert.ok(await clickText("[role=dialog] button", /Dodaj do posiłku/));
    assert.ok(await waitFor(async () => /W tym posiłku/.test(await text()), 15000), "wpis na liście posiłku");
    const t = await text();
    assert.doesNotMatch(t, /Failed to fetch/);
    assert.match(t, /Zmiany czekające na wysłanie: 1/);
    assert.ok(await clickText("[role=dialog] button", /Gotowe/)); await sleep(500);
    assert.match(await text(), /czeka na wysłanie/, "oznaczony na liście dnia");
    assert.equal(await n(), before + 1, "już liczy się w dniu");
  } finally {
    execFileSync("podman", ["start", APP]);
    for (let i = 0; i < 30; i++) { try { if ((await fetch(URL_)).ok) break; } catch { /* jeszcze wstaje */ } await sleep(500); }
  }
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  assert.ok(await waitFor(async () => !/czeka na wysłanie/.test(await text()), 20000), "doszedł po powrocie serwera");
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.equal(await n(), before + 1, "serwer ma posiłek dokładnie raz");
});

test("BMI z datą: kalendarz liczy procent od limitu z dnia, nowe wyliczenie wstecz i usunięcie", async () => {
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
  const pl = s => s.split("-").reverse().join(".");
  const cell = d => page.$eval(`[title^="${pl(d)}:"]`, el => el.title).catch(() => null);
  const limitIn = t => +(t?.match(/ z (\d+) kcal/) || [])[1];

  // Seed: wyliczenie sprzed 60 dni i nowsze od 7 dni — dni z obu stron
  // granicy mają w kalendarzu różne limity.
  await go("/kalorie/licznik");
  assert.ok(await waitFor(async () => !!(await cell(iso(-1)))), "kratka wczoraj");
  const recent = limitIn(await cell(iso(-1))), older = limitIn(await cell(iso(-10)));
  assert.ok(recent > 0 && older > 0, `limity: ${recent} / ${older}`);
  assert.notEqual(recent, older, "dzień sprzed nowego wyliczenia ma stary limit");

  await go("/kalorie/profil");
  const rows = () => page.$$eval("[role=list] [role=listitem]", r => r.length);
  assert.equal(await rows(), 2);
  // Nowe wyliczenie od 10 dni wstecz, z inną aktywnością: zmienia limit
  // dnia sprzed 10 dni, a wczoraj zostaje pod wyliczeniem od 7 dni.
  await page.$eval("#calc-from", (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, iso(-10));
  assert.ok(await waitFor(async () => /Dni wcześniejsze zostają przy starym limicie/.test(await text())), "podpowiedź pod datą");
  await page.evaluate(() => { const s = [...document.querySelectorAll("select")].find(x => [...x.options].some(o => o.value === "4")); s.value = "4"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  assert.ok(await clickText("button", /^Oblicz BMI i zapotrzebowanie$/));
  assert.ok(await waitFor(async () => (await rows()) === 3), "trzecie wyliczenie na liście");

  await go("/kalorie/licznik");
  assert.ok(await waitFor(async () => !!(await cell(iso(-10)))));
  assert.ok(limitIn(await cell(iso(-10))) > older, "dzień sprzed 10 dni pod nowym, wyższym limitem");
  assert.equal(limitIn(await cell(iso(-1))), recent, "wczoraj bez zmian");
  assert.equal(limitIn(await cell(iso(-12))), older, "wcześniej bez zmian");

  // Usunięcie przywraca poprzedni limit.
  await go("/kalorie/profil");
  const label = `Usuń wyliczenie od ${pl(iso(-10))}`;
  await page.click(`button[aria-label="${label}"]`); await sleep(200);
  assert.ok(await clickText("[role=list] button", /^Na pewno\?$/), "potwierdzenie usunięcia");
  assert.ok(await waitFor(async () => (await rows()) === 2), "usunięte");
  await go("/kalorie/licznik");
  assert.ok(await waitFor(async () => limitIn(await cell(iso(-10))) === older), "stary limit wrócił");
});

test("produkt wbudowany: tylko do odczytu, własna wersja do poprawienia i usunięcia", async () => {
  await go("/kalorie/licznik");
  assert.ok(await clickText("button", /Dodaj posiłek/)); await sleep(400);
  assert.ok(await clickText("[role=dialog] button", /Dalej/)); await sleep(500);
  const s = await page.$("[role=dialog] input[placeholder*='zukaj produktu']");
  await s.type("ryż"); await sleep(900);
  // Pierwszy wiersz z plakietką BAZA → ✎.
  assert.ok(await page.evaluate(() => {
    const row = [...document.querySelectorAll("[role=dialog] div[aria-pressed]")].find(r => /BAZA/.test(r.textContent));
    const b = row?.parentElement?.querySelector("button[title='Edytuj produkt']") || row?.querySelector("button[title='Edytuj produkt']");
    b?.click(); return !!b;
  }), "✎ przy produkcie z bazy");
  await sleep(400);
  const nameDisabled = () => page.$eval("[role=dialog] input[aria-label=Nazwa]", el => el.disabled);
  assert.equal(await nameDisabled(), true, "wartości wbudowanego tylko do odczytu");
  assert.ok(await clickText("[role=dialog] button", /Zapisz jako mój produkt/));
  assert.ok(await waitFor(async () => !(await nameDisabled())), "własna wersja otwarta do edycji");
  assert.match(await text(), /Edycja produktu/);
  assert.ok(await clickText("[role=dialog] button", /Usuń produkt z katalogu$/)); await sleep(200);
  assert.ok(await clickText("[role=dialog] button", /^Na pewno\? Dotknij ponownie$/));
  assert.ok(await waitFor(async () => !/Edycja produktu/.test(await text())), "kopia usunięta");
  await page.keyboard.press("Escape"); await sleep(300);
});

test("sylwetka na mapie mięśni idzie za płcią z kalkulatora BMI", async () => {
  const label = () => page.$eval("svg[aria-label^='Mapa mięśni']", el => el.getAttribute("aria-label")).catch(() => null);
  const setSex = v => page.evaluate(v => {
    const s = [...document.querySelectorAll("select")].find(x => [...x.options].some(o => o.value === "F"));
    s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); return !!s;
  }, v);
  const toMuscles = async () => { assert.ok(await clickText("button, [role=tab]", /Mięśnie/)); await sleep(700); };

  await go("/miesnie");
  assert.match(await label(), /męska/, "konto testowe liczone jako mężczyzna");
  await go("/kalorie/profil");
  assert.ok(await setSex("F")); await sleep(200);
  await toMuscles();
  assert.match(await label(), /kobieca/);
  // Ten sam zestaw mięśni do klikania w obu sylwetkach.
  assert.ok(await page.$$eval("svg[aria-label^='Mapa mięśni'] path[style*='pointer']", p => p.length) > 50);
  assert.ok(await clickText("button, [role=tab]", /Kalorie/)); await sleep(500);
  if (!(await page.$("select"))) { await go("/kalorie/profil"); }
  await setSex("M"); await sleep(200);
  await toMuscles();
  assert.match(await label(), /męska/);
});

test("widoczne zakładki: odznaczona znika z paska, jedna zostawiona chowa pasek", async () => {
  const bar = () => page.evaluate(() => [...document.querySelectorAll("nav[aria-label=Zakładki] button")].map(b => b.textContent.trim()));
  const toggle = label => page.evaluate(l => { const el = [...document.querySelectorAll("label")].find(x => x.textContent.trim() === l); el?.querySelector("input")?.click(); return !!el; }, label);
  await go("/kalorie/licznik");
  await page.click("button[aria-label=Ustawienia]"); await sleep(300);
  assert.ok(await toggle("Kalorie & BMI"));
  assert.ok(await waitFor(async () => !(await bar()).includes("Kalorie")), "kalorie znikają z paska");
  assert.ok(await waitFor(() => page.evaluate(() => location.pathname === "/stabilizacja")), "z ukrytej zakładki na startową");
  await go("/kalorie");
  assert.equal(await page.evaluate(() => location.pathname), "/stabilizacja", "adres ukrytej przekierowuje");
  // Teraz odwrotnie: zostają same kalorie.
  await page.click("button[aria-label=Ustawienia]"); await sleep(300);
  assert.ok(await toggle("Kalorie & BMI")); await sleep(600);
  for (const l of ["Stabilizacja", "Nawyki", "Mięśnie"]) { assert.ok(await toggle(l)); await sleep(600); }
  assert.ok(await waitFor(async () => (await bar()).length === 0), "pasek schowany przy jednej zakładce");
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("label")].find(x => x.textContent.trim() === "Kalorie & BMI").querySelector("input").disabled), "ostatniej nie da się odznaczyć");
  await go("/");
  assert.match(await page.evaluate(() => location.pathname), /^\/kalorie/, "start na jedynej widocznej");
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  assert.equal((await bar()).length, 0, "ustawienie zostaje po przeładowaniu");
  // Sprzątanie dla kolejnych testów.
  await page.click("button[aria-label=Ustawienia]"); await sleep(300);
  for (const l of ["Stabilizacja", "Nawyki", "Mięśnie"]) { assert.ok(await toggle(l)); await sleep(600); }
  assert.ok(await waitFor(async () => (await bar()).length === 4), "wszystkie z powrotem");
});

test("bez błędów JS w trakcie", () => {
  assert.deepEqual(errors, []);
});
