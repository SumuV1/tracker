// Zakresy dat wyliczeń BMI i zapotrzebowania. Wyliczenie obowiązuje od
// `validFrom` do dnia przed kolejnym; dni przed pierwszym nie mają limitu.
// `calcs` przychodzą z serwera posortowane od najstarszego
// (GET /api/profile/calcs), daty to „RRRR-MM-DD”, więc porównanie tekstowe
// jest porównaniem dat.

const prevDay = iso => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// Wyliczenie w mocy danego dnia albo null.
export function calcFor(calcs, day) {
  let hit = null;
  for (const c of calcs) { if (c.validFrom <= day) hit = c; else break; }
  return hit;
}

// Każde wyliczenie z ostatnim dniem obowiązywania (`validTo`, null = do dziś
// i dalej).
export function withRanges(calcs) {
  return calcs.map((c, i) => ({ ...c, validTo: calcs[i + 1] ? prevDay(calcs[i + 1].validFrom) : null }));
}

// Co zrobi nowe wyliczenie od `from` — do podpowiedzi pod polem daty:
//   first    — pierwsze wyliczenie, limit od tej daty w całym kalendarzu,
//   replaces — wyliczenie z tego samego dnia, które zostanie zastąpione,
//   after    — wyliczenie, które dotąd obowiązywało od tej daty (jego zakres
//              skończy się dzień wcześniej),
//   until    — ostatni dzień nowego wyliczenia, gdy później jest kolejne.
export function previewFrom(calcs, from) {
  if (!from) return null;
  const replaces = calcs.find(c => c.validFrom === from) || null;
  const later = calcs.find(c => c.validFrom > from) || null;
  const before = replaces ? null : calcFor(calcs, from);
  return { first: calcs.length === 0, replaces, after: before, until: later ? prevDay(later.validFrom) : null };
}

// Kolor kratki kalendarza dla dnia: `pct` to kcal / limit tego dnia.
// Bez limitu (dzień przed pierwszym wyliczeniem) — osobny, neutralny kolor,
// żeby nie udawać procentu, którego nie da się policzyć.
export const NO_LIMIT = "#3b4256";
export function dayLevel(kcal, limit) {
  if (!kcal) return { key: "empty", pct: null };
  if (!limit) return { key: "nolimit", pct: null };
  const pct = kcal / limit;
  const key = pct <= 0.5 ? "lt50" : pct <= 0.85 ? "lt85" : pct <= 1 ? "lt100" : pct <= 1.2 ? "lt120" : "over";
  return { key, pct };
}
