// Audyt układu w prawdziwym Chrome: rzeczy, których nie widać w kodzie.
//
// Użycie (z katalogu, w którym jest node_modules/puppeteer-core):
//   node /ścieżka/layout-audit.mjs --url http://127.0.0.1:3199/miesnie \
//     [--widths 320,360,390,768,1280] [--cards "button[role=checkbox]@2"] \
//     [--setup ./setup.mjs] [--shots ./shots] [--browser http://127.0.0.1:9233] \
//     [--max-warn 25]
//
// --cards   selektor kontenerów, w których dzieci mają się mieścić. Sufiks
//           „@N” bierze N-tego przodka trafionego elementu (np. checkbox → karta).
// --setup   moduł z `export default async (page, { width, url }) => {}` —
//           logowanie, nawigacja, otwarcie sekcji/okna przed pomiarem.
// --shots   katalog na zrzuty (cała strona przy każdej szerokości).
//
// Błędy (kod wyjścia 1): poziome przewijanie strony, element poza ekranem lub
// poza kartą, tekst wylewający się z elementu, liczba niemieszcząca się w polu.
// Ostrzeżenia (nie psują wyniku): tekst ucięty „…”, cel dotyku < 44 px na
// telefonie, kontrast tekstu < 4,5:1 (3:1 dla dużego), tło nieznane (gradient),
// tekst przewijany w poziomie w ramce.
// Pomijane celowo: element schowany za brzegiem ekranu z position:absolute
// (komunikat dla czytnika ekranu), link w środku zdania (wyjątek WCAG 2.5.8),
// element z data-tap="free" (rozmiar niesie dane — liczony osobno). Pole
// dotyku powiększone pseudo-elementem ::after liczy się jego wymiarami.
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(path.join(process.cwd(), "noop.js"));
const puppeteer = require("puppeteer-core");

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) =>
  v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? "1" : all[i + 1]]] : a, []));
if (!args.url) { console.error("Podaj --url"); process.exit(2); }
const maxWarn = +(args["max-warn"] || 25);
const widths = (args.widths || "320,360,390,768,1280").split(",").map(Number);
const setup = args.setup ? (await import(path.resolve(args.setup))).default : null;
if (args.shots) fs.mkdirSync(args.shots, { recursive: true });

const browser = await puppeteer.connect({ browserURL: args.browser || "http://127.0.0.1:9233" });
let errors = 0;

for (const width of widths) {
  const page = await browser.newPage();
  const mobile = width < 600;
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const pageErrors = [];
  page.on("pageerror", e => pageErrors.push(e.message));
  await page.goto(args.url, { waitUntil: "networkidle0" });
  if (setup) await setup(page, { width, url: args.url });
  await new Promise(r => setTimeout(r, 400));

  const res = await page.evaluate((cardsArg, mobile) => {
    const out = { err: [], warn: [] };
    const W = document.documentElement.clientWidth;
    const label = el => {
      const t = (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ");
      return `${el.tagName.toLowerCase()}${t ? ` „${t.slice(0, 32)}”` : ""}`;
    };
    const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    // Przodek, który przycina albo przewija w poziomie — element za jego
    // brzegiem jest zamierzony (pasek przewijany, taśma dni), nie wystaje.
    const clippedBy = (el, stop) => {
      for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o !== "visible") return true;
      }
      return false;
    };
    const scrollsX = (el, stop) => {
      for (let p = el.parentElement; p && p !== stop; p = p.parentElement)
        if (["auto", "scroll"].includes(getComputedStyle(p).overflowX)) return true;
      return false;
    };
    const fixedAncestor = el => { for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return p; return null; };

    if (document.documentElement.scrollWidth > W + 1) out.err.push(`strona przewija się w poziomie (${document.documentElement.scrollWidth} > ${W})`);

    const all = [...document.body.querySelectorAll("*")].filter(visible);
    out.free = 0;
    for (const el of all) {
      const r = el.getBoundingClientRect();
      // Schowany w całości za brzegiem i wyjęty z układu — komunikat dla
      // czytnika ekranu (np. aria-live z left:-9999px), nie wystający element.
      if ((r.right <= 0 || r.left >= W) && getComputedStyle(el).position === "absolute") continue;
      if ((r.right > W + 0.5 || r.left < -0.5) && !clippedBy(el, fixedAncestor(el) || document.body)) out.err.push(`poza ekranem (${Math.round(r.left)}..${Math.round(r.right)} przy ${W}): ${label(el)}`);
      const s = getComputedStyle(el);
      if (el.tagName === "INPUT" && ["text", "number", "search", ""].includes(el.type)) {
        const c = document.createElement("canvas").getContext("2d");
        c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const need = c.measureText(el.value || el.placeholder || "").width;
        const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
        if (need > room + 0.5) out.err.push(`tekst nie mieści się w polu (${Math.round(need)} > ${Math.round(room)} px): ${label(el)}`);
      } else if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim()) {
        if (s.textOverflow === "ellipsis") out.warn.push(`ucięty „…”: ${label(el)}`);
        else if (s.overflowX === "visible" && scrollsX(el, document.body)) out.warn.push(`tekst przewijany w poziomie w ramce: ${label(el)}`);
        else if (s.overflowX === "visible") out.err.push(`tekst wylewa się (${el.scrollWidth} > ${el.clientWidth}): ${label(el)}`);
      }
      // Kontrast: tekst bezpośrednio w elemencie, tło z pierwszego przodka z kolorem.
      if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
        const rgb = v => (v.match(/[\d.]+/g) || []).map(Number);
        let bg = null;
        for (let p = el; p; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.backgroundImage !== "none") { bg = "?"; break; }
          const c = rgb(ps.backgroundColor);
          if (c.length >= 3 && (c[3] ?? 1) > 0.9) { bg = c; break; }
        }
        const fg = rgb(s.color);
        if (bg === "?" || !bg) { if (bg === "?" && !el.closest("button")) out.warn.push(`tło nieznane (gradient/obraz) — sprawdź kontrast okiem: ${label(el)}`); }
        else {
          const L = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const a = fg[3] ?? 1, mix = fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
          const [hi, lo] = [L(mix), L(bg)].sort((x, y) => y - x), ratio = (hi + 0.05) / (lo + 0.05);
          const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700);
          const opacity = (() => { let o = 1; for (let p = el; p; p = p.parentElement) o *= +getComputedStyle(p).opacity; return o; })();
          if (opacity > 0.9 && ratio < (big ? 3 : 4.5)) out.warn.push(`kontrast ${ratio.toFixed(1)}:1: ${label(el)}`);
        }
      }
      // Link w zdaniu: pierwszy przodek niebędący „inline” ma więcej tekstu niż sam link.
      const block = (() => { let p = el.parentElement; while (p && getComputedStyle(p).display === "inline") p = p.parentElement; return p; })();
      const inlineLink = el.tagName === "A" && s.display === "inline" && block && block.textContent.trim().length > el.textContent.trim().length;
      if (mobile && el.matches("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=tab]")
        && !el.disabled && !inlineLink && !el.closest("label")?.querySelector("input:not([type=hidden])")?.isSameNode(el)
        // Pole dotyku powiększone niewidocznym ::after (data-tap="pad") — liczymy jego wymiary.
        && (() => { const a = getComputedStyle(el, "::after"), pw = a.content !== "none" && a.position === "absolute" ? parseFloat(a.width) || 0 : 0, ph = pw ? parseFloat(a.height) || 0 : 0;
                    return Math.max(r.width, pw) < 44 || Math.max(r.height, ph) < 44; })()) {
        if (el.closest("[data-tap=free]")) out.free++;
        else out.warn.push(`cel dotyku ${Math.round(r.width)}×${Math.round(r.height)} px: ${label(el)}`);
      }
    }

    if (cardsArg) {
      const [sel, up] = cardsArg.split("@");
      const cards = [...new Set([...document.querySelectorAll(sel)].map(e => { let c = e; for (let i = 0; i < +(up || 0); i++) c = c.parentElement || c; return c; }))];
      out.cards = cards.length;
      for (const card of cards) {
        const cr = card.getBoundingClientRect(), cs = getComputedStyle(card);
        const L = cr.left + parseFloat(cs.borderLeftWidth), R = cr.right - parseFloat(cs.borderRightWidth);
        for (const el of card.querySelectorAll("*")) {
          if (!visible(el) || clippedBy(el, card)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > R + 0.5 || r.left < L - 0.5) out.err.push(`poza kartą (${Math.round(r.left - L)}..${Math.round(r.right - R)} px): ${label(el)} w ${label(card).slice(0, 40)}`);
        }
      }
    }
    return out;
  }, args.cards || "", mobile);

  if (args.shots) await page.screenshot({ path: path.join(args.shots, `audit-${width}.png`), fullPage: true });
  const uniq = a => [...new Set(a)];
  const err = uniq(res.err), warn = uniq(res.warn);
  errors += err.length + pageErrors.length;
  console.log(`\n== ${width}px${res.cards !== undefined ? ` · kart: ${res.cards}` : ""} · błędy: ${err.length + pageErrors.length} · ostrzeżenia: ${warn.length}${res.free ? ` · małe celowo (data-tap=free): ${res.free}` : ""}`);
  for (const m of pageErrors) console.log(`  ✗ błąd JS: ${m}`);
  for (const m of err) console.log(`  ✗ ${m}`);
  for (const m of warn.slice(0, maxWarn)) console.log(`  · ${m}`);
  if (warn.length > maxWarn) console.log(`  · …i ${warn.length - maxWarn} kolejnych ostrzeżeń (--max-warn)`);
  await page.close();
}
await browser.disconnect();
console.log(errors ? `\nWYNIK: ${errors} błędów — popraw i uruchom ponownie.` : "\nWYNIK: czysto (ostrzeżenia oceń sam).");
process.exit(errors ? 1 : 0);
