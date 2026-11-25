import express from "express";
import { query, withTransaction } from "../db.js";
import { wrap, optNumber, reqNumber, reqDate, reqId, BadRequest } from "../http.js";
import { deriveBodyFat } from "../bodyfat.js";

export const profileRoutes = express.Router();

// Współczynniki aktywności — indeks jest tym, co leży w profiles.activity.
const ACTIVITY_FACTORS = [1.2, 1.375, 1.55, 1.725, 1.9];

// Wzory trzymamy po stronie serwera, żeby liczby na wykresach, w kaflach
// i w panelu „Jak to policzono" pochodziły z jednego miejsca.
function derive(p) {
  const { weightKg: w, heightCm: h, ageYears: age, sex, activity } = p;
  const bodyFat = deriveBodyFat(p);
  if (!w || !h || !age || !sex) {
    return { bmi: null, bmr: null, tdee: null, activityFactor: null, targets: null, bodyFat };
  }
  const bmi = w / (h / 100) ** 2;
  // Mifflin-St Jeor
  const bmr = 10 * w + 6.25 * h - 5 * age + (sex === "M" ? 5 : -161);
  const factor = ACTIVITY_FACTORS[activity] ?? ACTIVITY_FACTORS[1];
  const tdee = Math.round(bmr * factor);
  return {
    bmi: Math.round(bmi * 100) / 100,
    bmr: Math.round(bmr),
    tdee,
    activityFactor: factor,
    bodyFat,
    targets: {
      // Rozkład makroskładników 30/45/25 % energii; białko i węglowodany
      // dają 4 kcal/g, tłuszcz 9 kcal/g.
      kcal: tdee,
      proteinG: Math.round((tdee * 0.30) / 4),
      carbsG: Math.round((tdee * 0.45) / 4),
      fatG: Math.round((tdee * 0.25) / 9),
      // Błonnik: zalecenie ~14 g na 1000 kcal. Sól to nie cel, tylko górny
      // limit WHO — interfejs pokazuje ją inaczej niż pozostałe pozycje.
      fiberG: Math.max(25, Math.round((tdee / 1000) * 14)),
      saltG: 5,
    },
  };
}

// Wyliczenia mają zakres dat (tabela profile_calcs): każde obowiązuje od
// `validFrom` do dnia przed następnym. „Profil” to ostatnie z nich — z niego
// formularz bierze dane, a karty wyników pokazują BMI i zapotrzebowanie.
const CALC_COLS = `
  id, to_char(valid_from, 'YYYY-MM-DD') AS "validFrom",
  weight_kg::float8 AS "weightKg", height_cm::float8 AS "heightCm",
  age_years AS "ageYears", sex, activity,
  neck_cm::float8 AS "neckCm", waist_cm::float8 AS "waistCm", hips_cm::float8 AS "hipsCm"`;

const EMPTY = {
  id: null, validFrom: null,
  weightKg: null, heightCm: null, ageYears: null, sex: "M", activity: 1,
  neckCm: null, waistCm: null, hipsCm: null,
};

const listCalcs = async (q, userId) =>
  (await q(`SELECT ${CALC_COLS} FROM profile_calcs WHERE user_id = $1 ORDER BY valid_from`, [userId]))
    .rows.map(c => ({ ...c, ...derive(c) }));

profileRoutes.get("/", wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT ${CALC_COLS} FROM profile_calcs WHERE user_id = $1 ORDER BY valid_from DESC LIMIT 1`, [req.user.id]);
  const profile = rows[0] || EMPTY;
  res.json({ ...profile, ...derive(profile) });
}));

// Wszystkie wyliczenia, od najstarszego — kalendarz dobiera limit każdego dnia.
profileRoutes.get("/calcs", wrap(async (req, res) => {
  res.json(await listCalcs(query, req.user.id));
}));

// Nowe wyliczenie od `validFrom` (domyślnie dziś). Ta sama data zastępuje
// wyliczenie z tego dnia. Data z przyszłości nie ma sensu — wyliczenie opiera
// się na pomiarze — z zapasem jednego dnia na różnicę stref czasowych.
profileRoutes.post("/calcs", wrap(async (req, res) => {
  const b = req.body || {};
  const validFrom = b.validFrom === undefined || b.validFrom === null || b.validFrom === "" ? null : reqDate(b.validFrom, "validFrom");
  const weightKg = reqNumber(b.weightKg, "weightKg", { min: 1, max: 999 });
  const heightCm = reqNumber(b.heightCm, "heightCm", { min: 1, max: 999 });
  const ageYears = reqNumber(b.ageYears, "ageYears", { min: 1, max: 129 });
  if (!Number.isInteger(ageYears)) throw new BadRequest('Pole "ageYears" musi być liczbą całkowitą.');
  const sex = b.sex === "F" ? "F" : b.sex === "M" ? "M" : null;
  if (sex === null) throw new BadRequest('Pole "sex" musi być "M" albo "F".');
  const activity = optNumber(b.activity, "activity", { min: 0, max: 4 }) ?? 1;
  if (!Number.isInteger(activity)) throw new BadRequest('Pole "activity" musi być liczbą całkowitą 0–4.');
  // Granice takie same jak w CHECK-ach tabeli, żeby baza nie musiała odrzucać
  // tego, co przeszłoby walidację trasy.
  const neckCm = optNumber(b.neckCm, "neckCm", { min: 20, max: 70 });
  const waistCm = optNumber(b.waistCm, "waistCm", { min: 40, max: 200 });
  const hipsCm = optNumber(b.hipsCm, "hipsCm", { min: 50, max: 200 });

  const out = await withTransaction(async q => {
    const { rows } = await q(
      `INSERT INTO profile_calcs (user_id, valid_from, weight_kg, height_cm, age_years, sex, activity, neck_cm, waist_cm, hips_cm)
       SELECT $1, d, $3, $4, $5, $6, $7, $8, $9, $10
         FROM (SELECT COALESCE($2::date, current_date) AS d) x
        WHERE d <= current_date + 1
       ON CONFLICT (user_id, valid_from) DO UPDATE SET
         weight_kg = EXCLUDED.weight_kg, height_cm = EXCLUDED.height_cm,
         age_years = EXCLUDED.age_years, sex = EXCLUDED.sex, activity = EXCLUDED.activity,
         neck_cm = EXCLUDED.neck_cm, waist_cm = EXCLUDED.waist_cm, hips_cm = EXCLUDED.hips_cm,
         created_at = now()
       RETURNING ${CALC_COLS}`,
      [req.user.id, validFrom, weightKg, heightCm, ageYears, sex, activity, neckCm, waistCm, hipsCm]
    );
    if (!rows.length) throw new BadRequest("Wyliczenie nie może obowiązywać od daty z przyszłości.");
    // Wyliczenie to zarazem pomiar z dnia, od którego obowiązuje — inaczej
    // historia pomiarów byłaby pusta, dopóki użytkownik sam by o niej nie
    // pomyślał, a to jedyny moment, w którym i tak wpisuje świeże liczby.
    await q(
      `INSERT INTO body_measurements (user_id, day, weight_kg, neck_cm, waist_cm, hips_cm)
       VALUES ($1, $2::date, $3, $4, $5, $6)
       ON CONFLICT (user_id, day) DO UPDATE SET
         weight_kg = EXCLUDED.weight_kg, neck_cm = EXCLUDED.neck_cm,
         waist_cm  = EXCLUDED.waist_cm,  hips_cm = EXCLUDED.hips_cm`,
      [req.user.id, rows[0].validFrom, weightKg, neckCm, waistCm, hipsCm]
    );
    return { calc: { ...rows[0], ...derive(rows[0]) }, calcs: await listCalcs(q, req.user.id) };
  });
  res.status(201).json(out);
}));

// Usunięcie wyliczenia: jego zakres przejmuje poprzednie (albo dni zostają
// bez limitu, jeśli to było pierwsze). Pomiar z tego dnia zostaje — to
// osobny zapis w historii pomiarów, kasowany tam.
profileRoutes.delete("/calcs/:id", wrap(async (req, res) => {
  const id = reqId(req.params.id);
  const { rowCount } = await query("DELETE FROM profile_calcs WHERE id = $1 AND user_id = $2", [id, req.user.id]);
  if (!rowCount) return res.status(404).json({ error: "Nie ma takiego wyliczenia." });
  res.json({ calcs: await listCalcs(query, req.user.id) });
}));
