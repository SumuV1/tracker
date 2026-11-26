import express from "express";
import { query } from "../db.js";
import { wrap, reqDate, reqText, reqNumber, optNumber, optTime, optUuid, reqId, BadRequest } from "../http.js";

export const mealRoutes = express.Router();

const SELECT_ENTRY = `
  SELECT id, day, food_id AS "foodId", name, grams, kcal,
         protein_g AS "proteinG", carbs_g AS "carbsG",
         fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG",
         to_char(eaten_at, 'HH24:MI') AS "eatenAt", client_id AS "clientId"
    FROM meal_entries`;

// Sumy dzienne za rok — to zapytanie zastępuje ściąganie całego dziennika
// do przeglądarki tylko po to, żeby narysować mapę roku.
mealRoutes.get("/daily-totals", wrap(async (req, res) => {
  const year = optNumber(req.query.year, "year", { min: 1970, max: 3000 });
  if (year === null || !Number.isInteger(year)) throw new BadRequest('Podaj "year".');
  const { rows } = await query(
    `SELECT day, sum(kcal) AS kcal
       FROM meal_entries
      WHERE user_id = $1 AND day >= make_date($2, 1, 1) AND day <= make_date($2, 12, 31)
      GROUP BY day ORDER BY day`,
    [req.user.id, year]
  );
  res.json(rows);
}));

mealRoutes.get("/", wrap(async (req, res) => {
  const day = reqDate(req.query.day, "day");
  const { rows } = await query(
    `${SELECT_ENTRY} WHERE user_id = $1 AND day = $2 ORDER BY id`,
    [req.user.id, day]
  );
  res.json(rows);
}));

mealRoutes.post("/", wrap(async (req, res) => {
  const b = req.body || {};
  const foodId = b.foodId === undefined || b.foodId === null ? null : reqId(b.foodId, "foodId");
  if (foodId !== null) {
    // Produkt musi istnieć i być dostępny dla tego użytkownika — inaczej
    // klucz obcy przepuściłby wskazanie na cudzy produkt prywatny.
    const { rows } = await query(
      "SELECT 1 FROM foods WHERE id = $1 AND (user_id IS NULL OR user_id = $2)",
      [foodId, req.user.id]
    );
    if (!rows.length) throw new BadRequest("Nie ma takiego produktu.");
  }
  // `clientId` nadaje przeglądarka (posiłek z kolejki offline). Ten sam klucz
  // drugi raz to ponowienie tego samego wpisu: nadpisuje go pełnym stanem
  // z żądania, więc duplikatu nie ma, a poprawka zrobiona w kolejce wygrywa.
  const { rows } = await query(
    `INSERT INTO meal_entries
       (user_id, day, food_id, name, grams, kcal, protein_g, carbs_g, fat_g, fiber_g, salt_g, eaten_at, client_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (user_id, client_id) DO UPDATE SET
       day = EXCLUDED.day, food_id = EXCLUDED.food_id, name = EXCLUDED.name,
       grams = EXCLUDED.grams, kcal = EXCLUDED.kcal, protein_g = EXCLUDED.protein_g,
       carbs_g = EXCLUDED.carbs_g, fat_g = EXCLUDED.fat_g, fiber_g = EXCLUDED.fiber_g,
       salt_g = EXCLUDED.salt_g, eaten_at = EXCLUDED.eaten_at
     RETURNING id, day, food_id AS "foodId", name, grams, kcal,
               protein_g AS "proteinG", carbs_g AS "carbsG",
               fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG",
               to_char(eaten_at, 'HH24:MI') AS "eatenAt", client_id AS "clientId"`,
    [
      req.user.id,
      reqDate(b.day, "day"),
      foodId,
      reqText(b.name, "name", { max: 160 }),
      reqNumber(b.grams, "grams", { min: 0.1, max: 100000 }),
      reqNumber(b.kcal, "kcal", { min: 0, max: 100000 }),
      optNumber(b.proteinG, "proteinG", { min: 0, max: 10000 }) ?? 0,
      optNumber(b.carbsG, "carbsG", { min: 0, max: 10000 }) ?? 0,
      optNumber(b.fatG, "fatG", { min: 0, max: 10000 }) ?? 0,
      optNumber(b.fiberG, "fiberG", { min: 0, max: 10000 }) ?? 0,
      optNumber(b.saltG, "saltG", { min: 0, max: 10000 }) ?? 0,
      optTime(b.eatenAt, "eatenAt"),
      optUuid(b.clientId, "clientId"),
    ]
  );
  res.status(201).json(rows[0]);
}));

// Zmiana gramatury i/lub godziny istniejącego wpisu. Wartości odżywcze
// skalujemy proporcjonalnie do tego, co zapisano przy dodaniu, zamiast liczyć
// je od nowa z produktu: wpis jest migawką z chwili dodania i ma nią zostać,
// a produkt mógł od tamtej pory zniknąć (food_id ma ON DELETE SET NULL). Każda
// zmiana zaokrągla do 0,01 g, czyli o rząd wielkości poniżej tego, co widać
// w interfejsie — powrót do poprzedniej gramatury odtwarza wartości z tą
// dokładnością, a nie co do cyfry.
// Wszystkie wyrażenia po prawej stronie SET widzą wartości sprzed zmiany,
// dlatego dzielenie przez `grams` bierze jeszcze starą gramaturę. Bez nowej
// gramatury `coalesce` podstawia starą i wartości zostają, jakie były.
// Godzinę zmienia tylko obecne w żądaniu pole `eatenAt` (null ją czyści).
mealRoutes.patch("/:id", wrap(async (req, res) => {
  const b = req.body || {};
  const hasGrams = b.grams !== undefined, hasTime = Object.hasOwn(b, "eatenAt");
  if (!hasGrams && !hasTime) throw new BadRequest('Podaj "grams" albo "eatenAt".');
  const grams = hasGrams ? reqNumber(b.grams, "grams", { min: 0.1, max: 100000 }) : null;
  const { rows } = await query(
    `UPDATE meal_entries SET
       kcal      = round(kcal      * coalesce($3::numeric, grams) / grams, 2),
       protein_g = round(protein_g * coalesce($3::numeric, grams) / grams, 2),
       carbs_g   = round(carbs_g   * coalesce($3::numeric, grams) / grams, 2),
       fat_g     = round(fat_g     * coalesce($3::numeric, grams) / grams, 2),
       fiber_g   = round(fiber_g   * coalesce($3::numeric, grams) / grams, 2),
       salt_g    = round(salt_g    * coalesce($3::numeric, grams) / grams, 2),
       grams     = coalesce($3::numeric, grams),
       eaten_at  = CASE WHEN $4 THEN $5::time ELSE eaten_at END
     WHERE id = $1 AND user_id = $2
     RETURNING id, day, food_id AS "foodId", name, grams, kcal,
               protein_g AS "proteinG", carbs_g AS "carbsG",
               fat_g AS "fatG", fiber_g AS "fiberG", salt_g AS "saltG",
               to_char(eaten_at, 'HH24:MI') AS "eatenAt", client_id AS "clientId"`,
    [reqId(req.params.id), req.user.id, grams, hasTime, hasTime ? optTime(b.eatenAt, "eatenAt") : null]
  );
  if (!rows.length) return res.status(404).json({ error: "Nie ma takiego wpisu." });
  res.json(rows[0]);
}));

mealRoutes.delete("/:id", wrap(async (req, res) => {
  const { rowCount } = await query(
    "DELETE FROM meal_entries WHERE id = $1 AND user_id = $2",
    [reqId(req.params.id), req.user.id]
  );
  if (!rowCount) return res.status(404).json({ error: "Nie ma takiego wpisu." });
  res.json({ ok: true });
}));
