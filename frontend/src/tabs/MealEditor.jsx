import { useState } from "react";
import { INK, NUTRIENT, DECIMAL_RE, parseDecimal } from "../lib/ui.js";
import { IconBtn, DeleteBtn, DeleteTextBtn } from "../components/buttons.jsx";
import { mealsOf, checkTime, fmtMin, fmtGap } from "../lib/mealGap.js";

// Edycja zapisanego posiłku: wszystkie wpisy o tej samej porze (lib/mealGap.js
// łączy wpisy do 30 min od siebie). Godzina zmienia się dla całego posiłku
// naraz, gramatura i usuwanie — per produkt, dopisywanie otwiera „Dodaj
// posiłek” od razu na kroku produktów z godziną tego posiłku.
//
// `entries` to aktualne wpisy posiłku (po każdej zmianie przychodzą świeże
// z serwera), `dayEntries` — wszystkie wpisy dnia, do sprawdzenia odstępów
// względem POZOSTAŁYCH posiłków.
export default function MealEditor({ entries, dayEntries, isMobile, error, setError, onClose, onTime, onGrams, onDelete, onDeleteAll, onAdd }) {
  const n1 = v => Math.round(v * 10) / 10;
  const start = entries.map(e => e.eatenAt).filter(Boolean).sort()[0] || "";
  const [time, setTime] = useState(start);
  const [grams, setGrams] = useState({});           // id → wpisywana gramatura
  const ids = new Set(entries.map(e => e.id));
  const others = mealsOf(dayEntries.filter(e => !ids.has(e.id)));
  const check = time && time !== start ? checkTime(others, time) : null;
  const warn = check?.kind === "early" || check?.kind === "tight";
  const total = entries.reduce((a, e) => a + e.kcal, 0);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Posiłek o ${start}`} tabIndex={-1}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", zIndex: 999, display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: "#161616", borderRadius: isMobile ? "20px 20px 0 0" : 16, padding: isMobile ? "20px 16px calc(20px + env(safe-area-inset-bottom))" : 24,
        width: "100%", maxWidth: 600, maxHeight: isMobile ? "88vh" : "85vh", overflowY: "auto", boxShadow: "0 -8px 40px rgba(0,0,0,.5)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            Posiłek o <span style={{ fontVariantNumeric: "tabular-nums" }}>{start}</span>
          </h3>
          <button onClick={onClose} aria-label="Zamknij" style={{ background: "#222", border: "none", borderRadius: 10, color: "#aaa", fontSize: 18, cursor: "pointer",
            width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>✕</button>
        </div>
        {error && (
          <div style={{ background: "#2a0f0f", border: "1px solid #6b2020", borderRadius: 10, padding: "9px 12px", marginBottom: 12,
            color: "#f87171", fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Zamknij komunikat" style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer", fontSize: 16, flexShrink: 0 }}>✕</button>
          </div>
        )}

        {/* ── godzina całego posiłku ── */}
        <label htmlFor="meal-edit-time" style={{ display: "block", fontSize: 12, fontWeight: 600, color: INK.soft, marginBottom: 6 }}>Godzina posiłku</label>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <input id="meal-edit-time" type="time" value={time} onChange={e => setTime(e.target.value)}
            style={{ width: "auto", minWidth: 130, maxWidth: "100%", minHeight: 48, padding: "6px 12px", borderRadius: 10, fontSize: 20, fontWeight: 700,
              fontVariantNumeric: "tabular-nums", colorScheme: "dark", outline: "none",
              border: `1px solid ${warn ? "#dc2626" : "#333"}`, background: warn ? "#2a1010" : "#0a0a0a", color: warn ? "#fca5a5" : "#fff" }}/>
          {time && time !== start && (
            <button type="button" onClick={() => onTime(time)}
              style={{ minHeight: 48, padding: "0 16px", borderRadius: 10, border: "none", cursor: "pointer", fontWeight: 700, fontSize: 13.5,
                background: warn ? "#7f1d1d" : "#14351f", color: warn ? "#fecaca" : "#4ade80" }}>
              {warn ? "⏳ Zmień mimo to" : "✓ Zmień godzinę"}
            </button>
          )}
        </div>
        {check?.kind === "early" && (
          <div role="alert" style={{ fontSize: 12.5, color: "#fca5a5", lineHeight: 1.5, marginBottom: 12 }}>
            ⏳ Tylko {fmtGap(check.gap)} po posiłku z {fmtMin(check.prev.end)} — zalecane minimum to 3 h
            {check.ok < 24 * 60 ? <>, czyli od <b style={{ color: "#fff" }}>{fmtMin(check.ok)}</b>.</> : "."}
          </div>
        )}
        {check?.kind === "tight" && (
          <div role="alert" style={{ fontSize: 12.5, color: "#fca5a5", lineHeight: 1.5, marginBottom: 12 }}>
            ⏳ Do posiłku z {fmtMin(check.next.start)} zostanie tylko {fmtGap(check.gap)} — zalecane minimum to 3 h.
          </div>
        )}
        {check?.kind === "same" && (
          <div style={{ fontSize: 12.5, color: INK.soft, marginBottom: 12 }}>
            Połączy się z posiłkiem z {fmtMin(check.meal.start)}.
          </div>
        )}
        {check?.kind === "ok" && (
          <div style={{ fontSize: 12.5, color: "#4ade80", marginBottom: 12 }}>
            {check.prev ? `✓ ${fmtGap(check.gap)} od poprzedniego posiłku (${fmtMin(check.prev.end)}).` : "✓ Pierwszy posiłek tego dnia."}
          </div>
        )}

        {/* ── produkty ── */}
        <div style={{ fontSize: 12, fontWeight: 600, color: INK.soft, margin: "6px 0 4px" }}>Produkty</div>
        <div style={{ background: "#0d0f16", border: "1px solid #1e2130", borderRadius: 10, padding: "4px 10px", marginBottom: 12 }}>
          {entries.map((e, i) => {
            const raw = grams[e.id] ?? String(n1(e.grams)).replace(".", ",");
            const g = parseDecimal(raw);
            const changed = g > 0 && Math.abs(g - e.grams) > 1e-9;
            return (
              <div key={e.id} style={{ padding: "8px 0", borderBottom: i < entries.length - 1 ? "1px solid #1e2130" : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "#eee", minWidth: 0, overflowWrap: "anywhere" }}>{e.name}</span>
                  <span style={{ flexShrink: 0, fontSize: 13, fontWeight: 700, color: NUTRIENT.kcal }}>{Math.round(e.kcal)} kcal</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <input value={raw} inputMode="decimal" aria-label={`${e.name} — gramatura`}
                    onChange={ev => { if (DECIMAL_RE.test(ev.target.value)) setGrams(s => ({ ...s, [e.id]: ev.target.value })); }}
                    onKeyDown={ev => { if (ev.key === "Enter" && changed) onGrams(e.id, g); }}
                    style={{ width: 84, minHeight: 36, padding: "4px 8px", borderRadius: 8, border: `1px solid ${changed ? "#667eea" : "#333"}`,
                      background: "#0a0a0a", color: "#fff", fontSize: 14, outline: "none", fontVariantNumeric: "tabular-nums" }}/>
                  <span style={{ fontSize: 12, color: INK.soft }}>g</span>
                  <span style={{ fontSize: 11, color: INK.muted, flex: 1, minWidth: 0 }}>
                    B {n1(e.proteinG)} · W {n1(e.carbsG)} · T {n1(e.fatG)}
                  </span>
                  {changed && (
                    <IconBtn onClick={() => onGrams(e.id, g)} title="Zapisz gramaturę" bg="#14351f" border="#2f6b40" color="#4ade80">✓</IconBtn>
                  )}
                  <DeleteBtn onDelete={() => onDelete(e.id)} title={`Usuń ${e.name} z posiłku`}/>
                </div>
              </div>
            );
          })}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #1e2130", padding: "8px 0 4px", fontSize: 12.5, color: "#bbb" }}>
            <span>Razem</span><b style={{ color: NUTRIENT.kcal }}>{Math.round(total)} kcal</b>
          </div>
        </div>

        <button type="button" onClick={onAdd}
          style={{ width: "100%", minHeight: 48, borderRadius: 12, border: "none", cursor: "pointer", color: "#fff", fontWeight: 700, fontSize: 15,
            background: "linear-gradient(135deg,#667eea,#764ba2)", marginBottom: 10 }}>
          ➕ Dodaj produkt do tego posiłku
        </button>
        <DeleteTextBtn onDelete={onDeleteAll} label="Usuń cały posiłek"/>
      </div>
    </div>
  );
}
