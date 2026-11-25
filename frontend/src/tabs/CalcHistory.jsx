import { INK, NUTRIENT, today, plDate, getBMILabel } from "../lib/ui.js";
import { IconBtn, DeleteBtn } from "../components/buttons.jsx";
import { withRanges, previewFrom } from "../lib/calcRanges.js";

// Wyliczenia BMI i zapotrzebowania mają zakres dat: każde obowiązuje od swojej
// daty do dnia przed następnym (lib/calcRanges.js). Tu jest pole „od kiedy”
// nad przyciskiem kalkulatora i lista wyliczeń z ich zakresami.

const kcal = c => `${c.tdee} kcal`;
const bmi = c => String(c.bmi.toFixed(1)).replace(".", ",");

// Pole daty, od której ma obowiązywać liczone wyliczenie, z podpowiedzią,
// co stanie się z kalendarzem. Data z przeszłości liczy wstecz — np. od
// początku diety sprzed miesiąca.
export function CalcFromField({ calcs, value, onChange, field }) {
  const p = previewFrom(calcs, value);
  const hint = !p ? null
    : p.first ? <>Pierwsze wyliczenie — limit kaloryczny obowiązuje od tego dnia w całym kalendarzu.</>
    : p.replaces ? <>Zastąpi wyliczenie z <b style={{ color: "#ddd" }}>{plDate(p.replaces.validFrom)}</b> ({kcal(p.replaces)}).</>
    : p.after ? <>Od tego dnia zastąpi limit {kcal(p.after)} z wyliczenia z {plDate(p.after.validFrom)}. Dni wcześniejsze zostają przy starym limicie.</>
    : <>Dni od tej daty dostaną limit z tego wyliczenia.</>;
  return (
    <div style={{ marginBottom: 16 }}>
      <label htmlFor="calc-from" style={{ fontSize: 12, color: "#888", display: "block", marginBottom: 6 }}>Obowiązuje od</label>
      <input id="calc-from" type="date" value={value} max={today()} required
        onChange={e => onChange(e.target.value)}
        style={{ ...field, colorScheme: "dark", fontVariantNumeric: "tabular-nums" }}/>
      {hint && (
        <div style={{ fontSize: 11.5, color: INK.soft, lineHeight: 1.5, marginTop: 6 }}>
          {hint}
          {p.until && <> Obowiązuje do <b style={{ color: "#ddd" }}>{plDate(p.until)}</b> — potem działa późniejsze wyliczenie.</>}
        </div>
      )}
    </div>
  );
}

// Lista wyliczeń od najnowszego. ✎ wczytuje wyliczenie do formularza razem
// z jego datą (ponowne „Oblicz” je poprawia), ✕ usuwa — jego dni przejmuje
// wyliczenie wcześniejsze albo zostają bez limitu.
export function CalcHistory({ calcs, isMobile, onEdit, onDelete }) {
  if (!calcs.length) return null;
  const rows = withRanges(calcs).reverse();
  return (
    <div style={{ gridColumn: "1/-1", background: "#161616", border: "1px solid #1e1e1e", borderRadius: 14, padding: isMobile ? 14 : 20 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: "#ccc" }}>Historia wyliczeń</div>
      <div style={{ fontSize: 11, color: INK.soft, marginTop: 2, marginBottom: 10, lineHeight: 1.5 }}>
        Każdy dzień w kalendarzu liczy procent od limitu, który wtedy obowiązywał.
      </div>
      <div role="list">
        {rows.map((c, i) => {
          const info = getBMILabel(c.bmi);
          const current = c.validFrom <= today() && (!c.validTo || c.validTo >= today());
          return (
            <div key={c.id} role="listitem" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 10, alignItems: "center",
              padding: "10px 0", borderTop: i ? "1px solid #1e1e1e" : "none" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, color: "#ddd", fontVariantNumeric: "tabular-nums", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}>
                  <span>od <b>{plDate(c.validFrom)}</b>{c.validTo ? <> do <b>{plDate(c.validTo)}</b></> : null}</span>
                  {current && <span style={{ fontSize: 11, fontWeight: 700, color: "#4ade80", background: "#14351f", borderRadius: 20, padding: "1px 8px" }}>obowiązuje teraz</span>}
                </div>
                <div style={{ fontSize: 12, color: INK.soft, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>
                  <b style={{ color: NUTRIENT.kcal }}>{kcal(c)}</b>
                  {" · "}BMI <b style={{ color: info.color }}>{bmi(c)}</b>
                  {" · "}{String(c.weightKg).replace(".", ",")} kg
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <IconBtn onClick={() => onEdit(c)} title={`Popraw wyliczenie od ${plDate(c.validFrom)}`}>✎</IconBtn>
                <DeleteBtn onDelete={() => onDelete(c.id)} title={`Usuń wyliczenie od ${plDate(c.validFrom)}`}/>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
