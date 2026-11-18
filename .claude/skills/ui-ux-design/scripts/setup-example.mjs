// Przykładowy --setup dla layout-audit.mjs: logowanie formularzem i przejście
// do stanu, który ma być zmierzony (zakładka, rozwinięte sekcje, otwarte okno).
// Skopiuj do katalogu roboczego (poza repo) i dopasuj selektory do aplikacji.
export default async function setup(page, { width }) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clickText = (sel, re) => page.evaluate((sel, src) => {
    const el = [...document.querySelectorAll(sel)].find(x => new RegExp(src).test(x.textContent.trim()));
    if (el) el.click(); return !!el;
  }, sel, re.source);

  // 1. Logowanie, jeśli strona go wymaga (konto testowe, nigdy produkcyjne).
  if (await page.$("input[type=password]")) {
    await page.type("input[type=text], input:not([type])", process.env.AUDIT_LOGIN || "test");
    await page.type("input[type=password]", process.env.AUDIT_PASSWORD || "testtest12");
    await page.keyboard.press("Enter"); await sleep(2000);
  }
  // 2. Widok do zmierzenia — tu: zakładka Mięśnie, plan, poniedziałek.
  await page.goto(new URL("/miesnie", page.url()).href, { waitUntil: "networkidle0" });
  await clickText("button", /^Tyler Durden/); await sleep(400);
  await clickText("button", /^PON/); await sleep(600);
  // 3. Stan rozwinięty — mierz go osobnym przebiegiem (AUDIT_OPEN=1), bo
  //    zwinięty i rozwinięty mają inne problemy.
  if (process.env.AUDIT_OPEN) {
    await page.evaluate(() => document.querySelectorAll("button[aria-expanded=false]").forEach(b => b.click()));
    await sleep(1500);
  }
}
