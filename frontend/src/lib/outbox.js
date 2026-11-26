// Kolejka zapisów, które mają przetrwać brak sieci: odhaczenia nawyków,
// dziennik planu treningowego i dodane posiłki. Na siłowni czy w piwnicy
// zasięg znika akurat wtedy, gdy się odhacza — zmiana ma zostać na ekranie
// i dojść na serwer sama, gdy sieć wróci.
//
// Każdy wpis to CAŁY docelowy stan jednego zasobu (PUT/DELETE odhaczenia,
// pełne ustawienie pozycji planu, posiłek z kluczem `clientId`, który serwer
// rozpoznaje przy ponowieniu), więc wysłanie go dwa razy nic nie psuje,
// a nowszy wpis o tym samym kluczu po prostu zastępuje starszy w kolejce —
// trzy szybkie tapnięcia to jedno żądanie z ostatnim stanem.
//
// Kolejka leży w localStorage pod kontem użytkownika: przeładowanie strony
// czy zamknięcie aplikacji bez sieci jej nie gubi. Wysyłka po kolei, od
// najstarszego; brak sieci albo 5xx zatrzymuje ją i ponawia z rosnącą
// przerwą, 401 czeka na ponowne zalogowanie, inny 4xx wyrzuca wpis
// i zgłasza błąd (serwer go nie przyjmie, ile razy by nie próbować).

const storeKey = uid => `sledzik:outbox:${uid}`;
const RETRY_MIN = 2000, RETRY_MAX = 60000;

export function createOutbox({ send, storage = null, timers = globalThis } = {}) {
  let uid = null, queue = [], seq = 0;
  let flushing = null, retryTimer = null, retryDelay = RETRY_MIN;
  let state = { pending: 0, offline: false, blocked: false };
  let onDropped = () => {}, onAuth = () => {}, onSent = () => {};
  const listeners = new Set();

  const save = () => {
    if (!uid || !storage) return;
    try { queue.length ? storage.setItem(storeKey(uid), JSON.stringify(queue)) : storage.removeItem(storeKey(uid)); }
    catch { /* prywatne okno albo pełny dysk — kolejka zostaje w pamięci */ }
  };
  const emit = patch => {
    state = { ...state, ...patch, pending: queue.length };
    for (const fn of listeners) fn(state);
  };
  const schedule = () => {
    timers.clearTimeout(retryTimer);
    retryTimer = timers.setTimeout(() => { retryTimer = null; flush(); }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
  };

  async function drain() {
    while (queue.length) {
      const e = queue[0];
      try {
        await send(e.method, e.path, e.body);
      } catch (err) {
        const status = err?.status;
        if (!status || status >= 500) { emit({ offline: true }); schedule(); return; }
        if (status === 401) { emit({ blocked: true }); onAuth(err); return; }
        queue = queue.filter(x => x.id !== e.id); save();
        onDropped(err, e);
        continue;
      }
      // W trakcie wysyłki ten sam klucz mógł dostać nowszy stan — wtedy
      // wpis ma już inne id i zostaje w kolejce do wysłania.
      queue = queue.filter(x => x.id !== e.id); save();
      retryDelay = RETRY_MIN;
      emit({ offline: false, blocked: false });
      onSent(e);
    }
  }

  function flush() {
    if (!uid || flushing) return flushing || Promise.resolve();
    timers.clearTimeout(retryTimer); retryTimer = null;
    flushing = drain().finally(() => { flushing = null; });
    return flushing;
  }

  return {
    // Konto, którego kolejkę obsługujemy (null przy wylogowaniu). Kolejka
    // innego konta zostaje w localStorage i czeka na jego zalogowanie.
    start(userId, { dropped, auth, sent } = {}) {
      timers.clearTimeout(retryTimer); retryTimer = null; retryDelay = RETRY_MIN;
      uid = userId; onDropped = dropped || (() => {}); onAuth = auth || (() => {}); onSent = sent || (() => {});
      queue = [];
      if (uid && storage) {
        try { queue = JSON.parse(storage.getItem(storeKey(uid))) || []; } catch { queue = []; }
      }
      seq = queue.reduce((m, e) => Math.max(m, e.id), 0);
      emit({ offline: false, blocked: false });
      return flush();
    },
    // Dopisuje stan zasobu i od razu próbuje wysłać. Zwraca obietnicę
    // spełnianą po próbie wysyłki — także wtedy, gdy wpis czeka na sieć.
    put(key, method, path, body = null) {
      const entry = { id: ++seq, key, method, path, body };
      const at = queue.findIndex(e => e.key === key);
      if (at >= 0) queue[at] = entry; else queue.push(entry);
      save(); emit({});
      return flush();
    },
    // Wycofuje czekający zapis (np. posiłek usunięty, zanim doszedł).
    // Wpis właśnie wysyłany może jeszcze dojść — wtedy zobaczy go
    // przeładowanie po `sent`, jak każdy inny zapisany.
    remove(key) {
      const before = queue.length;
      queue = queue.filter(e => e.key !== key);
      if (queue.length !== before) { save(); emit({}); }
    },
    flush,
    pending: () => queue.slice(),
    state: () => state,
    subscribe(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); },
  };
}

// Nakłada czekające zapisy na dane z serwera (albo z kopii offline), żeby
// przeładowanie bez sieci nie „cofało” odhaczeń, które jeszcze nie doszły.
// `map` to odhaczenia w kształcie App.jsx: { "<idNawyku>_<dzień>": true }.
export function overlayLogs(map, pending) {
  const out = { ...map };
  for (const e of pending) {
    if (!e.key.startsWith("log:")) continue;
    const k = e.key.slice(4);
    if (e.method === "PUT") out[k] = true; else delete out[k];
  }
  return out;
}

// To samo dla dziennika planu z dnia `date`; `keyOf` buduje klucz pozycji
// tak jak App.jsx (plan|rodzaj|dzień|pozycja).
export function overlayPlanLog(map, pending, date, keyOf) {
  const out = { ...map };
  for (const e of pending) {
    const b = e.body;
    if (!e.key.startsWith("plan:") || b?.date !== date) continue;
    const k = keyOf(b.planId, b.kind, b.dayKey, b.exIndex);
    if (b.done || b.maxLoad != null) out[k] = { ...out[k], ...b }; else delete out[k];
  }
  return out;
}

// Posiłki z kolejki (klucz „meal:<clientId>”) jako wpisy dnia `day`, dopisane
// do tego, co przyszło z serwera. Mają `pending: true` i id „p:<clientId>”,
// żeby lista mogła je oznaczyć, a edycja trafiła do kolejki, nie do API.
// Wpis, który serwer już ma (ten sam `clientId`), nie dubluje się.
export const MEAL_KEY = "meal:";
// UUID v4; `randomUUID` jest tylko w bezpiecznym kontekście (HTTPS, localhost).
export function newClientId(cryptoApi = globalThis.crypto) {
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  const b = cryptoApi.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const pendingMealId = clientId => `p:${clientId}`;
export function pendingMeals(pending) {
  return pending.filter(e => e.key.startsWith(MEAL_KEY))
    .map(e => ({ ...e.body, id: pendingMealId(e.body.clientId), pending: true }));
}
export function overlayMeals(entries, pending, day) {
  const saved = entries.filter(e => !e.pending);
  const known = new Set(saved.map(e => e.clientId).filter(Boolean));
  return [...saved,
    ...pendingMeals(pending).filter(m => m.day === day && !known.has(m.clientId))];
}
// Sumy dzienne kalendarza z doliczonymi posiłkami z kolejki.
export function overlayTotals(totals, pending) {
  const out = { ...totals };
  for (const m of pendingMeals(pending)) out[m.day] = (out[m.day] || 0) + Math.round(m.kcal);
  return out;
}
