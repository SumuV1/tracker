// Odstęp między posiłkami. Zalecane minimum to 3 godziny od końca
// poprzedniego posiłku. Produkty dopisane w odstępie do 30 minut od siebie
// to jeden posiłek (talerz obiadu i deser zaraz po nim), więc nie ostrzegają
// same przed sobą.
export const MEAL_GAP_MIN = 180;
export const SAME_MEAL_MIN = 30;

export const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const fmtGap = m => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
export const nowHHMM = () => { const d = new Date(); return fmtMin(d.getHours() * 60 + d.getMinutes()); };

// Posiłki dnia z wpisów z godziną: kolejne wpisy w odstępie do SAME_MEAL_MIN
// łączą się w jeden. Każdy posiłek wie, ile minęło od poprzedniego (`gap`)
// i czy to za wcześnie (`early`). Pierwszy posiłek dnia nie ma poprzednika.
export function mealsOf(entries) {
  const timed = entries.filter(e => e.eatenAt).map(e => ({ e, t: toMin(e.eatenAt) })).sort((a, b) => a.t - b.t);
  const meals = [];
  for (const { e, t } of timed) {
    const last = meals[meals.length - 1];
    if (last && t - last.end <= SAME_MEAL_MIN) { last.end = t; last.entries.push(e); last.kcal += e.kcal; }
    else meals.push({ start: t, end: t, entries: [e], kcal: e.kcal });
  }
  meals.forEach((m, i) => {
    m.gap = i ? m.start - meals[i - 1].end : null;
    m.early = i > 0 && m.gap < MEAL_GAP_MIN;
  });
  return meals;
}

// Zbiór id wpisów należących do posiłków zjedzonych za wcześnie.
export const earlyIds = meals => new Set(meals.filter(m => m.early).flatMap(m => m.entries.map(e => e.id)));

// Ocena godziny nowego wpisu względem posiłków dnia:
//   { kind: "same", meal }           — dopisanie do posiłku, który już jest,
//   { kind: "early", prev, gap, ok } — za wcześnie po poprzednim; `ok` to
//                                       najbliższa dobra godzina,
//   { kind: "tight", next, gap }     — za blisko następnego (dopisywanie
//                                       wstecz): przez ten wpis następny
//                                       posiłek wypadnie za wcześnie,
//   { kind: "ok", prev, gap }        — w porządku (prev null = pierwszy posiłek).
export function checkTime(meals, time) {
  if (!time) return null;
  const t = toMin(time);
  const same = meals.find(m => t >= m.start - SAME_MEAL_MIN && t <= m.end + SAME_MEAL_MIN);
  if (same) return { kind: "same", meal: same };
  const prev = meals.filter(m => m.end < t).pop() || null;
  if (prev && t - prev.end < MEAL_GAP_MIN) return { kind: "early", prev, gap: t - prev.end, ok: prev.end + MEAL_GAP_MIN };
  const next = meals.find(m => m.start > t);
  if (next && next.start - t < MEAL_GAP_MIN) return { kind: "tight", next, gap: next.start - t };
  return { kind: "ok", prev, gap: prev ? t - prev.end : null };
}
