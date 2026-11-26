import { useState } from "react";
import { INK, NUTRIENT, toISO, today, BF_SCALE, ACTIVITY, plDate , kb, DECIMAL_RE, parseDecimal } from "../lib/ui.js";
import { IconBtn, DeleteBtn, DeleteTextBtn } from "../components/buttons.jsx";
import { TabIntro } from "../components/TabIntro.jsx";
import { FormulaPanel } from "../components/FormulaPanel.jsx";
import { NutrientRings, MeasurementChart } from "../components/charts.jsx";
import { CalYearView } from "../components/calendar.jsx";
import { useApp } from "../lib/appContext.js";
import RecipeEditor from "./RecipeEditor.jsx";
import MealEditor from "./MealEditor.jsx";
import { CalcFromField, CalcHistory } from "./CalcHistory.jsx";
import { previewFrom } from "../lib/calcRanges.js";
import { FOOD_CATEGORIES } from "../../../shared/foodCategories.mjs";
import { mealsOf, earlyIds, checkTime, fmtMin, fmtGap, nowHHMM, MEAL_GAP_MIN } from "../lib/mealGap.js";

// Pole formularza: `width:100%` z box-sizing, bo input typu number bez tego ma
// własną szerokość (~150 px) i siatka auto-fit nie potrafi go ścisnąć —
// na telefonie karta „Twoje dane" wystawała 130 px poza ekran.
const FIELD={width:"100%",boxSizing:"border-box",minWidth:0,background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"9px 12px",color:"#fff",fontSize:14,outline:"none"};

export default function CaloriesTab(){
  const { copyFood, calcs, calcFrom, setCalcFrom, deleteCalc, calcFor, profileToForm, mealStep, setMealStep, mealAdded, mealTime, setMealTime, editMealTime, setEditMealTime, foodCats, addFood, addMeasurement, bf, bfCol, bmiInfo, bmiTab, bmiVal, calDate, calcAll, chartMetric, closeCustomForm, closeModal, customForm, dailyTotals, dayGroups, dayLoading, deleteCatalogFood, deleteMeasurement, editFoodId, editGramsId, dishes, editGramsVal, ensureYear, error, filtered, foodTab, foodsTruncated, importOff, offCat, setOffCat, grams, gramsNum, isMobile, isWide, measForm, measurements, modal, n1, offInfo, offLoading, offQuery, offResults, openGroups, profile, removeEntry, saveCustomFood, saveGrams, search, searchOff, selCat, selFood, serverProfile, setBmiTab, setCalDate, setChartMetric, setCustomForm, setEditGramsId, setEditGramsVal, setError, setGrams, setMeasForm, setFoodTab, setModal, setOffInfo, setOffQuery, setOffResults, setOpenGroups, setProfile, setSearch, setSelCat, setSelFood, setShowCustomForm, setShowMeasForm, showCustomForm, showMeasForm, startEditFood, tdee, todayEntries, totToday }=useApp();
  // Edytor przepisu: null = zamknięty, {} = nowy, obiekt dania = edycja.
  const [recipeEd,setRecipeEd]=useState(null);
  // Posiłki dnia z godzinami i wpisy zjedzone za wcześnie (< 3 h po poprzednim).
  const { updateMealEntries, deleteMealEntries, openAddToMeal } = useApp();
  const meals=mealsOf(todayEntries);
  // Edytowany posiłek to zbiór id wpisów — po zmianie godziny czy gramatury
  // wpisy przychodzą z serwera na nowo, a id zostają te same.
  const [mealEditIds,setMealEditIds]=useState(null);
  const mealEditEntries=mealEditIds?todayEntries.filter(e=>mealEditIds.includes(e.id)):[];
  const early=earlyIds(meals);
  const timeCheck=checkTime(meals,mealTime);
  const warnTime=timeCheck?.kind==="early"||timeCheck?.kind==="tight";
  // W kroku produktów wpisy tego posiłku są już na liście dnia, więc ocena
  // godziny mówi „ten sam posiłek" — czerwień zostaje, jeśli on sam wypadł za wcześnie.
  const mealWarn=warnTime||(timeCheck?.kind==="same"&&timeCheck.meal.early);
  // Samo „," albo „." przechodzi przez filtr pola, ale liczbą nie jest.
  // Produkt wspólny bez prawa edycji (wbudowany; z OFF dla zwykłego konta):
  // wartości tylko do odczytu, zapis zmienia wyłącznie oznaczenie „gotowe
  // danie", a poprawić wartości można we własnej wersji.
  const ro=!!(editFoodId&&customForm.ro);
  const sharedEdit=!!(editFoodId&&!ro&&customForm.source==="off");
  const customOk=ro||customForm.name.trim()!==""&&customForm.cat!==""&&customForm.cal!==""&&Number.isFinite(parseDecimal(customForm.cal));
  // Formularz produktu: nowy (zakładka „Nowy") albo edycja pozycji katalogu.
  const productForm=(
    <div style={{background:"#0a0a0a",borderRadius:12,padding:14,marginBottom:12,border:"1px solid #2a2a2a"}}>
      <div style={{fontSize:13,fontWeight:700,color:"#c084fc",marginBottom:2}}>{ro?"Produkt wspólny (na 100g)":editFoodId?"Edycja produktu (na 100g)":"Nowy produkt (na 100g)"}</div>
      <div style={{fontSize:11,color:INK.soft,marginBottom:10,lineHeight:1.5}}>
        {ro?<>{customForm.source==="builtin"?"Wartości z bazy wbudowanej są wspólne i tylko do odczytu."
              :"Produkt z Open Food Facts jest wspólny dla wszystkich kont — poprawia go administrator."}
            {" "}Inne wartości ustawisz we własnej wersji: zastąpi ten produkt w Twoim katalogu, inni dalej widzą oryginał.</>
          :sharedEdit
          ?"Produkt wspólny — zmiana obejmie wszystkie konta. Wpisy już dodane do dziennika zostają z wartościami z chwili dodania."
          :editFoodId
          ?"Zmiana dotyczy katalogu. Wpisy już dodane do dziennika zostają z wartościami z chwili dodania."
          :"Wymagane są nazwa, kategoria i kalorie. Puste pole składnika liczy się jako zero."}
      </div>
      {/* Dwa pola w rzędzie, w kolejności jak na etykiecie produktu:
          kcal, tłuszcze / węglowodany, błonnik / białko, sól */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,opacity:ro?.55:1}}>
        <input placeholder="Nazwa" aria-label="Nazwa" disabled={ro} value={customForm.name} onChange={e=>setCustomForm(f=>({...f,name:e.target.value}))}
          style={{gridColumn:"1/-1",padding:"8px 12px",borderRadius:8,border:"1px solid #333",background:"#161616",color:"#fff",fontSize:13,outline:"none"}}/>
        <select aria-label="Kategoria" disabled={ro} value={customForm.cat} onChange={e=>setCustomForm(f=>({...f,cat:e.target.value}))}
          style={{gridColumn:"1/-1",padding:"8px 12px",borderRadius:8,border:"1px solid #333",background:"#161616",
            color:customForm.cat?"#fff":INK.muted,fontSize:13,outline:"none",minHeight:isMobile?44:36}}>
          <option value="" disabled>Kategoria…</option>
          {FOOD_CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
        </select>
        {/* Podpis nad polem, nie tylko placeholder — przy edycji pola są
            wypełnione i bez podpisu zostają same liczby. */}
        {[["Kalorie (kcal)","cal",NUTRIENT.kcal],["Tłuszcze (g)","f",NUTRIENT.fat],
          ["Węglowodany (g)","c",NUTRIENT.carbs],["Błonnik (g)","fb",NUTRIENT.fiber],
          ["Białko (g)","p",NUTRIENT.protein],["Sól (g)","s",NUTRIENT.salt]].map(([label,key,color])=>(
          <label key={key} style={{display:"flex",flexDirection:"column",gap:3,minWidth:0,fontSize:11,color}}>
            {label}
            <input type="text" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={label} disabled={ro} value={customForm[key]}
              onChange={e=>{const v=e.target.value;if(DECIMAL_RE.test(v))setCustomForm(f=>({...f,[key]:v}));}}
              style={{padding:"8px 12px",borderRadius:8,border:`1px solid ${customForm[key]!==""?color+"66":"#333"}`,background:"#161616",color:"#fff",fontSize:13,outline:"none"}}/>
          </label>
        ))}
      </div>
      {/* Opcje, które wcześniej siedziały w wierszu katalogu: oznaczenie
          gotowego dania (zapisuje się razem z formularzem) i kasowanie. */}
      {editFoodId&&(
        <button type="button" aria-pressed={!!customForm.dish} onClick={()=>setCustomForm(f=>({...f,dish:!f.dish}))}
          style={{width:"100%",minHeight:44,marginTop:10,borderRadius:8,cursor:"pointer",fontWeight:600,fontSize:13,
            background:customForm.dish?"#10231d":"#161616",border:`1px solid ${customForm.dish?"#5DCAA5":"#333"}`,color:customForm.dish?"#5DCAA5":"#999"}}>
          🍲 {customForm.dish?"Gotowe danie — widoczne w „Dania”":"Oznacz jako gotowe danie"}
        </button>
      )}
      <div style={{display:"flex",gap:8,marginTop:10}}>
        <button onClick={saveCustomFood} disabled={!customOk}
          style={{flex:1,padding:"9px",borderRadius:8,border:"none",
            background:customOk?"#c084fc":"#333",
            color:customOk?"#000":INK.soft,fontWeight:700,fontSize:13,
            cursor:customOk?"pointer":"not-allowed"}}>
          {editFoodId?"💾 Zapisz zmiany":"✅ Zapisz w katalogu"}
        </button>
        <button onClick={closeCustomForm} style={{background:"#222",border:"1px solid #444",borderRadius:8,color:"#aaa",padding:"9px 16px",fontSize:13,cursor:"pointer"}}>Anuluj</button>
      </div>
      {ro&&(
        <button type="button" onClick={copyFood}
          style={{width:"100%",minHeight:44,marginTop:10,borderRadius:8,cursor:"pointer",fontWeight:700,fontSize:13,
            background:"#1c2030",border:"1px solid #2f3550",color:"#8fa6e8"}}>
          📋 Zapisz jako mój produkt
        </button>
      )}
      {editFoodId&&!ro&&(
        <div style={{marginTop:10}}>
          <DeleteTextBtn onDelete={()=>deleteCatalogFood(editFoodId)} label={sharedEdit?"Usuń produkt wspólny (u wszystkich)":"Usuń produkt z katalogu"}/>
        </div>
      )}
    </div>
  );
  const entryActions=e=>editGramsId===e.id?(
    <div style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:4,flexWrap:"wrap",maxWidth:"100%"}}>
      <input autoFocus type="number" step="any" min={0} inputMode="decimal" value={editGramsVal}
        onChange={ev=>setEditGramsVal(ev.target.value)}
        onKeyDown={ev=>{if(ev.key==="Enter")saveGrams(e.id);if(ev.key==="Escape")setEditGramsId(null);}}
        style={{width:72,padding:"5px 8px",borderRadius:7,border:"1px solid #444",background:"#0a0a0a",color:"#fff",fontSize:13,outline:"none"}}/>
      <span style={{fontSize:11,color:"#8a8a8a"}}>g</span>
      <input type="time" value={editMealTime} aria-label="Godzina posiłku"
        onChange={ev=>setEditMealTime(ev.target.value)}
        onKeyDown={ev=>{if(ev.key==="Enter")saveGrams(e.id);if(ev.key==="Escape")setEditGramsId(null);}}
        style={{width:"auto",minWidth:92,padding:"4px 6px",borderRadius:7,border:"1px solid #444",background:"#0a0a0a",color:"#fff",fontSize:13,colorScheme:"dark",outline:"none"}}/>
      <IconBtn onClick={()=>saveGrams(e.id)} title="Zapisz gramaturę" disabled={!(Number(editGramsVal)>0)}
        bg={Number(editGramsVal)>0?"#14351f":"#222"} border={Number(editGramsVal)>0?"#2f6b40":"#333"} color={Number(editGramsVal)>0?"#4ade80":INK.faint}>✓</IconBtn>
      <IconBtn onClick={()=>setEditGramsId(null)} title="Anuluj" bg="#222" border="#333" color="#999">✕</IconBtn>
    </div>
  ):(
    <>
      <IconBtn onClick={()=>{setEditGramsId(e.id);setEditGramsVal(String(e.grams));setEditMealTime(e.eatenAt||"");}} title="Zmień gramaturę lub godzinę" bg="#1c2030" border="#2f3550" color="#8fa6e8">✎</IconBtn>
      <DeleteBtn onDelete={()=>removeEntry(e.id)} title="Usuń wpis"/>
    </>
  );
  // Wpis z kolejki offline: jest na liście i w sumach, ale serwer go jeszcze
  // nie ma. Edycja i usuwanie działają — zmieniają wpis w kolejce.
  const pendingTag=(
    <span title="Dodane bez połączenia — wyśle się samo, gdy wróci sieć"
      style={{flexShrink:0,fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20,whiteSpace:"nowrap",
        background:"#2a2410",border:"1px solid #5a4a1a",color:"#f1d58a"}}>📤 czeka na wysłanie</span>
  );
  // Godzina wpisu jako znaczek; czerwony, gdy posiłek wypadł za wcześnie.
  const timeTag=(t,red)=>(
    <span key={t} title={red?"Za wcześnie — mniej niż 3 h od poprzedniego posiłku":`Godzina posiłku: ${t}`}
      style={{flexShrink:0,fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:20,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap",
        background:red?"#3a1414":"#1e2130",color:red?"#f87171":"#9aa3c0",border:`1px solid ${red?"#b91c1c":"transparent"}`}}>
      {red?"⏳ ":""}{t}
    </span>
  );
  // Godziny pozycji zbiorczej: różne godziny jej wpisów, najwyżej dwie na wierzchu.
  const groupTimes=g=>{
    const by=new Map();
    for(const e of g.entries)if(e.eatenAt)by.set(e.eatenAt,(by.get(e.eatenAt)||false)||early.has(e.id));
    const list=[...by].sort(([a],[b])=>a.localeCompare(b));
    return <>{list.slice(0,2).map(([t,red])=>timeTag(t,red))}{list.length>2&&<span style={{fontSize:10,color:INK.muted,flexShrink:0}}>+{list.length-2}</span>}</>;
  };
  const nowMin=(()=>{const d=new Date();return d.getHours()*60+d.getMinutes();})();
  const nextMeal=meals.length?meals[meals.length-1].end+MEAL_GAP_MIN:null;
  return(<>
    <div>
      <TabIntro eyebrow="KALORIE I SYLWETKA" color="#667eea">
        Licz, co jesz, i zapisuj pomiary. Dzienne zapotrzebowanie wylicza się z profilu w części „BMI & Profil".
      </TabIntro>
      <div style={{display:"flex",gap:4,background:"#161616",borderRadius:10,padding:4,marginBottom:20}}>
        {[["bmi","BMI & Profil"],["tracker","Licznik kalorii"]].map(([k,l])=>(
          <button key={k} onClick={()=>setBmiTab(k)} style={{flex:1,background:bmiTab===k?"#2a2a2a":"transparent",border:"none",borderRadius:8,padding:"9px 8px",color:bmiTab===k?"#fff":INK.soft,fontWeight:600,cursor:"pointer",fontSize:isMobile?13:14}}>{l}</button>
        ))}
      </div>

      {/* BMI. minWidth:0 na dzieciach siatki: bez tego kolumna 1fr rośnie do
          najszerszej niełamliwej linii (wzór tkanki tłuszczowej) i karta
          wystawała 130 px poza ekran telefonu, choć wzory mają własne
          przewijanie. */}
      {bmiTab==="bmi"&&(
        <div style={{display:"grid",gap:16,alignItems:"start",
          gridTemplateColumns:isWide?"minmax(300px,420px) minmax(320px,1fr)":"1fr"}}>
          <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:20,minWidth:0}}>
            <div style={{fontSize:14,fontWeight:700,color:"#ccc",marginBottom:16}}>Twoje dane</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:12,marginBottom:12}}>
              {[["Waga (kg)","weight"],["Wzrost (cm)","height"],["Wiek (lata)","age"]].map(([label,key])=>(
                <div key={key} style={{display:"flex",flexDirection:"column",gap:6,minWidth:0}}>
                  <label htmlFor={`prof-${key}`} style={{fontSize:12,color:"#888"}}>{label}</label>
                  <input id={`prof-${key}`} type="number" step="any" inputMode="decimal" value={profile[key]} onChange={e=>setProfile(p=>({...p,[key]:e.target.value}))}
                    style={FIELD} placeholder={label}/>
                </div>
              ))}
              <div style={{display:"flex",flexDirection:"column",gap:6,minWidth:0}}>
                <label style={{fontSize:12,color:"#888"}}>Płeć</label>
                <select value={profile.sex} onChange={e=>setProfile(p=>({...p,sex:e.target.value}))}
                  style={FIELD}>
                  <option value="M">Mężczyzna</option><option value="F">Kobieta</option>
                </select>
              </div>
            </div>
            {/* Obwody są opcjonalne — bez nich liczy się wszystko poza
                tkanką tłuszczową. Podpowiedzi pomiarowe są przy polach,
                bo metoda jest wrażliwsza na technikę niż na cokolwiek innego. */}
            <div style={{background:"#0d0d0d",border:"1px solid #1e1e1e",borderRadius:10,padding:"12px 13px",marginBottom:16}}>
              <div style={{fontSize:12,fontWeight:600,color:"#aaa",marginBottom:3}}>Obwody — tkanka tłuszczowa (opcjonalnie)</div>
              <div style={{fontSize:11,color:INK.soft,marginBottom:10,lineHeight:1.5}}>Mierz rano, na czczo, po wydechu. Taśma przylega, ale nie wgniata skóry.</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:12}}>
                {[["Szyja (cm)","neck","Poniżej krtani, taśma lekko skośna w dół z przodu."],
                  ["Talia (cm)","waist",profile.sex==="F"?"W najwęższym miejscu tułowia.":"Na wysokości pępka, taśma poziomo."],
                  ...(profile.sex==="F"?[["Biodra (cm)","hips","W najszerszym miejscu pośladków, stopy razem."]]:[])
                ].map(([label,key,hint])=>(
                  <div key={key} style={{display:"flex",flexDirection:"column",gap:6,minWidth:0}}>
                    <label style={{fontSize:12,color:"#888"}}>{label}</label>
                    <input type="number" step="any" inputMode="decimal" value={profile[key]}
                      onChange={e=>setProfile(p=>({...p,[key]:e.target.value}))}
                      style={FIELD} placeholder={label}/>
                    <div style={{fontSize:10.5,color:INK.muted,lineHeight:1.45}}>{hint}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{marginBottom:16}}>
              <label style={{fontSize:12,color:"#888",display:"block",marginBottom:6}}>Poziom aktywności</label>
              <select value={profile.activity} onChange={e=>setProfile(p=>({...p,activity:+e.target.value}))}
                style={FIELD}>
                {ACTIVITY.map((a,i)=><option key={i} value={i}>{a.option} — ×{String(a.factor).replace(".",",")}</option>)}
              </select>
            </div>
            <CalcFromField calcs={calcs} value={calcFrom} onChange={setCalcFrom} field={FIELD}/>
            <button onClick={calcAll} disabled={!calcFrom} style={{width:"100%",padding:"12px",borderRadius:10,border:"none",background:"linear-gradient(135deg,#667eea,#764ba2)",color:"#fff",fontWeight:700,fontSize:15,cursor:"pointer"}}>
              {previewFrom(calcs,calcFrom)?.replaces?"Przelicz to wyliczenie":"Oblicz BMI i zapotrzebowanie"}
            </button>
          </div>
          {bmiVal&&bmiInfo&&(
            <div style={{minWidth:0}}>
            {serverProfile.validFrom&&(
              <div style={{fontSize:12,color:"#aaa",marginBottom:10,background:"#161616",border:"1px solid #1e1e1e",borderRadius:10,padding:"8px 12px"}}>
                Ostatnie wyliczenie — obowiązuje od <b style={{color:"#ddd"}}>{plDate(serverProfile.validFrom)}</b>
              </div>
            )}
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:12}}>
              <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:20,textAlign:"center"}}>
                <div style={{fontSize:12,color:"#888",marginBottom:6}}>Twoje BMI</div>
                <div style={{fontSize:isMobile?40:48,fontWeight:800,color:bmiInfo.color}}>{bmiVal.toFixed(1)}</div>
                <div style={{display:"inline-block",marginTop:6,padding:"3px 14px",borderRadius:20,background:bmiInfo.color+"22",color:bmiInfo.color,fontWeight:700,fontSize:13}}>{bmiInfo.label}</div>
                <div style={{marginTop:12,fontSize:11,color:INK.muted,lineHeight:1.8}}>
                  <div>Niedowaga: &lt;18.5</div><div>Norma: 18.5–24.9</div><div>Nadwaga: 25–29.9</div><div>Otyłość: ≥30</div>
                </div>
              </div>
              <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:20,textAlign:"center"}}>
                <div style={{fontSize:12,color:"#888",marginBottom:6}}>Dzienne zapotrzebowanie</div>
                <div style={{fontSize:isMobile?40:48,fontWeight:800,color:NUTRIENT.kcal}}>{tdee}</div>
                <div style={{color:"#888",fontSize:13,marginBottom:12}}>kcal / dzień</div>
                <div style={{background:"#0a0a0a",borderRadius:10,padding:10}}>
                  <div style={{fontSize:11,color:INK.soft,marginBottom:8}}>Sugerowane makro:</div>
                  <div style={{display:"flex",justifyContent:"space-around"}}>
                    {[["Białko",serverProfile.targets.proteinG+"g",NUTRIENT.protein],["Węgl.",serverProfile.targets.carbsG+"g",NUTRIENT.carbs],["Tłuszcze",serverProfile.targets.fatG+"g",NUTRIENT.fat]].map(([n,v,c])=>(
                      <div key={n} style={{textAlign:"center"}}><div style={{fontSize:16,fontWeight:800,color:c}}>{v}</div><div style={{fontSize:10,color:INK.muted}}>{n}</div></div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            {bf&&(
              <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:20,marginTop:12}}>
                <div style={{display:"grid",gridTemplateColumns:isWide?"minmax(200px,260px) 1fr":"1fr",gap:18,alignItems:"start"}}>
                  <div style={{textAlign:"center"}}>
                    <div style={{fontSize:12,color:"#888",marginBottom:6}}>Tkanka tłuszczowa</div>
                    <div style={{fontSize:isMobile?40:48,fontWeight:800,color:bfCol}}>{String(bf.pct).replace(".",",")}<span style={{fontSize:24}}> %</span></div>
                    <div style={{display:"inline-block",marginTop:6,padding:"3px 14px",borderRadius:20,background:bfCol+"22",color:bfCol,fontWeight:700,fontSize:13}}>{bf.category}</div>
                    <div style={{marginTop:10,fontSize:11,color:INK.soft}}>± 3–4 p.p. — tyle wynosi błąd metody</div>
                  </div>
                  <div>
                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:10,marginBottom:14}}>
                      <div style={{background:"#0a0a0a",borderRadius:10,padding:"10px 12px"}}>
                        <div style={{fontSize:19,fontWeight:800,color:NUTRIENT.fat}}>{String(bf.fatMassKg).replace(".",",")} kg</div>
                        <div style={{fontSize:10.5,color:INK.soft,marginTop:2}}>masa tłuszczu</div>
                      </div>
                      <div style={{background:"#0a0a0a",borderRadius:10,padding:"10px 12px"}}>
                        <div style={{fontSize:19,fontWeight:800,color:NUTRIENT.protein}}>{String(bf.leanMassKg).replace(".",",")} kg</div>
                        <div style={{fontSize:10.5,color:INK.soft,marginTop:2}}>masa beztłuszczowa</div>
                      </div>
                    </div>
                    {bf.milestones.length>0&&(
                      <div style={{marginBottom:14}}>
                        <div style={{fontSize:11,color:"#888",marginBottom:6}}>
                          Masa ciała przy niższym poziomie, jeśli masa beztłuszczowa się nie zmieni:
                        </div>
                        <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                          {bf.milestones.map(m=>(
                            <span key={m.pct} style={{background:"#0a0a0a",border:"1px solid #262626",borderRadius:20,padding:"4px 12px",fontSize:12,color:"#bbb"}}>
                              {m.pct} % → <b style={{color:"#e8e8e8"}}>{String(m.weightKg).replace(".",",")} kg</b>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:6}}>
                      {(BF_SCALE[serverProfile.sex]||BF_SCALE.M).map(([label,range,color])=>(
                        <div key={label} style={{display:"flex",alignItems:"center",gap:7,fontSize:11,
                          color:label===bf.category?"#e8e8e8":INK.muted,fontWeight:label===bf.category?700:400}}>
                          <span style={{width:8,height:8,borderRadius:2,background:color,flexShrink:0,opacity:label===bf.category?1:0.5}}/>
                          {label} <span style={{color:INK.faint}}>{range}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {serverProfile?.bmr&&<FormulaPanel profile={serverProfile}/>}
            </div>
          )}
          <CalcHistory calcs={calcs} isMobile={isMobile} onDelete={deleteCalc}
            onEdit={c=>{setProfile(profileToForm(c));setCalcFrom(c.validFrom);
              requestAnimationFrame(()=>document.getElementById("calc-from")?.scrollIntoView({block:"center",behavior:"smooth"}));}}/>
          <div style={{gridColumn:"1/-1",background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:isMobile?14:20}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginBottom:12}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"#ccc"}}>Historia pomiarów</div>
                <div style={{fontSize:11,color:INK.soft,marginTop:2}}>
                  Każde „Oblicz" zapisuje też pomiar z dnia, od którego obowiązuje wyliczenie. Metoda US Navy ma błąd ±3–4 p.p. — liczy się przebieg, nie pojedynczy odczyt.
                </div>
              </div>
              <div style={{display:"flex",gap:3,background:"#0f0f0f",borderRadius:8,padding:3,flexShrink:0}}>
                {[["weightKg","Waga"],["bodyFatPct","Tkanka tł."],["waistCm","Talia"]].map(([k,l])=>(
                  <button key={k} onClick={()=>setChartMetric(k)}
                    style={{background:chartMetric===k?"#2a2a2a":"transparent",border:"none",borderRadius:6,
                      padding:"5px 11px",color:chartMetric===k?"#fff":INK.soft,fontWeight:600,fontSize:12,cursor:"pointer"}}>{l}</button>
                ))}
              </div>
            </div>

            <MeasurementChart rows={measurements} metric={chartMetric} isMobile={isMobile}/>

            {measurements.length>0&&(
              <div style={{marginTop:16,borderTop:"1px solid #1e1e1e",paddingTop:12}}>
                {/* Widok tabelaryczny — każda liczba z wykresu jest też do odczytania tekstem. */}
                <div style={{display:"grid",gridTemplateColumns:"minmax(72px,1fr) repeat(3,minmax(44px,1fr)) auto",
                  gap:6,fontSize:10,color:INK.soft,fontWeight:700,letterSpacing:"0.06em",padding:"0 2px 6px"}}>
                  <span>DATA</span><span style={{textAlign:"right"}}>WAGA</span>
                  <span style={{textAlign:"right"}}>TALIA</span><span style={{textAlign:"right"}}>TK. TŁ.</span><span/>
                </div>
                <div style={{maxHeight:200,overflowY:"auto"}}>
                  {[...measurements].reverse().map(r=>(
                    <div key={r.id} style={{display:"grid",gridTemplateColumns:"minmax(72px,1fr) repeat(3,minmax(44px,1fr)) auto",
                      gap:6,alignItems:"center",padding:"5px 2px",borderTop:"1px solid #151515",fontSize:12,fontVariantNumeric:"tabular-nums"}}>
                      <span style={{color:"#bbb"}}>{plDate(r.day)}</span>
                      <span style={{textAlign:"right",color:"#e8e8e8"}}>{r.weightKg!=null?`${r.weightKg} kg`:"—"}</span>
                      <span style={{textAlign:"right",color:"#8a8a8a"}}>{r.waistCm!=null?`${r.waistCm} cm`:"—"}</span>
                      <span style={{textAlign:"right",color:"#8a8a8a"}}>{r.bodyFatPct!=null?`${String(r.bodyFatPct).replace(".",",")} %`:"—"}</span>
                      <DeleteBtn onDelete={()=>deleteMeasurement(r.id)} title="Usuń pomiar" size={22}/>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showMeasForm?(
              <div style={{background:"#0f0f0f",border:"1px solid #2a2a2a",borderRadius:10,padding:12,marginTop:12}}>
                <div style={{fontSize:12,fontWeight:600,color:"#aaa",marginBottom:8}}>Pomiar z innego dnia</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,marginBottom:10}}>
                  <input type="date" value={measForm.day} max={today()}
                    onChange={e=>setMeasForm(f=>({...f,day:e.target.value}))}
                    style={{background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"8px 10px",color:"#fff",fontSize:13,colorScheme:"dark",outline:"none"}}/>
                  {[["Waga (kg)","weight"],["Szyja (cm)","neck"],["Talia (cm)","waist"],
                    ...(profile.sex==="F"?[["Biodra (cm)","hips"]]:[])].map(([label,key])=>(
                    <input key={key} type="number" step="any" inputMode="decimal" placeholder={label} value={measForm[key]}
                      onChange={e=>setMeasForm(f=>({...f,[key]:e.target.value}))}
                      style={{background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"8px 10px",color:"#fff",fontSize:13,outline:"none"}}/>
                  ))}
                </div>
                <div style={{display:"flex",gap:8}}>
                  <button onClick={addMeasurement} disabled={!measForm.day||!(measForm.weight||measForm.neck||measForm.waist||measForm.hips)}
                    style={{flex:1,background:measForm.day&&(measForm.weight||measForm.neck||measForm.waist||measForm.hips)?"#8d4fbc":"#222",
                      color:measForm.day&&(measForm.weight||measForm.neck||measForm.waist||measForm.hips)?"#fff":INK.muted,
                      border:"none",borderRadius:8,padding:"9px 16px",fontWeight:700,fontSize:13,cursor:"pointer"}}>Zapisz pomiar</button>
                  <button onClick={()=>setShowMeasForm(false)} style={{background:"#222",border:"1px solid #444",borderRadius:8,color:"#aaa",padding:"9px 16px",fontSize:13,cursor:"pointer"}}>Anuluj</button>
                </div>
                <div style={{fontSize:10.5,color:INK.muted,marginTop:8,lineHeight:1.5}}>
                  Jeden pomiar na dzień — ponowny zapis tej samej daty nadpisuje poprzedni.
                </div>
              </div>
            ):(
              <button onClick={()=>{setMeasForm(f=>({...f,day:today()}));setShowMeasForm(true);}}
                style={{width:"100%",marginTop:12,padding:"10px",borderRadius:10,border:"2px dashed #333",
                  background:"transparent",color:"#888",fontWeight:600,fontSize:13,cursor:"pointer"}}>
                + Dopisz pomiar z innego dnia
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tracker */}
      {bmiTab==="tracker"&&(
        <div style={{display:"grid",gap:16,alignItems:"start",
          gridTemplateColumns:isWide?"minmax(260px,320px) minmax(300px,1fr) minmax(290px,370px)":"1fr"}}>

          {/* lewa kolumna — postęp dnia. Na telefonie idzie za produktami:
              pierwszy ekran licznika ma pokazywać przycisk dodawania, nie 500 px pierścieni. */}
          <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:16,order:isWide?0:2,minWidth:0}}>
            <div style={{fontWeight:700,fontSize:14,marginBottom:14,color:"#ccc"}}>Postęp dnia</div>
            <NutrientRings totals={totToday} targets={calcFor(calDate)?.targets}/>
            {calcs.length>0&&!calcFor(calDate)&&(
              <div style={{fontSize:11.5,color:INK.soft,lineHeight:1.5,marginTop:12,textAlign:"center"}}>
                Ten dzień jest sprzed pierwszego wyliczenia, więc nie ma limitu.
                Policz BMI z wcześniejszą datą w „BMI &amp; Profil”, żeby go objąć.
              </div>
            )}
          </div>

          {/* środkowa kolumna — produkty dnia */}
          <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:16,minWidth:0}}>
          <div style={{marginBottom:14}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginBottom:10}}>
              <div style={{display:"flex",alignItems:"center",gap:6,flex:"1 1 auto",justifyContent:isMobile?"space-between":"flex-start"}}>
                <button onClick={()=>{const d=new Date(calDate+"T00:00:00");d.setDate(d.getDate()-1);setCalDate(toISO(d));}} style={{background:"#222",border:"none",borderRadius:8,color:"#aaa",cursor:"pointer",fontSize:16,width:isMobile?44:30,height:isMobile?44:30,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>‹</button>
                <div style={{textAlign:"center",minWidth:118}}>
                  <div style={{fontWeight:700,fontSize:15,textTransform:"capitalize"}}>{(()=>{const t=today();if(calDate===t)return"Dzisiaj";const y=new Date();y.setDate(y.getDate()-1);if(calDate===toISO(y))return"Wczoraj";return new Date(calDate+"T00:00:00").toLocaleDateString("pl-PL",{weekday:"short",day:"numeric",month:"short"});})()}</div>
                  <div style={{fontSize:11,color:INK.soft}}>{dayGroups.length} produktów{todayEntries.length!==dayGroups.length?` · ${todayEntries.length} wpisów`:""}</div>
                </div>
                <button onClick={()=>{if(calDate>=today())return;const d=new Date(calDate+"T00:00:00");d.setDate(d.getDate()+1);setCalDate(toISO(d));}} disabled={calDate>=today()} style={{background:calDate>=today()?"#161616":"#222",border:"none",borderRadius:8,color:calDate>=today()?INK.faint:"#aaa",cursor:calDate>=today()?"default":"pointer",fontSize:16,width:isMobile?44:30,height:isMobile?44:30,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>›</button>
              </div>
              <button onClick={()=>setModal(true)} style={{background:"linear-gradient(135deg,#667eea,#764ba2)",color:"#fff",border:"none",borderRadius:10,padding:isMobile?"11px 16px":"8px 16px",fontWeight:700,fontSize:13,cursor:"pointer",flexShrink:0,width:isMobile?"100%":"auto"}}>➕ Dodaj posiłek</button>
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <input type="date" value={calDate} max={today()} onChange={e=>e.target.value&&setCalDate(e.target.value)} style={{background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"6px 10px",color:"#fff",fontSize:12,colorScheme:"dark",outline:"none"}}/>
              {calDate!==today()&&<button onClick={()=>setCalDate(today())} style={{background:"#222",border:"1px solid #444",borderRadius:8,color:"#aaa",fontSize:12,padding:"6px 12px",cursor:"pointer"}}>↩ Wróć do dziś</button>}
            </div>
          </div>
            {dayLoading&&todayEntries.length===0&&(
              <div style={{textAlign:"center",padding:"36px 0",color:INK.muted,fontSize:13}}>Ładowanie…</div>
            )}
            {!dayLoading&&todayEntries.length===0&&(
              <div style={{textAlign:"center",padding:"36px 0",color:INK.muted}}>
                <div style={{fontSize:30,marginBottom:10}}>🍽️</div>
                <div style={{fontSize:13}}>Brak produktów tego dnia.</div>
              </div>
            )}
            {todayEntries.length>0&&(
              <div style={{marginTop:12,borderTop:"1px solid #1e1e1e",paddingTop:12}}>
                {/* Posiłki dnia po godzinach — tu widać odstępy; za wcześnie = czerwony. */}
                {meals.length>0&&(
                  <div style={{marginBottom:12,paddingBottom:12,borderBottom:"1px solid #1e1e1e"}}>
                    <div style={{fontSize:11,color:INK.muted,marginBottom:6}}>Posiłki · zalecany odstęp min. 3 h · dotknij, żeby zmienić</div>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      {meals.map(m=>(
                        <button key={m.start} type="button" onClick={()=>setMealEditIds(m.entries.map(e=>e.id))}
                          aria-label={`Posiłek o ${fmtMin(m.start)}, ${Math.round(m.kcal)} kcal${m.early?", za wcześnie":""} — zmień`}
                          style={{fontSize:11.5,lineHeight:1.4,padding:"4px 9px",borderRadius:8,maxWidth:"100%",boxSizing:"border-box",overflowWrap:"anywhere",textAlign:"left",cursor:"pointer",
                            background:m.early?"#2a1010":"#0d0f16",border:`1px solid ${m.early?"#dc2626":"#262a38"}`,color:m.early?"#fca5a5":"#c9c9c9"}}>
                          <b style={{fontVariantNumeric:"tabular-nums",color:m.early?"#f87171":"#f0f0f0"}}>{fmtMin(m.start)}</b> · {Math.round(m.kcal)} kcal
                          {m.early&&<> · ⏳ za wcześnie, {fmtGap(m.gap)} po poprzednim</>}
                          <span aria-hidden="true" style={{marginLeft:6,color:INK.faint}}>✎</span>
                        </button>
                      ))}
                    </div>
                    {calDate===today()&&nextMeal<24*60&&(
                      <div style={{fontSize:11.5,color:INK.soft,marginTop:7}}>
                        {nextMeal<=nowMin
                          ?<>Na kolejny posiłek już pora (od <b style={{color:"#4ade80"}}>{fmtMin(nextMeal)}</b>).</>
                          :<>Kolejny posiłek najwcześniej o <b style={{color:"#f0f0f0"}}>{fmtMin(nextMeal)}</b>.</>}
                      </div>
                    )}
                  </div>
                )}
                {dayGroups.map((g,gi)=>{
                  const multi=g.entries.length>1;
                  const open=!!openGroups[g.key];
                  return(
                    <div key={g.key} style={{padding:"7px 0",borderBottom:gi<dayGroups.length-1?"1px solid #1a1a1a":"none"}}>
                      {/* flexWrap: przy „Na pewno?" albo edycji gramatury akcje
                          schodzą do drugiego wiersza zamiast wypychać kartę poza ekran */}
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
                        <div style={{flex:"1 1 110px",minWidth:0}}>
                          <div style={{fontSize:13,fontWeight:600,display:"flex",alignItems:"center",gap:6}}>
                            <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{g.name}</span>
                            {multi&&(
                              <button onClick={()=>setOpenGroups(o=>({...o,[g.key]:!o[g.key]}))}
                                title={open?"Zwiń wpisy":"Pokaż pojedyncze wpisy"}
                                style={{flexShrink:0,background:"#222",border:"1px solid #333",borderRadius:20,color:"#999",
                                  cursor:"pointer",fontSize:10,fontWeight:700,padding:"1px 7px"}}>
                                ×{g.entries.length} {open?"▾":"▸"}
                              </button>
                            )}
                          </div>
                          {/* Godzina w drugiej linii — przy nazwie zabierała jej połowę szerokości na telefonie. */}
                          <div style={{fontSize:11,color:INK.muted,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>{g.entries.some(e=>e.pending)&&pendingTag}{groupTimes(g)}<span>{n1(g.grams)}g · T:{n1(g.fatG)}g W:{n1(g.carbsG)}g B:{n1(g.proteinG)}g Bł:{n1(g.fiberG)}g Sól:{n1(g.saltG)}g</span></div>
                        </div>
                        <div style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:8,flexWrap:"wrap",flexShrink:0,marginLeft:"auto",maxWidth:"100%",minWidth:0}}>
                          <span style={{fontSize:14,fontWeight:700,color:NUTRIENT.kcal}}>{Math.round(g.kcal)} kcal</span>
                          {!multi&&entryActions(g.entries[0])}
                        </div>
                      </div>
                      {multi&&open&&(
                        <div style={{marginTop:6,paddingLeft:10,borderLeft:"2px solid #222"}}>
                          {g.entries.map(e=>(
                            <div key={e.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"5px 0",flexWrap:"wrap"}}>
                              <div style={{fontSize:11,color:INK.soft,flex:"1 1 100px",minWidth:0,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                                {e.pending&&pendingTag}
                                {e.eatenAt&&timeTag(e.eatenAt,early.has(e.id))}
                                {n1(e.grams)}g · T:{n1(e.fatG)}g W:{n1(e.carbsG)}g B:{n1(e.proteinG)}g
                              </div>
                              <div style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:8,flexWrap:"wrap",flexShrink:0,marginLeft:"auto",maxWidth:"100%",minWidth:0}}>
                                <span style={{fontSize:12,fontWeight:700,color:NUTRIENT.kcal}}>{Math.round(e.kcal)} kcal</span>
                                {entryActions(e)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {/* prawa kolumna — historia */}
          <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:16,order:isWide?0:3,minWidth:0}}>
            <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:"#ccc"}}>📅 Historia kalorii</div>
            <CalYearView calLogs={dailyTotals} limitFor={d=>calcFor(d)?.tdee??null} onYear={ensureYear} onPickDay={d=>{if(d<=today())setCalDate(d);}}/>
          </div>
        </div>
      )}
    </div>
    {mealEditIds&&mealEditEntries.length>0&&(
      <MealEditor key={mealEditIds.join(",")} entries={mealEditEntries} dayEntries={todayEntries} isMobile={isMobile} error={error} setError={setError}
        onClose={()=>setMealEditIds(null)}
        onTime={t=>updateMealEntries(mealEditIds,{eatenAt:t})}
        onGrams={(id,g)=>updateMealEntries([id],{grams:g})}
        onDelete={id=>deleteMealEntries([id])}
        onDeleteAll={()=>{deleteMealEntries(mealEditIds);setMealEditIds(null);}}
        onAdd={()=>{const t=mealEditEntries.map(e=>e.eatenAt).filter(Boolean).sort()[0]||"";setMealEditIds(null);openAddToMeal(t,mealEditEntries);}}/>
    )}
    {modal&&(
      <div role="dialog" aria-modal="true" aria-label="Dodaj posiłek" tabIndex={-1}
        style={{position:"fixed",inset:0,background:"rgba(0,0,0,.6)",zIndex:999,display:"flex",alignItems:isMobile?"flex-end":"center",justifyContent:"center",padding:isMobile?0:20}}
        onClick={e=>{if(e.target===e.currentTarget)closeModal();}}>
        {/* na telefonie panel dolny, na desktopie wyśrodkowane okno */}
        <div style={{background:"#161616",borderRadius:isMobile?"20px 20px 0 0":16,padding:isMobile?"20px 16px calc(20px + env(safe-area-inset-bottom))":24,width:"100%",maxWidth:600,maxHeight:isMobile?"88vh":"85vh",overflowY:"auto",boxShadow:"0 -8px 40px rgba(0,0,0,.4)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
            <h3 style={{margin:0,fontSize:17,fontWeight:700}}>Dodaj posiłek</h3>
            {/* Jedyne wyjście z okna na telefonie — pełny cel dotyku, nie 32 px.
                Przy zablokowanym przewijaniu strony nietrafienie w ✕ zostawia
                użytkownika w oknie, z którego nie ma jak wyjść. */}
            <button onClick={closeModal} aria-label="Zamknij" style={{background:"#222",border:"none",borderRadius:10,color:"#aaa",fontSize:18,cursor:"pointer",width:44,height:44,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>✕</button>
          </div>
          {/* Baner błędu strony leży pod przyciemnionym tłem — tu musi być własny,
              inaczej nieudany import z OFF czy zapis produktu wyglądają na „nic". */}
          {error&&(
            <div style={{background:"#2a0f0f",border:"1px solid #6b2020",borderRadius:10,padding:"9px 12px",marginBottom:12,
              color:"#f87171",fontSize:13,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
              <span>{error}</span>
              <button onClick={()=>setError("")} aria-label="Zamknij" style={{background:"none",border:"none",color:"#f87171",cursor:"pointer",fontSize:16,flexShrink:0}}>✕</button>
            </div>
          )}
          {/* Krok 1: godzina. Odstęp od poprzedniego posiłku widać, zanim
              wybierze się pierwszy produkt — za wcześnie to czerwone pole,
              komunikat i przycisk, ale dalej można przejść: to zalecenie. */}
          {mealStep==="time"&&(
            <div>
              <label htmlFor="meal-time" style={{display:"block",fontSize:13,fontWeight:600,color:"#aaa",marginBottom:8}}>O której jesz?</label>
              <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:12}}>
                <input id="meal-time" type="time" value={mealTime} autoFocus={!isMobile} onChange={e=>setMealTime(e.target.value)}
                  onKeyDown={e=>{if(e.key==="Enter")setMealStep("products");}}
                  style={{width:"auto",minWidth:130,maxWidth:"100%",minHeight:48,padding:"6px 12px",borderRadius:10,fontSize:20,fontWeight:700,
                    fontVariantNumeric:"tabular-nums",colorScheme:"dark",outline:"none",
                    border:`1px solid ${warnTime?"#dc2626":"#333"}`,background:warnTime?"#2a1010":"#0a0a0a",color:warnTime?"#fca5a5":"#fff"}}/>
                {calDate===today()&&(
                  <button type="button" onClick={()=>setMealTime(nowHHMM())}
                    style={{minHeight:44,background:"transparent",border:"1px solid #333",borderRadius:10,color:"#ccc",fontSize:13,padding:"0 14px",cursor:"pointer"}}>Teraz</button>
                )}
                {mealTime&&(
                  <button type="button" onClick={()=>setMealTime("")}
                    style={{minHeight:44,background:"transparent",border:"1px solid #333",borderRadius:10,color:INK.soft,fontSize:13,padding:"0 14px",cursor:"pointer"}}>bez godziny</button>
                )}
              </div>
              {!mealTime&&<div style={{fontSize:12,color:INK.soft,marginBottom:12}}>Bez godziny posiłek nie liczy się do odstępów.</div>}
              {timeCheck?.kind==="early"&&(
                <div role="alert" style={{background:"#2a1010",border:"1px solid #dc2626",borderRadius:10,padding:"10px 12px",marginBottom:12,fontSize:13,color:"#fca5a5",lineHeight:1.5}}>
                  <b style={{color:"#f87171"}}>⏳ Jeszcze za wcześnie na posiłek.</b> Od poprzedniego ({fmtMin(timeCheck.prev.end)}) minęło dopiero {fmtGap(timeCheck.gap)} — zalecane minimum to 3 h
                  {timeCheck.ok<24*60?<>, czyli od <b style={{color:"#fff"}}>{fmtMin(timeCheck.ok)}</b>.</>:"."}
                </div>
              )}
              {timeCheck?.kind==="tight"&&(
                <div role="alert" style={{background:"#2a1010",border:"1px solid #dc2626",borderRadius:10,padding:"10px 12px",marginBottom:12,fontSize:13,color:"#fca5a5",lineHeight:1.5}}>
                  <b style={{color:"#f87171"}}>⏳ Za blisko następnego posiłku.</b> Do posiłku z {fmtMin(timeCheck.next.start)} zostaje tylko {fmtGap(timeCheck.gap)} — zalecane minimum to 3 h.
                </div>
              )}
              {timeCheck?.kind==="same"&&(
                <div style={{fontSize:12.5,color:timeCheck.meal.early?"#f87171":INK.soft,marginBottom:12}}>
                  Dopiszesz produkty do posiłku z {fmtMin(timeCheck.meal.start)}{timeCheck.meal.early?" — ten posiłek wypadł za wcześnie.":"."}
                </div>
              )}
              {timeCheck?.kind==="ok"&&(
                <div style={{fontSize:12.5,color:"#4ade80",marginBottom:12}}>
                  {timeCheck.prev?`✓ ${fmtGap(timeCheck.gap)} od poprzedniego posiłku (${fmtMin(timeCheck.prev.end)}).`:"✓ Pierwszy posiłek tego dnia."}
                </div>
              )}
              {meals.length>0&&(
                <div style={{fontSize:11.5,color:INK.muted,marginBottom:14,lineHeight:1.6}}>
                  Posiłki tego dnia: {meals.map(m=>(
                    <span key={m.start} style={{color:m.early?"#f87171":"#bbb",fontVariantNumeric:"tabular-nums",marginRight:8,whiteSpace:"nowrap"}}>{fmtMin(m.start)}</span>
                  ))}
                </div>
              )}
              <button type="button" onClick={()=>setMealStep("products")}
                style={{width:"100%",minHeight:48,borderRadius:12,border:"none",cursor:"pointer",color:"#fff",fontWeight:700,fontSize:15,
                  background:warnTime?"linear-gradient(135deg,#b91c1c,#7f1d1d)":"linear-gradient(135deg,#667eea,#764ba2)"}}>
                {warnTime?"⏳ Dalej mimo to — wybierz produkty":"Dalej — wybierz produkty →"}
              </button>
            </div>
          )}
          {mealStep==="products"&&(<>
          {/* Krok 2: produkty. Nagłówek trzyma godzinę posiłku; zmienić ją
              można, dopóki nic nie zostało dopisane — później przez ✎ na liście. */}
          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:10,padding:"8px 10px",borderRadius:10,
            background:mealWarn?"#2a1010":"#0d0f16",border:`1px solid ${mealWarn?"#dc2626":"#262a38"}`}}>
            <span style={{fontSize:13.5,fontWeight:700,color:mealWarn?"#fca5a5":"#f0f0f0",flex:"1 1 auto",minWidth:0}}>
              🕐 {mealTime?<>Posiłek o <span style={{fontVariantNumeric:"tabular-nums"}}>{mealTime}</span></>:"Posiłek bez godziny"}
              {mealWarn&&<span style={{fontSize:11.5,fontWeight:600,color:"#f87171"}}> · ⏳ za wcześnie</span>}
            </span>
            {mealAdded.length===0&&(
              <button type="button" onClick={()=>setMealStep("time")}
                style={{minHeight:36,background:"transparent",border:"1px solid #333",borderRadius:8,color:"#ccc",fontSize:12,padding:"0 12px",cursor:"pointer"}}>zmień godzinę</button>
            )}
          </div>
          {mealAdded.length>0&&(
            <div style={{background:"#0d0f16",border:"1px solid #1e2130",borderRadius:10,padding:"8px 10px",marginBottom:10}}>
              <div style={{fontSize:11,color:INK.muted,marginBottom:4}}>W tym posiłku</div>
              {mealAdded.map(e=>(
                <div key={e.id} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12.5,padding:"2px 0"}}>
                  <span style={{minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",color:"#ddd"}}>{e.pending&&<span title="Czeka na wysłanie" aria-label="czeka na wysłanie">📤 </span>}{e.name} · {n1(e.grams)} g</span>
                  <span style={{flexShrink:0,color:NUTRIENT.kcal,fontWeight:700}}>{Math.round(e.kcal)} kcal</span>
                </div>
              ))}
              <div style={{display:"flex",alignItems:"center",gap:8,marginTop:8,borderTop:"1px solid #1e2130",paddingTop:8}}>
                <span style={{flex:1,fontSize:12.5,color:"#bbb"}}>Razem <b style={{color:NUTRIENT.kcal}}>{Math.round(mealAdded.reduce((a,e)=>a+e.kcal,0))} kcal</b></span>
                <button type="button" onClick={closeModal}
                  style={{minHeight:40,padding:"0 16px",borderRadius:10,border:"none",background:"#14351f",color:"#4ade80",fontWeight:700,fontSize:13,cursor:"pointer"}}>✓ Gotowe</button>
              </div>
            </div>
          )}
          <div style={{display:"flex",gap:4,background:"#0a0a0a",borderRadius:10,padding:3,marginBottom:10}}>
            {/* Trzy zakładki na 360 px: po ~104 px na przycisk, więc na telefonie
                krótkie etykiety. Wysokość 44 px — to cel dotyku, nie ozdoba. */}
            {[["local","📦 Katalog","📦 Baza lokalna"],["dish","🍲 Dania","🍲 Dania i przepisy"],["new","➕ Nowy","➕ Nowy produkt"]].map(([key,krotka,dluga])=>(
              <button key={key} aria-pressed={foodTab===key}
                onClick={()=>{setSelFood(null);setOffInfo(null);setOffResults(key==="new"?[]:null);closeCustomForm();setFoodTab(key);}}
                style={{flex:1,minHeight:44,background:foodTab===key?"#2a2a2a":"transparent",border:"none",borderRadius:8,padding:"7px 4px",
                  color:foodTab===key?"#fff":INK.soft,fontWeight:600,cursor:"pointer",fontSize:12,
                  whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{isMobile?krotka:dluga}</button>
            ))}
          </div>

          {foodTab==="new"&&showCustomForm?productForm:foodTab==="new"?(
            <div style={{marginBottom:10}}>
              {/* Trzecia zakładka służy wyłącznie do zakładania produktów
                  w katalogu — ręcznie albo z Open Food Facts. Do dziennika
                  dodaje się już z katalogu, do którego okno samo przechodzi. */}
              <button onClick={()=>{setSelFood(null);setShowCustomForm(true);}}
                style={{width:"100%",minHeight:44,padding:"9px",borderRadius:10,border:"2px dashed #c084fc",background:"transparent",color:"#c084fc",fontWeight:700,fontSize:13,cursor:"pointer",marginBottom:12}}>
                ✍️ Wpisz produkt ręcznie
              </button>
              <div style={{fontSize:12,fontWeight:600,color:"#aaa",marginBottom:6}}>albo znajdź w Open Food Facts</div>
              <div style={{display:"flex",gap:8,marginBottom:6}}>
                <input value={offQuery} onChange={e=>setOffQuery(e.target.value)}
                  onKeyDown={e=>e.key==="Enter"&&searchOff()}
                  placeholder="🔍 Nazwa produktu, np. jogurt naturalny"
                  style={{flex:1,padding:"10px 14px",borderRadius:10,border:"1px solid #333",background:"#0a0a0a",color:"#fff",fontSize:14,outline:"none"}}/>
                <button onClick={searchOff} disabled={offLoading||offQuery.trim().length<2}
                  style={{background:offQuery.trim().length>1?"#667eea":"#222",color:offQuery.trim().length>1?"#fff":INK.muted,
                    border:"none",borderRadius:10,padding:"0 16px",fontWeight:700,fontSize:13,flexShrink:0,
                    cursor:offQuery.trim().length>1?"pointer":"not-allowed"}}>
                  {offLoading?"⏳":"Szukaj"}
                </button>
              </div>
              <div style={{fontSize:11,color:INK.muted,lineHeight:1.5}}>
                Wybierz wynik, sprawdź kategorię i dodaj go do katalogu. Wartości odżywcze
                da się potem poprawić w katalogu (✎).
              </div>
              {/* Open Food Facts zwraca wszystko, co pasuje do któregokolwiek słowa —
                  serwer zostawia tylko trafienia w co najmniej dwa. Bez tej linijki
                  krótsza lista wyglądałaby jak pusta baza. */}
              {offInfo&&offInfo.dropped>0&&(
                <div style={{fontSize:11,color:INK.soft,lineHeight:1.5,marginTop:4}}>
                  Pasować musi {offInfo.need===1?"co najmniej 1 słowo":"co najmniej 2 słowa"} z zapytania.
                  Odrzuconych luźnych trafień: {offInfo.dropped}.
                </div>
              )}
            </div>
          ):foodTab==="dish"?(
            <div style={{marginBottom:10}}>
              <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Szukaj dania…"
                aria-label="Szukaj dania"
                style={{width:"100%",padding:"10px 14px",borderRadius:10,border:"1px solid #333",background:"#0a0a0a",color:"#fff",fontSize:14,marginBottom:8,boxSizing:"border-box",outline:"none"}}/>
              <button onClick={()=>setRecipeEd({})}
                style={{width:"100%",minHeight:44,padding:"10px",borderRadius:10,border:"2px dashed #5DCAA566",background:"transparent",color:"#5DCAA5",fontWeight:700,fontSize:13,cursor:"pointer",marginBottom:8}}>
                ＋ Nowy przepis
              </button>
              <div style={{fontSize:11,color:INK.muted,lineHeight:1.5}}>
                Przepis liczy kalorie i makro z kilku produktów katalogu. Obok niego stoją
                gotowe dania z bazy — te oznaczone 🍲 w katalogu.
              </div>
            </div>
          ):(
            <>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Szukaj produktu…"
            style={{width:"100%",padding:"10px 14px",borderRadius:10,border:"1px solid #333",background:"#0a0a0a",color:"#fff",fontSize:14,marginBottom:10,boxSizing:"border-box",outline:"none"}}/>
          <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:8,marginBottom:10}}>
            {["Wszystkie",...foodCats.map(c=>c.category)].map(cat=>(
              <button key={cat} onClick={()=>setSelCat(cat)} style={{whiteSpace:"nowrap",padding:"5px 10px",borderRadius:20,border:"none",cursor:"pointer",fontSize:11,fontWeight:600,background:selCat===cat?"#667eea":"#222",color:selCat===cat?"#fff":INK.soft}}>{cat.replace(/^.\s/,"")}</button>
            ))}
          </div>
            </>
          )}
          {(foodTab==="local"||foodTab==="dish")&&editFoodId&&productForm}
          {/* Serwer oddaje najwyżej `limit` produktów. Bez tej linijki katalog
              urywałby się po cichu i wyglądało to jak brakujący produkt. */}
          {foodTab==="local"&&foodsTruncated&&(
            <div style={{fontSize:11,color:"#c8a24a",lineHeight:1.5,marginBottom:8}}>
              Katalog jest dłuższy, niż się mieści — wpisz nazwę, żeby zawęzić listę.
            </div>
          )}
          {!(foodTab==="new"&&showCustomForm)&&(
          <div style={{maxHeight:220,overflowY:"auto",border:"1px solid #2a2a2a",borderRadius:10,marginBottom:14}}>
            {offLoading&&<div style={{padding:20,textAlign:"center",color:"#667eea"}}>⏳ Pytam Open Food Facts…</div>}
            {!offLoading&&filtered.length===0&&(
              <div style={{padding:20,textAlign:"center",color:INK.muted}}>
                {foodTab==="new"?(offQuery?"Brak wyników w Open Food Facts":"Wpisz nazwę i kliknij Szukaj")
                  :foodTab==="dish"?"Nie masz jeszcze żadnego dania — zacznij od „Nowy przepis”."
                  :"Brak wyników"}
              </div>
            )}
            {filtered.map(f=>(
              <div key={f.offCode||f.id} {...kb(()=>{setSelFood(f);if(f.offCode)setOffCat(f.category);})} aria-pressed={!!selFood&&(selFood.offCode||selFood.id)===(f.offCode||f.id)} style={{padding:"10px 14px",cursor:"pointer",borderBottom:"1px solid #1a1a1a",background:selFood&&(selFood.offCode||selFood.id)===(f.offCode||f.id)?"#1a1030":"transparent",
                display:"grid",gridTemplateColumns:"minmax(0,9fr) minmax(min-content,1fr)",columnGap:8}}>
                {/* Wiersz 90/10: z lewej opis produktu, z prawej kolumna akcji.
                    Prawa kolumna nie schodzi poniżej szerokości przycisku
                    (44 px na telefonie, szerzej przy „Na pewno?") — 10% z 360 px
                    to za mało na cel dotyku, więc wtedy resztę bierze opis.
                    minmax(0,…) — długa nazwa nie rozpycha wiersza poza kartę. */}
                {/* Jeden kontener, dwie linie: 1) nazwa, źródło, kategoria,
                    2) makroskładniki na 100 g. Obie linie bez zawijania — nadmiar
                    ucięty „…", pełna nazwa w dymku. */}
                <div style={{minWidth:0,alignSelf:"center"}}>
                  <div style={{fontSize:13,display:"flex",alignItems:"center",gap:6,minWidth:0}}>
                    <span title={f.name} style={{fontWeight:600,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{f.name}</span>
                    {f.source==="builtin"&&<span style={{fontSize:10,background:"#444",color:"#ddd",padding:"1px 5px",borderRadius:4,fontWeight:700,flexShrink:0}}>BAZA</span>}
                    {f.source==="custom"&&<span style={{fontSize:10,background:"#c084fc",color:"#000",padding:"1px 5px",borderRadius:4,fontWeight:700,flexShrink:0}}>WŁASNY</span>}
                    {(f.source==="off"||f.offCode)&&<span style={{fontSize:10,background:"#667eea",color:"#000",padding:"1px 5px",borderRadius:4,fontWeight:700,flexShrink:0}}>OFF</span>}
                    {f.source==="recipe"&&<span style={{fontSize:10,background:"#5DCAA5",color:"#06231a",padding:"1px 5px",borderRadius:4,fontWeight:700,flexShrink:0}}>PRZEPIS</span>}
                    {/* Kategoria kurczy się pierwsza — nazwa jest ważniejsza. */}
                    <span style={{fontSize:11,color:INK.muted,minWidth:0,flexShrink:4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{f.category}</span>
                  </div>
                  <div style={{fontSize:11,color:INK.muted,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    <span style={{fontWeight:700,color:NUTRIENT.kcal}}>{f.kcal} kcal</span>
                    {` · B:${n1(f.proteinG)}g W:${n1(f.carbsG)}g T:${n1(f.fatG)}g Bł:${n1(f.fiberG)}g Sól:${n1(f.saltG)}g`}
                  </div>
                </div>
                {/* Prawa część: tylko edycja. Oznaczenie dania i kasowanie są
                    w widoku edycji — trzy przyciski w pionie wyznaczały
                    wysokość wiersza. Przepis ma własny edytor. */}
                <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",justifyContent:"center"}}>
                  {foodTab!=="new"&&(f.source==="recipe"
                    ?<IconBtn size={23} onClick={()=>setRecipeEd(f)} title="Edytuj przepis" bg="#1c2030" border="#2f3550" color="#8fa6e8">✎</IconBtn>
                    :<IconBtn size={23} onClick={()=>startEditFood(f)} title="Edytuj produkt" bg={editFoodId===f.id?"#2a1a3a":"#1c2030"} border={editFoodId===f.id?"#c084fc":"#2f3550"} color={editFoodId===f.id?"#c084fc":"#8fa6e8"}>✎</IconBtn>)}
                </div>
              </div>
            ))}
          </div>
          )}
          {foodTab==="new"&&selFood&&!showCustomForm&&(
            <div style={{background:"#0a0a0a",borderRadius:12,padding:12,marginBottom:12}}>
              <div style={{fontSize:13,fontWeight:600,marginBottom:8,overflow:"hidden",textOverflow:"ellipsis"}}>{selFood.name}</div>
              <label htmlFor="off-cat" style={{fontSize:12,color:"#888",display:"block",marginBottom:6}}>Kategoria w katalogu</label>
              <select id="off-cat" value={offCat} onChange={e=>setOffCat(e.target.value)}
                style={{...FIELD,minHeight:isMobile?44:36,marginBottom:10}}>
                {FOOD_CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
              <button onClick={importOff}
                style={{width:"100%",padding:"13px",borderRadius:12,border:"none",background:"linear-gradient(135deg,#667eea,#764ba2)",color:"#fff",fontWeight:700,fontSize:15,cursor:"pointer"}}>
                ➕ Dodaj do katalogu
              </button>
            </div>
          )}
          {foodTab!=="new"&&selFood&&(
            <div style={{background:"#0a0a0a",borderRadius:12,padding:12,marginBottom:12}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
                <label style={{fontSize:13,fontWeight:600,color:"#888",whiteSpace:"nowrap"}}>Ilość (g):</label>
                <input type="number" value={grams} min={0} step="any" inputMode="decimal"
                  onChange={e=>setGrams(e.target.value)}
                  style={{width:90,padding:"7px 10px",borderRadius:8,border:`1px solid ${grams!==""&&!(gramsNum>0)?"#6b2020":"#333"}`,background:"#161616",color:"#fff",fontSize:14,outline:"none"}}/>
                {!(gramsNum>0)&&<span style={{fontSize:11,color:INK.soft}}>Wpisz ilość większą od zera</span>}
              </div>
              <div style={{display:"flex",gap:8}}>
                {[["Kcal",Math.round(selFood.kcal*gramsNum/100),NUTRIENT.kcal],["B",(selFood.proteinG*gramsNum/100).toFixed(1)+"g",NUTRIENT.protein],["W",(selFood.carbsG*gramsNum/100).toFixed(1)+"g",NUTRIENT.carbs],["T",(selFood.fatG*gramsNum/100).toFixed(1)+"g",NUTRIENT.fat]].map(([k,v,c])=>(
                  <div key={k} style={{flex:1,textAlign:"center",background:"#161616",borderRadius:8,padding:"8px 4px"}}>
                    <div style={{fontSize:15,fontWeight:800,color:c}}>{v}</div>
                    <div style={{fontSize:10,color:INK.muted}}>{k}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {foodTab!=="new"&&<button onClick={addFood} disabled={!selFood||!(gramsNum>0)} style={{width:"100%",padding:"13px",borderRadius:12,border:"none",background:selFood&&gramsNum>0?"linear-gradient(135deg,#667eea,#764ba2)":"#222",color:selFood&&gramsNum>0?"#fff":INK.muted,fontWeight:700,fontSize:15,cursor:selFood&&gramsNum>0?"pointer":"not-allowed"}}>
            ➕ Dodaj do posiłku
          </button>}
          </>)}
        </div>
      </div>
    )}
    {/* Edytor przepisu leży nad oknem produktu (z-index 1000 vs 999) — wybór
        składników musi przykryć listę, z której właśnie wybierasz. */}
    {recipeEd&&(
      <RecipeEditor initial={recipeEd.id?recipeEd:null}
        onClose={row=>{setRecipeEd(null);if(row)setSelFood(row);}}/>
    )}
  </>);
}
