// Klient API. Zastąpił shim window.storage — dane nie są już blobem JSON pod
// jednym kluczem, tylko zwykłymi zasobami wystawionymi przez serwer.
import { createOutbox } from "./lib/outbox.js";

const BASE = "/api";

export class ApiError extends Error {
  // `body` — ciało odpowiedzi błędu; 409 z gry „Przekonania" niesie w nim
  // aktualny stan do scalenia.
  constructor(message, status, body = null) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// Żądanie bez odpowiedzi (brak sieci, telefon bez połączenia z VPN, serwer
// leży, minął `timeout`). Przeglądarka zgłasza to gołym „Failed to fetch”;
// tu dostaje polski komunikat i status 0 — kolejka zapisów (lib/outbox.js)
// i ładowanie danych rozpoznają po braku statusu, że to sieć, nie odmowa.
export const NO_CONNECTION = "Brak połączenia z serwerem. Sprawdź internet i Tailscale na tym urządzeniu.";

async function request(path, { method = "GET", body, timeout = 0 } = {}) {
  // Przy połączeniu, które milczy (pakiety giną po drodze), fetch potrafi
  // czekać minutami. Zapisy, które da się odłożyć do kolejki, mają limit.
  const ctrl = timeout ? new AbortController() : null;
  const timer = ctrl && setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: "same-origin",       // ciasteczko sesji
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl?.signal,
    });
  } catch {
    throw new ApiError(NO_CONNECTION, 0);
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // odpowiedź bez ciała — dla części metod to poprawne
  }
  if (!res.ok) throw new ApiError(data?.error || `Błąd ${res.status}`, res.status, data);
  return data;
}

const qs = params =>
  Object.entries(params || {})
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

// Zapisy, które mają przetrwać brak sieci (lib/outbox.js). Klucz to zasób:
// nowszy stan tego samego odhaczenia zastępuje starszy w kolejce.
const storage = (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
export const outbox = createOutbox({ send: (method, path, body) => request(path, { method, body, timeout: 15000 }), storage });

export const api = {
  me: () => request("/auth/me"),
  login: (login, password) => request("/auth/login", { method: "POST", body: { login, password } }),
  logout: () => request("/auth/logout", { method: "POST" }),
  // null = domyślna (stabilizacja)
  setStartTab: startTab => request("/auth/start-tab", { method: "PUT", body: { startTab } }),
  // Klucze zakładek ukrytych na koncie; odpowiedź niesie też zakładkę startową,
  // bo serwer przenosi ją, gdy wypadła z widoku.
  setHiddenTabs: hiddenTabs => request("/auth/tabs", { method: "PUT", body: { hiddenTabs } }),

  habits: () => request("/habits"),
  addHabit: body => request("/habits", { method: "POST", body }),
  patchHabit: (id, body) => request(`/habits/${id}`, { method: "PATCH", body }),
  deleteHabit: id => request(`/habits/${id}`, { method: "DELETE" }),
  logs: (from, to) => request(`/habits/logs?${qs({ from, to })}`),
  // Przez kolejkę: obietnica spełnia się także bez sieci (zapis czeka).
  setLog: (id, day, done) => outbox.put(`log:${id}_${day}`, done ? "PUT" : "DELETE", `/habits/${id}/logs/${day}`),

  // Cele ogólne; każdy wiersz niesie `habitIds` podpiętych nawyków.
  goals: () => request("/goals"),
  addGoal: body => request("/goals", { method: "POST", body }),
  patchGoal: (id, body) => request(`/goals/${id}`, { method: "PATCH", body }),
  deleteGoal: id => request(`/goals/${id}`, { method: "DELETE" }),
  linkHabit: (goalId, habitId, on) => request(`/goals/${goalId}/habits/${habitId}`, { method: on ? "PUT" : "DELETE" }),

  // Profil to ostatnie wyliczenie BMI i zapotrzebowania; `profileCalcs` —
  // wszystkie, z datą, od której każde obowiązuje (limit dnia w kalendarzu).
  profile: () => request("/profile"),
  profileCalcs: () => request("/profile/calcs"),
  addCalc: body => request("/profile/calcs", { method: "POST", body }),
  deleteCalc: id => request(`/profile/calcs/${id}`, { method: "DELETE" }),

  foods: params => request(`/foods?${qs(params)}`),
  foodCategories: () => request("/foods/categories"),
  addFood: body => request("/foods", { method: "POST", body }),
  patchFood: (id, body) => request(`/foods/${id}`, { method: "PATCH", body }),
  deleteFood: id => request(`/foods/${id}`, { method: "DELETE" }),
  // Własna wersja produktu wspólnego — zastępuje go w katalogu tego konta.
  copyFood: id => request(`/foods/${id}/copy`, { method: "POST" }),

  // Dania: własne przepisy (ze składem) i pozycje katalogu oznaczone jako
  // gotowe danie. Wartości odżywcze przepisu liczy serwer ze składników.
  dishes: () => request("/recipes"),
  addRecipe: body => request("/recipes", { method: "POST", body }),
  updateRecipe: (id, body) => request(`/recipes/${id}`, { method: "PUT", body }),
  deleteRecipe: id => request(`/recipes/${id}`, { method: "DELETE" }),
  setDish: (id, isDish) => request(`/recipes/dish/${id}`, { method: "PATCH", body: { isDish } }),

  meals: day => request(`/meals?${qs({ day })}`),
  dailyTotals: year => request(`/meals/daily-totals?${qs({ year })}`),
  // Z `clientId` (App.jsx): bez odpowiedzi w 10 s posiłek idzie do kolejki,
  // a gdyby jednak doszedł, ponowienie z tym samym kluczem go nie zdubluje.
  addMeal: body => request("/meals", { method: "POST", body, timeout: 10000 }),
  updateMeal: (id, body) => request(`/meals/${id}`, { method: "PATCH", body }),
  deleteMeal: id => request(`/meals/${id}`, { method: "DELETE" }),

  measurements: () => request("/measurements"),
  addMeasurement: body => request("/measurements", { method: "POST", body }),
  deleteMeasurement: id => request(`/measurements/${id}`, { method: "DELETE" }),

  principles: () => request("/stability/principles"),
  addPrinciple: body => request("/stability/principles", { method: "POST", body }),
  patchPrinciple: (id, body) => request(`/stability/principles/${id}`, { method: "PATCH", body }),
  deletePrinciple: id => request(`/stability/principles/${id}`, { method: "DELETE" }),
  seedPrinciples: () => request("/stability/principles/seed", { method: "POST" }),
  checkins: days => request(`/stability/checkins?${qs({ days })}`),
  addCheckin: body => request("/stability/checkins", { method: "POST", body }),
  deleteCheckin: id => request(`/stability/checkins/${id}`, { method: "DELETE" }),
  techniqueUses: days => request(`/stability/uses?${qs({ days })}`),
  addTechniqueUse: technique => request("/stability/uses", { method: "POST", body: { technique } }),
  beliefs: () => request("/stability/beliefs"),
  saveBeliefs: (data, base) => request("/stability/beliefs", { method: "PUT", body: { data, base } }),

  avoid: () => request("/avoid"),
  addAvoid: body => request("/avoid", { method: "POST", body }),
  patchAvoid: (id, body) => request(`/avoid/${id}`, { method: "PATCH", body }),
  deleteAvoid: id => request(`/avoid/${id}`, { method: "DELETE" }),

  // Plany treningowe — cały plan w formacie sledzik-plan/1 (shared/planSchema.mjs).
  plans: () => request("/plans"),
  addPlan: plan => request("/plans", { method: "POST", body: plan }),
  updatePlan: (id, plan) => request(`/plans/${id}`, { method: "PUT", body: plan }),
  deletePlan: id => request(`/plans/${id}`, { method: "DELETE" }),
  planLog: date => request(`/plans/log?${qs({ date })}`),
  planHistory: exName => request(`/plans/history?${qs({ exName })}`),
  // Całe docelowe ustawienie pozycji: { planId, dayKey, kind, exIndex, exName, date, done, maxLoad }.
  // Też przez kolejkę — ćwiczenie odhacza się tam, gdzie zasięgu bywa najmniej.
  setPlanLog: body => outbox.put(`plan:${body.planId}|${body.kind}|${body.dayKey}|${body.exIndex}|${body.date}`, "POST", "/plans/log", body),

  anchors: () => request("/anchors"),
  addAnchor: body => request("/anchors", { method: "POST", body }),
  deleteAnchor: id => request(`/anchors/${id}`, { method: "DELETE" }),

  offSearch: q => request(`/off/search?${qs({ q })}`),
  offImport: (code, category) => request("/off/import", { method: "POST", body: { code, category } }),
};
