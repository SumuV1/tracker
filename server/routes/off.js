import express from "express";
import { query } from "../db.js";
import { wrap, reqText, BadRequest } from "../http.js";
import { guessFoodCategory } from "../../shared/foodCategories.mjs";
import { optCategory } from "./foods.js";

export const offRoutes = express.Router();

// Wyszukiwanie pełnotekstowe nie istnieje w API v2 Open Food Facts — służy do
// niego osobna usługa Search-a-licious. Odczyt pojedynczego produktu idzie już
// przez zwykłe API produktowe.
const SEARCH_URL = "https://search.openfoodfacts.org/search";
const PRODUCT_URL = "https://world.openfoodfacts.org/api/v2/product";
const FIELDS = "code,product_name,brands,quantity,nutriments,categories_tags";

// Bierzemy więcej trafień, niż pokazujemy, bo zaraz odsiewamy te, które pasują
// tylko do części zapytania (patrz „Dopasowanie słów”).
const PAGE_SIZE = 100;
const SHOW = 20;

// Open Food Facts prosi o identyfikację aplikacji w każdym żądaniu.
// Wyłącznie ASCII — nagłówki HTTP to ByteString, polski znak wywala fetch.
const USER_AGENT = "Tracker/1.0 (self-hosted instance)";
const TIMEOUT_MS = 8000;

// ── Budżet zapytań ────────────────────────────────────────────────────────
// Limity są liczone na adres IP, a serwer odpytuje w imieniu wszystkich
// użytkowników naraz — budżet jest więc wspólny i pilnujemy go tutaj.
// Oficjalnie: 10/min dla wyszukiwania, 15/min dla odczytu produktu.
// Zostawiamy zapas, żeby nie doprowadzić do zablokowania całej instancji.
function budget(maxPerMinute) {
  let calls = [];
  return () => {
    const now = Date.now();
    calls = calls.filter(t => now - t < 60_000);
    if (calls.length >= maxPerMinute) return false;
    calls.push(now);
    return true;
  };
}
const searchBudget = budget(8);
const productBudget = budget(12);

// Powtórzone wyszukiwanie tej samej frazy nie powinno zjadać budżetu —
// w praktyce użytkownik poprawia zapytanie i wraca do poprzedniego.
const searchCache = new Map();
const CACHE_MS = 10 * 60 * 1000;

function cacheGet(key) {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_MS) {
    searchCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  // Prosty limit rozmiaru: przy przepełnieniu wypada najstarszy wpis.
  if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
  searchCache.set(key, { at: Date.now(), value });
}

async function offFetch(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`Open Food Facts odpowiedziało kodem ${res.status}.`);
      err.status = res.status === 429 ? 429 : 502;
      throw err;
    }
    return await res.json();
  } catch (e) {
    if (e.name === "AbortError") {
      const err = new Error("Open Food Facts nie odpowiedziało na czas.");
      err.status = 504;
      throw err;
    }
    if (!e.status) e.status = 502;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const num = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

// Zamienia rekord z Open Food Facts na nasz kształt produktu (wartości na 100 g).
function normalize(p) {
  const n = p?.nutriments || {};
  const kcal = n["energy-kcal_100g"];
  // Produkt bez kalorii jest w liczniku bezużyteczny — pomijamy go już tutaj,
  // zamiast wpuszczać do interfejsu pozycję, której nie da się dodać.
  if (!Number.isFinite(kcal) || !p.code) return null;

  const brands = Array.isArray(p.brands) ? p.brands.join(", ") : p.brands || "";
  const base = (p.product_name || "").trim();
  if (!base) return null;
  const name = [base, brands && `(${brands})`].filter(Boolean).join(" ").slice(0, 160);

  return {
    code: String(p.code),
    name,
    quantity: p.quantity || null,
    // Podpowiedź do listy rozwijanej — użytkownik może ją zmienić przed importem.
    category: guessFoodCategory(p.categories_tags, base),
    kcal: num(kcal),
    proteinG: num(n.proteins_100g),
    carbsG: num(n.carbohydrates_100g),
    fatG: num(n.fat_100g),
    fiberG: num(n.fiber_100g),
    saltG: num(n.salt_100g),
  };
}

// ── Dopasowanie słów ──────────────────────────────────────────────────────
// Open Food Facts szuka „którekolwiek słowo” (multi_match z domyślnym OR), więc
// na „mleko kokosowe bez cukru” odpowiadało „Sezamki bez cukru”. Wymuszenia
// koniunkcji w tym API nie ma: „AND” leci jako zwykłe słowo, a składnia
// „+słowo +słowo” rozbija zapytanie na filtr po nieistniejącym polu i zwraca
// zero wyników. Zawężamy więc u siebie — na liście zostają tylko produkty,
// których nazwa trafia w wymaganą liczbę słów zapytania.
//
// Wymagane = min(liczba słów, 2): jedno słowo działa jak dotąd, dwa i więcej
// muszą trafić co najmniej dwoma. Przy dłuższych zapytaniach na górze ląduje
// to, co trafiło w najwięcej słów.
const REQUIRED_WORDS = 2;

// Polska odmiana: „jogurt naturalny” kontra „jogurty naturalne”. Zamiast
// słownika form porównujemy przedrostek. Słowa krótsze niż PREFIX muszą zgadzać
// się dokładnie — na trzech literach dopasowanie łapie za dużo („ser” trafiałby
// w „serce”).
const PREFIX = 4;

// Znaki diakrytyczne z porównania wypadają, żeby „losos” znalazł „łososia”.
// „ł” nie rozkłada się w NFD, więc idzie osobno.
const fold = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
const words = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const wordMatches = (a, b) => {
  if (a.length < PREFIX || b.length < PREFIX) return a === b;
  return a.slice(0, PREFIX) === b.slice(0, PREFIX);
};

// Ile słów zapytania ma pokrycie w tekście produktu.
const countHits = (queryWords, text) => {
  const tokens = words(text);
  return queryWords.filter(w => tokens.some(t => wordMatches(w, t))).length;
};

// ── Wyszukiwanie ──────────────────────────────────────────────────────────
offRoutes.get("/search", wrap(async (req, res) => {
  const q = reqText(req.query.q, "q", { max: 80, min: 2 });
  const key = q.toLowerCase();

  const cached = cacheGet(key);
  if (cached) return res.json({ ...cached, cached: true });

  if (!searchBudget()) {
    return res.status(429).json({
      error: "Limit zapytań do Open Food Facts (10/min) wyczerpany. Spróbuj za chwilę.",
    });
  }

  const url = `${SEARCH_URL}?q=${encodeURIComponent(q)}&page_size=${PAGE_SIZE}&fields=${FIELDS}`;
  const data = await offFetch(url);
  const all = (data.hits || []).map(normalize).filter(Boolean);

  const queryWords = [...new Set(words(q))];
  const need = Math.min(queryWords.length, REQUIRED_WORDS);
  const kept = all
    .map(p => ({ p, hits: countHits(queryWords, `${p.name} ${p.quantity || ""}`) }))
    .filter(x => x.hits >= need)
    // Sortowanie jest stabilne, więc wewnątrz tej samej liczby trafień zostaje
    // kolejność trafności z Open Food Facts.
    .sort((a, b) => b.hits - a.hits);

  const payload = { results: kept.slice(0, SHOW).map(x => x.p), dropped: all.length - kept.length, need };
  cacheSet(key, payload);
  res.json({ ...payload, cached: false });
}));

// ── Import do katalogu ────────────────────────────────────────────────────
// Wartości odżywcze pobieramy z Open Food Facts po kodzie kreskowym, zamiast
// przyjmować je z przeglądarki — klient wskazuje wyłącznie, który produkt.
// Tabela foods jest zarazem cache'em: raz zaimportowany produkt nie generuje
// już ruchu do API. Kategorię wybiera użytkownik (domyślnie podpowiedź z tagów
// OFF); przy produkcie, który już jest w katalogu, wybór ją tylko zmienia.
offRoutes.post("/import", wrap(async (req, res) => {
  const code = reqText(req.body?.code, "code", { max: 32, min: 4 });
  if (!/^\d+$/.test(code)) throw new BadRequest("Kod kreskowy może zawierać wyłącznie cyfry.");
  const category = optCategory(req.body?.category);

  // Produkt już jest w katalogu (wspólnym): kategorię przy ponownym imporcie
  // zmienia tylko administrator — reszta kont dostaje produkt, jaki jest.
  const existing = await query(
    `UPDATE foods SET category = CASE WHEN $3 THEN COALESCE($2, category) ELSE category END
      WHERE source = 'off' AND off_barcode = $1
      RETURNING id, source, name, category, kcal,
                protein_g AS "proteinG", carbs_g AS "carbsG",
                fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG"`,
    [code, category, !!req.user.isAdmin]
  );
  if (existing.rows.length) return res.json({ ...existing.rows[0], cached: true });

  if (!productBudget()) {
    return res.status(429).json({
      error: "Limit zapytań do Open Food Facts wyczerpany. Spróbuj za chwilę.",
    });
  }

  const data = await offFetch(`${PRODUCT_URL}/${encodeURIComponent(code)}?fields=${FIELDS}`);
  const food = data?.status === 1 || data?.product ? normalize(data.product) : null;
  if (!food) {
    return res.status(404).json({ error: "Nie znaleziono produktu albo brakuje w nim wartości odżywczych." });
  }

  const { rows } = await query(
    `INSERT INTO foods (source, off_barcode, name, category, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g, fetched_at)
     VALUES ('off', $1, $2, $9, $3, $4, $5, $6, $7, $8, now())
     ON CONFLICT (off_barcode) WHERE source = 'off' DO UPDATE SET
       name = EXCLUDED.name, kcal = EXCLUDED.kcal,
       protein_g = EXCLUDED.protein_g, carbs_g = EXCLUDED.carbs_g,
       fat_g = EXCLUDED.fat_g, fiber_g = EXCLUDED.fiber_g,
       salt_g = EXCLUDED.salt_g, fetched_at = now()
     RETURNING id, source, name, category, kcal,
               protein_g AS "proteinG", carbs_g AS "carbsG",
               fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG"`,
    [food.code, food.name, food.kcal, food.proteinG, food.carbsG, food.fatG, food.fiberG, food.saltG,
     category ?? food.category]
  );
  res.status(201).json({ ...rows[0], cached: false });
}));
