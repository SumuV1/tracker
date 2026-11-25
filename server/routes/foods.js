import express from "express";
import { query } from "../db.js";
import { wrap, reqText, optText, reqNumber, optNumber, reqId, BadRequest } from "../http.js";
import { FOOD_CATEGORIES, FALLBACK_CATEGORY } from "../../shared/foodCategories.mjs";
import { VISIBLE, NOT_SHADOWED, IS_DISH } from "../foodAccess.js";

export const foodRoutes = express.Router();

// `u` — numer parametru z id użytkownika (oznaczenie dania zależy od konta).
const SELECT_FOOD = u => `
  SELECT id, source, name, category, ${IS_DISH(u)} AS "isDish", copied_from AS "copiedFrom",
         kcal, protein_g AS "proteinG", carbs_g AS "carbsG",
         fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG"
    FROM foods`;

const DEFAULT_LIMIT = 200;

// Kategoria produktu pochodzi wyłącznie z listy — wolny tekst rozmnażałby
// kafelki filtra („Nabiał", „nabiał", „Nabial").
export function optCategory(v) {
  const c = optText(v, "category", { max: 60 });
  if (c !== null && !FOOD_CATEGORIES.includes(c)) throw new BadRequest("Nieznana kategoria produktu.");
  return c;
}

// W ILIKE „%" i „_" są wieloznacznikami, więc bez tego wpisanie „%" w
// wyszukiwarkę pasowało do wszystkiego, a nazwa z podkreśleniem szukała za
// szeroko. ESCAPE deklarujemy w zapytaniu, bo domyślnego znaku Postgres
// (backslash) nie ma w standardzie.
const likeEscape = s => s.replace(/([\\%_])/g, "\\$1");

// Widoczne są produkty wspólne (builtin/off) oraz własne produkty użytkownika;
// wspólny, którego użytkownik ma własną wersję, zasłania ta wersja.
// Filtrowanie idzie po stronie bazy: katalog rośnie z każdym importem z Open
// Food Facts, a przeglądarka i tak pokazywała tylko to, co zmieściło się
// w limicie — po jego przekroczeniu produkty znikałyby bez słowa.
foodRoutes.get("/", wrap(async (req, res) => {
  const q = optText(req.query.q, "q", { max: 100 });
  const category = optText(req.query.category, "category", { max: 60 });
  const limit = optNumber(req.query.limit, "limit", { min: 1, max: 500 }) ?? DEFAULT_LIMIT;

  // Bierzemy jeden wiersz ponad limit — jeśli przyjdzie, wiadomo, że lista
  // jest ucięta, i klient może o tym powiedzieć zamiast milczeć.
  const { rows } = await query(
    `${SELECT_FOOD("$1")}
      WHERE ${VISIBLE("$1")} AND ${NOT_SHADOWED("$1")}
        AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%' ESCAPE '\\')
        AND ($3::text IS NULL OR category = $3)
      ORDER BY (source = 'custom') DESC, name
      LIMIT $4`,
    [req.user.id, q === null ? null : likeEscape(q), category, limit + 1]
  );
  const truncated = rows.length > limit;
  res.json({ items: truncated ? rows.slice(0, limit) : rows, truncated, limit });
}));

foodRoutes.get("/categories", wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT category, count(*)::int AS count
       FROM foods
      WHERE category IS NOT NULL AND ${VISIBLE("$1")} AND ${NOT_SHADOWED("$1")}
      GROUP BY category ORDER BY category`,
    [req.user.id]
  );
  // Kolejność z listy kategorii, nie alfabetyczna po emoji; puste kategorie
  // zostają na liście, żeby filtr nie zmieniał kształtu po skasowaniu
  // ostatniego produktu. Spoza listy (przepisy) dochodzą na końcu.
  const count = new Map(rows.map(r => [r.category, r.count]));
  res.json([
    ...FOOD_CATEGORIES.map(category => ({ category, count: count.get(category) ?? 0 })),
    ...rows.filter(r => !FOOD_CATEGORIES.includes(r.category)),
  ]);
}));

foodRoutes.post("/", wrap(async (req, res) => {
  const b = req.body || {};
  const { rows } = await query(
    `INSERT INTO foods (source, user_id, name, category, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g)
     VALUES ('custom', $1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, source, name, category, kcal,
               protein_g AS "proteinG", carbs_g AS "carbsG",
               fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG"`,
    [
      req.user.id,
      reqText(b.name, "name", { max: 120 }),
      optCategory(b.category) ?? FALLBACK_CATEGORY,
      reqNumber(b.kcal, "kcal", { min: 0, max: 9999 }),
      optNumber(b.proteinG, "proteinG", { min: 0, max: 999 }) ?? 0,
      optNumber(b.carbsG, "carbsG", { min: 0, max: 999 }) ?? 0,
      optNumber(b.fatG, "fatG", { min: 0, max: 999 }) ?? 0,
      optNumber(b.fiberG, "fiberG", { min: 0, max: 999 }) ?? 0,
      optNumber(b.saltG, "saltG", { min: 0, max: 999 }) ?? 0,
    ]
  );
  res.status(201).json(rows[0]);
}));

// Kto może zmieniać pozycję katalogu: własny produkt — właściciel, wspólny
// z Open Food Facts — tylko administrator (zmiana obejmuje wszystkie konta),
// wbudowany — nikt, bo jego wartości pochodzą z seeda bazy. Przepisy mają
// własną trasę (routes/recipes.js). Zwraca wiersz albo rzuca odpowiedź.
async function editable(id, user) {
  const { rows } = await query(
    `SELECT id, source, user_id IS NULL AS shared FROM foods WHERE id = $1 AND ${VISIBLE("$2")}`,
    [id, user.id]
  );
  const f = rows[0];
  if (!f || f.source === "recipe") throw Object.assign(new Error("Nie ma takiego produktu."), { status: 404 });
  if (f.source === "builtin") throw Object.assign(new Error("Produktów z bazy wbudowanej nie można zmieniać — zapisz własną wersję."), { status: 403 });
  if (f.shared && !user.isAdmin) {
    throw Object.assign(new Error("Produkty wspólne poprawia administrator. Zapisz własną wersję i zmień ją u siebie."), { status: 403 });
  }
  return f;
}

// Poprawka nie rusza wpisów w dzienniku: te trzymają wartości odżywcze
// skopiowane w chwili dodania i mają nimi zostać, bo opisują zjedzony
// posiłek, a nie dzisiejszą treść katalogu.
foodRoutes.patch("/:id", wrap(async (req, res) => {
  const b = req.body || {};
  const id = reqId(req.params.id);
  await editable(id, req.user);
  // COALESCE zostawia pole nietknięte, gdy nie przyszło w żądaniu.
  const { rows } = await query(
    `UPDATE foods SET
        name      = COALESCE($2, name),
        category  = COALESCE($3, category),
        kcal      = COALESCE($4, kcal),
        protein_g = COALESCE($5, protein_g),
        carbs_g   = COALESCE($6, carbs_g),
        fat_g     = COALESCE($7, fat_g),
        fiber_g   = COALESCE($8, fiber_g),
        salt_g    = COALESCE($9, salt_g)
      WHERE id = $1
      RETURNING id, source, name, category, kcal, copied_from AS "copiedFrom",
                protein_g AS "proteinG", carbs_g AS "carbsG",
                fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG"`,
    [
      id,
      optText(b.name, "name", { max: 120 }),
      optCategory(b.category),
      optNumber(b.kcal, "kcal", { min: 0, max: 9999 }),
      optNumber(b.proteinG, "proteinG", { min: 0, max: 999 }),
      optNumber(b.carbsG, "carbsG", { min: 0, max: 999 }),
      optNumber(b.fatG, "fatG", { min: 0, max: 999 }),
      optNumber(b.fiberG, "fiberG", { min: 0, max: 999 }),
      optNumber(b.saltG, "saltG", { min: 0, max: 999 }),
    ]
  );
  res.json(rows[0]);
}));

// Własna wersja produktu wspólnego: prywatna kopia z tymi samymi wartościami,
// która od teraz zastępuje oryginał w katalogu tego konta (oryginał zostaje
// dla innych). Druga prośba o kopię tego samego produktu oddaje istniejącą.
foodRoutes.post("/:id/copy", wrap(async (req, res) => {
  const id = reqId(req.params.id);
  const { rows } = await query(
    `INSERT INTO foods (source, user_id, copied_from, name, category, is_dish, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g)
     SELECT 'custom', $2, id, name, category, ${IS_DISH("$2")}, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g
       FROM foods WHERE id = $1 AND user_id IS NULL
     ON CONFLICT (user_id, copied_from) WHERE copied_from IS NOT NULL DO NOTHING
     RETURNING id`,
    [id, req.user.id]
  );
  const copyId = rows[0]?.id ?? (await query(
    "SELECT id FROM foods WHERE user_id = $1 AND copied_from = $2", [req.user.id, id])).rows[0]?.id;
  if (!copyId) return res.status(404).json({ error: "Nie ma takiego produktu wspólnego." });
  const out = await query(`${SELECT_FOOD("$2")} WHERE id = $1`, [copyId, req.user.id]);
  res.status(rows.length ? 201 : 200).json(out.rows[0]);
}));

// Kasować można to samo, co poprawiać. Wpisy w dzienniku zostają
// (food_id → NULL), bo trzymają własne wartości.
foodRoutes.delete("/:id", wrap(async (req, res) => {
  const id = reqId(req.params.id);
  await editable(id, req.user);
  // Klucz obcy w recipe_items jest RESTRICT, więc bez tego sprawdzenia
  // skasowanie składnika kończyłoby się błędem bazy i kodem 500. Nazwy
  // podajemy tylko własnych przepisów — cudzych to konto nie powinno znać.
  const used = await query(
    `SELECT f.name, f.user_id = $2 AS own FROM recipe_items ri JOIN foods f ON f.id = ri.dish_id
      WHERE ri.food_id = $1 ORDER BY own DESC, f.name`,
    [id, req.user.id]
  );
  if (used.rows.length) {
    const own = used.rows.filter(r => r.own).slice(0, 3).map(r => r.name);
    throw new BadRequest(own.length
      ? "Ten produkt jest składnikiem przepisu: " + own.join(", ") + ". Usuń go najpierw z przepisu."
      : "Ten produkt jest składnikiem przepisu innego użytkownika, więc nie można go usunąć.");
  }
  await query("DELETE FROM foods WHERE id = $1", [id]);
  res.json({ ok: true });
}));
