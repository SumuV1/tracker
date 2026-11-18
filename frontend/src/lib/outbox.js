// Kolejka zapisów, które mają przetrwać brak sieci: odhaczenia nawyków
// i dziennik planu treningowego. Na siłowni czy w piwnicy zasięg znika
// akurat wtedy, gdy się odhacza — zmiana ma zostać na ekranie i dojść na
// serwer sama, gdy sieć wróci.
//
// Każdy wpis to CAŁY docelowy stan jednego zasobu (PUT/DELETE odhaczenia,
// pełne ustawienie pozycji planu), więc wysłanie go dwa razy nic nie psuje,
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
  let onDropped = () => {}, onAuth = () => {};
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
    start(userId, { dropped, auth } = {}) {
      timers.clearTimeout(retryTimer); retryTimer = null; retryDelay = RETRY_MIN;
      uid = userId; onDropped = dropped || (() => {}); onAuth = auth || (() => {});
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
