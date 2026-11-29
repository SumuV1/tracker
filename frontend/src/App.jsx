import { useState, useEffect, useCallback, useRef } from "react";
import { api, outbox } from "./api.js";
import { overlayLogs, overlayPlanLog, overlayMeals, overlayTotals, MEAL_KEY, pendingMealId, newClientId } from "./lib/outbox.js";
import { STATE_MAP } from "./stability.js";
import { MOBILE, NARROW, WIDE, XWIDE, useMedia, CATEGORIES, FONT, INK, BG, toISO, today, getLast7, getBMILabel, bfColor, plDate, parseDecimal } from "./lib/ui.js";
import { LoginScreen } from "./components/LoginScreen.jsx";
import { Herring } from "./components/Herring.jsx";
import { AppContext } from "./lib/appContext.js";
import { FOOD_CATEGORIES } from "../../shared/foodCategories.mjs";
import { TABS, HOME, START_OPTIONS, useRoute, parseRoute, visibleTabs, homeFor, calPath, habPath, stabPath } from "./lib/router.js";
import { nowHHMM } from "./lib/mealGap.js";
import { calcFor as calcOn } from "./lib/calcRanges.js";
import HabitsTab from "./tabs/Habits.jsx";
import CaloriesTab from "./tabs/Calories.jsx";
import StabilityTab from "./tabs/Stability.jsx";
import { MuscleMap } from "./tabs/Muscles.jsx";

// ── MAIN ──────────────────────────────────────────────────────────────────
export default function App() {
  const isMobile=useMedia(MOBILE);
  const isNarrow=useMedia(NARROW);
  const isWide=useMedia(WIDE);
  const isXWide=useMedia(XWIDE);
  const [habits,setHabits]=useState([]);
  const [habitLogs,setHabitLogs]=useState({});
  const [editTimeId,setEditTimeId]=useState(null);
  const [editNameId,setEditNameId]=useState(null);
  const [editNameVal,setEditNameVal]=useState("");
  const [showForm,setShowForm]=useState(false);
  const [newName,setNewName]=useState("");
  const [newCat,setNewCat]=useState("Zdrowie");
  const [newTime,setNewTime]=useState("");
  // Grafik: długość bloku i to, czy nawyk jest obowiązkowy (pełny blok)
  // czy opcjonalny (blok w paski).
  const [newDuration,setNewDuration]=useState(30);
  const [newRequired,setNewRequired]=useState(true);
  const [progressView,setProgressView]=useState({});
  // Kategoria wybrana w sześciokącie nawyków; null = wszystkie.
  const [habCat,setHabCat]=useState(null);
  // Cele ogólne: { id, name, category, note, deadline, achievedAt, habitIds }.
  // Kategoria wybrana w sześciokącie celów jest osobna od tej z nawyków —
  // przełączanie widoków nie ma przestawiać rozwiniętej sekcji w drugim.
  const [goals,setGoals]=useState([]);
  const [goalCat,setGoalCat]=useState(null);
  const [showSettings,setShowSettings]=useState(false);

  const [user,setUser]=useState(null);
  const [loginNotice,setLoginNotice]=useState("");
  const [authChecked,setAuthChecked]=useState(false);
  const [profile,setProfile]=useState({weight:"",height:"",age:"",sex:"M",activity:1,neck:"",waist:"",hips:""});
  // Serwer → pola formularza. Używane przy starcie i po każdym pomiarze z dzisiaj,
  // bo ten przepisuje się do profilu — formularz obok musi to zobaczyć, inaczej
  // kolejne „Oblicz" nadpisałoby pomiar starą wagą.
  const profileToForm=p=>({
    weight:p.weightKg??"",height:p.heightCm??"",age:p.ageYears??"",
    sex:p.sex||"M",activity:p.activity??1,
    neck:p.neckCm??"",waist:p.waistCm??"",hips:p.hipsCm??"",
  });
  const [serverProfile,setServerProfile]=useState(null);
  // Wszystkie wyliczenia BMI z datą „od” (od najstarszego) i data, od której
  // ma obowiązywać następne liczenie w kalkulatorze.
  const [calcs,setCalcs]=useState([]);
  const [calcFrom,setCalcFrom]=useState(today);
  const [offQuery,setOffQuery]=useState("");
  // Zakładka w oknie dodawania produktu: katalog / przepisy i gotowe dania /
  // nowy produkt (ręcznie albo z Open Food Facts). Wcześniej tryb wynikał
  // z tego, czy `offResults` to null — przy trzech zakładkach to przestało wystarczać.
  const [foodTab,setFoodTab]=useState("local");
  // Kategoria, z którą produkt z Open Food Facts trafi do katalogu —
  // na starcie podpowiedź serwera z tagów OFF.
  const [offCat,setOffCat]=useState("");
  const [offResults,setOffResults]=useState(null);
  const [offInfo,setOffInfo]=useState(null);         // { dropped, need } z ostatniego wyszukiwania
  const [offLoading,setOffLoading]=useState(false);
  const [calDate,setCalDate]=useState(today());
  // Dzień otwarty w liczniku — dla zdarzeń kolejki, które przychodzą
  // z opóźnieniem (posiłek doszedł, gdy wróciła sieć).
  const calDateRef=useRef(calDate);calDateRef.current=calDate;
  const [modal,setModal]=useState(false);
  const [search,setSearch]=useState("");
  const [selCat,setSelCat]=useState("Wszystkie");
  // Gramatura trzymana jako tekst, nie liczba: inaczej wyczyszczenie pola
  // natychmiast wskakiwało na 1 i nie dawało się wpisać wartości od początku.
  const [grams,setGrams]=useState("100");
  // "" i "abc" → 0; wtedy dodawanie jest zablokowane zamiast wysyłać śmieć.
  const gramsNum=Number(grams)||0;
  const [selFood,setSelFood]=useState(null);
  const [editGramsId,setEditGramsId]=useState(null);
  const [editGramsVal,setEditGramsVal]=useState("");
  // Godzina posiłku "GG:MM" albo "" (bez godziny) — w oknie dodawania i przy
  // edycji wpisu.
  const [mealTime,setMealTime]=useState("");
  // Okno „Dodaj posiłek" ma dwa kroki: najpierw godzina, potem produkty.
  // `mealAdded` to wpisy dopisane w tym oknie — lista „W tym posiłku".
  const [mealStep,setMealStep]=useState("time");
  const [mealAdded,setMealAdded]=useState([]);
  const [editMealTime,setEditMealTime]=useState("");
  const [openGroups,setOpenGroups]=useState({});
  const [showCustomForm,setShowCustomForm]=useState(false);
  const [editFoodId,setEditFoodId]=useState(null);
  const [measurements,setMeasurements]=useState([]);
  const [chartMetric,setChartMetric]=useState("weightKg");
  const [showMeasForm,setShowMeasForm]=useState(false);
  const [measForm,setMeasForm]=useState({day:"",weight:"",neck:"",waist:"",hips:""});
  const [customForm,setCustomForm]=useState({name:"",cat:"",cal:"",p:"",c:"",f:"",fb:"",s:""});

  // Zakładka i podzakładka wynikają z adresu; "/" idzie na stabilizację —
  // aplikacja pyta „jak jest", zanim pokaże listy.
  // Goły "/" prowadzi na zakładkę startową z konta — znaną dopiero po
  // sprawdzeniu sesji, stąd null do tego czasu.
  // Zakładki ukryte na koncie znikają z paska, a adres do nich (zakładka
  // przeglądarki, stary skrót) przekierowuje na zakładkę startową.
  const hiddenTabs=user?.hiddenTabs||[];
  const tabs=visibleTabs(hiddenTabs);
  const { navigate, route }=useRoute(user?homeFor(user.startTab,hiddenTabs):null);
  const tabHidden=!!route.tab&&hiddenTabs.includes(route.tab);
  useEffect(()=>{
    if(user&&tabHidden)navigate(homeFor(user.startTab,hiddenTabs),{replace:true});
  },[user,tabHidden]);
  const mainTab=route.tab&&!tabHidden?route.tab:(tabs[0]||TABS[0]).key;
  const setMainTab=k=>navigate(TABS.find(t=>t.key===k)?.path||"/stabilizacja");
  // Nawyki mają trzy widoki — lista nawyków, grafik i cele — rozróżniane
  // adresem, żeby wstecz wracało z celów do nawyków, a cele dało się ustawić jako start.
  const habView=route.tab==="nawyki"&&(route.sub==="cele"||route.sub==="plan")?route.sub:"nawyki";
  const setHabView=v=>navigate(habPath(v));
  // Stabilizacja też ma dwa widoki: stabilizację i grę „Przekonania".
  const stabView=route.tab==="stabilizacja"&&route.sub==="przekonania"?"przekonania":"stabilizacja";
  const setStabView=v=>navigate(stabPath(v));
  const saveStartTab=path=>run(async()=>{
    const r=await api.setStartTab(path);
    setUser(u=>({...u,startTab:r.startTab}));
  });
  const toggleTabVisible=key=>run(async()=>{
    const next=hiddenTabs.includes(key)?hiddenTabs.filter(k=>k!==key):[...hiddenTabs,key];
    const r=await api.setHiddenTabs(next);
    setUser(u=>({...u,hiddenTabs:r.hiddenTabs,startTab:r.startTab}));
  });

  // ── STABILIZACJA ──
  const [principles,setPrinciples]=useState([]);
  const [principleOffset,setPrincipleOffset]=useState(0);
  const [showPrinciples,setShowPrinciples]=useState(false);
  const [principleForm,setPrincipleForm]=useState(null);   // null = zamknięty; {id?,text,source,states,note}
  const [checkins,setCheckins]=useState([]);
  const [ciState,setCiState]=useState(null);
  const [ciIntensity,setCiIntensity]=useState(3);
  const [ciNote,setCiNote]=useState("");
  // Rozwinięcia kanonu filozofii: filary i pojedyncze zasady. Stan siedzi tu,
  // a nie w komponencie, żeby przejście na inną zakładkę go nie zwijało.
  const [philOpen,setPhilOpen]=useState({});
  const [philRule,setPhilRule]=useState({});
  const [techUses,setTechUses]=useState({});                // key → {count,lastAt}
  const [techExpanded,setTechExpanded]=useState({});
  const [showAllTech,setShowAllTech]=useState(false);
  const [kotwice,setKotwice]=useState([]);
  const [kotwicaInput,setKotwicaInput]=useState("");
  const [kotwicaEmoji,setKotwicaEmoji]=useState("🎵");

  const addKotwica=()=>run(async()=>{
    if(!kotwicaInput.trim())return;
    const a=await api.addAnchor({emoji:kotwicaEmoji,label:kotwicaInput.trim()});
    setKotwice(k=>[...k,a]);setKotwicaInput("");
  });
  const delKotwica=id=>run(async()=>{
    await api.deleteAnchor(id);
    setKotwice(k=>k.filter(x=>x.id!==id));
  });

  // ── Historia pomiarów ──
  const addMeasurement=()=>run(async()=>{
    const {day,weight,neck,waist,hips}=measForm;
    if(!day)return;
    await api.addMeasurement({day,weightKg:weight,neckCm:neck,waistCm:waist,hipsCm:hips});
    setMeasurements(await api.measurements());
    // Pomiar z dzisiaj to świeże liczby do kalkulatora — wpisujemy je do
    // formularza, żeby następne „Oblicz” nie liczyło ze starą wagą. Samo
    // wyliczenie (i limit) zmienia się dopiero po „Oblicz”.
    if(day===today())setProfile(f=>({...f,...Object.fromEntries(Object.entries({weight,neck,waist,hips}).filter(([,v])=>v!==""&&v!=null))}));
    setMeasForm({day:"",weight:"",neck:"",waist:"",hips:""});setShowMeasForm(false);
  });
  const deleteMeasurement=id=>run(async()=>{
    await api.deleteMeasurement(id);
    setMeasurements(m=>m.filter(x=>x.id!==id));
  });

  // ── Lista niewolnika ──
  const addAvoid=()=>run(async()=>{
    if(!avoidName.trim())return;
    const it=await api.addAvoid({name:avoidName.trim(),note:avoidNote.trim()});
    setAvoidItems(l=>[...l,it]);
    setAvoidName("");setAvoidNote("");setShowAvoidForm(false);
  });
  const startEditAvoid=it=>{
    setEditAvoidId(it.id);setEditAvoidVal(it.name);setEditAvoidNote(it.note||"");
  };
  const saveAvoid=id=>run(async()=>{
    if(!editAvoidVal.trim()){setEditAvoidId(null);return;}
    // Notatkę wysyłamy zawsze — wyczyszczone pole ma ją skasować, a nie zostawić.
    const it=await api.patchAvoid(id,{name:editAvoidVal.trim(),note:editAvoidNote.trim()});
    setAvoidItems(l=>l.map(x=>x.id===id?it:x));
    setEditAvoidId(null);
  });
  const deleteAvoid=id=>run(async()=>{
    await api.deleteAvoid(id);
    setAvoidItems(l=>l.filter(x=>x.id!==id));
  });

  // Zasady
  const savePrinciple=()=>run(async()=>{
    const f=principleForm;
    if(!f||!f.text.trim())return;
    const body={text:f.text.trim(),source:f.source.trim(),states:f.states,note:f.note.trim()};
    if(f.id){const p=await api.patchPrinciple(f.id,body);setPrinciples(l=>l.map(x=>x.id===f.id?p:x));}
    else{const p=await api.addPrinciple(body);setPrinciples(l=>[...l,p]);}
    setPrincipleForm(null);
  });
  const deletePrinciple=id=>run(async()=>{
    await api.deletePrinciple(id);
    setPrinciples(l=>l.filter(x=>x.id!==id));
    if(principleForm?.id===id)setPrincipleForm(null);
  });
  const seedPrinciples=()=>run(async()=>setPrinciples(await api.seedPrinciples()));
  const editPrinciple=p=>setPrincipleForm(p
    ?{id:p.id,text:p.text,source:p.source||"",states:p.states||[],note:p.note||""}
    :{text:"",source:"",states:[],note:""});

  // Check-iny
  const reloadCheckins=async()=>setCheckins(await api.checkins(14));
  const [ciSaved,setCiSaved]=useState("");
  const addCheckin=()=>run(async()=>{
    if(!ciState)return;
    const st=STATE_MAP[ciState];
    await api.addCheckin({state:ciState,intensity:ciIntensity,note:ciNote.trim()});
    // Domknięcie: formularz się zwija, a w miejscu podpowiedzi stoi potwierdzenie.
    // Techniki i tak biorą stan z ostatniego check-inu, nie z zaznaczenia.
    setCiNote("");setShowAllTech(false);setCiState(null);
    setCiSaved(`Zapisano · ${st.icon} ${st.label.toLowerCase()} ${ciIntensity}/5`);
    setTimeout(()=>setCiSaved(""),5000);
    await reloadCheckins();
  });
  const deleteCheckin=id=>run(async()=>{
    await api.deleteCheckin(id);
    setCheckins(l=>l.filter(x=>x.id!==id));
  });
  // Ostatni check-in steruje resztą strony: technikami i wyborem zasady.
  const lastCheckin=checkins.length?checkins[checkins.length-1]:null;
  const todayCheckins=checkins.filter(c=>plDate(c.at)===plDate(today()));
  const currentState=ciState||lastCheckin?.state||null;

  // Użycia technik
  const reloadUses=async()=>{
    const rows=await api.techniqueUses(30);
    setTechUses(Object.fromEntries(rows.map(r=>[r.technique,r])));
  };
  const useTechnique=key=>run(async()=>{
    await api.addTechniqueUse(key);
    await reloadUses();
  });

  const [expandedHabit,setExpandedHabit]=useState({});
  const [avoidItems,setAvoidItems]=useState([]);
  // Plany treningowe — wiersze z API: { id, name, data } gdzie `data` to plan
  // w formacie sledzik-plan/1. Edytor zwraca wynik zamiast używać `run`, bo
  // błąd zapisu ma pokazać się w otwartym edytorze, nie w banerze pod nim.
  const [plans,setPlans]=useState([]);
  const savePlan=async(plan,id)=>{
    try{
      const row=id?await api.updatePlan(id,plan):await api.addPlan(plan);
      setPlans(l=>id?l.map(p=>p.id===id?row:p):[...l,row]);
      return {ok:true,row};
    }catch(e){
      if(e.status===401){setLoginNotice("Sesja wygasła — zaloguj się ponownie.");setUser(null);}
      return {ok:false,error:e.message};
    }
  };
  const deletePlan=id=>run(async()=>{
    await api.deletePlan(id);
    setPlans(l=>l.filter(p=>p.id!==id));
  });
  // Dziennik pozycji planu: `today` to stan z dzisiejszej daty (odhaczenie +
  // zanotowany ciężar), `last` — ostatni ciężar sprzed dzisiaj, czyli punkt
  // odniesienia na ten trening. Klucz: „plan|rodzaj|dzień|pozycja"; rodzaj,
  // bo ćwiczenia i warianty cardio numerowane są osobno.
  const [exLog,setExLog]=useState({today:{},last:{}});
  const exKey=(planId,kind,dayKey,i)=>`${planId}|${kind}|${dayKey}|${i}`;
  const exToMap=rows=>Object.fromEntries((rows||[]).map(r=>[exKey(r.planId,r.kind,r.dayKey,r.exIndex),r]));
  const exEntry=(planId,kind,dayKey,i)=>exLog.today[exKey(planId,kind,dayKey,i)]||null;
  const exLast=(planId,kind,dayKey,i)=>exLog.last[exKey(planId,kind,dayKey,i)]||null;
  // patch to { done } albo { maxLoad } — resztę dobieramy z obecnego stanu,
  // bo serwer przyjmuje całe ustawienie pozycji, nie zmianę jednego pola.
  // Historia ciężarów per ćwiczenie — wczytywana na żądanie (po rozwinięciu)
  // i trzymana pod nazwą ćwiczenia, bo serwer po niej właśnie szuka.
  // `null` w mapie znaczy „już pytam", żeby dwa renderowania nie wysłały
  // dwóch takich samych żądań.
  const [exHistory,setExHistory]=useState({});
  const openExHistory=name=>{
    if(Object.hasOwn(exHistory,name))return;
    setExHistory(p=>({...p,[name]:null}));
    run(async()=>{
      try{ const h=await api.planHistory(name); setExHistory(p=>({...p,[name]:h})); }
      catch(e){ setExHistory(p=>{const n={...p};delete n[name];return n;}); throw e; }
    });
  };

  // Bez `run`: zapis idzie przez kolejkę (api.setPlanLog), która nie rzuca
  // przy braku sieci, a `run` blokowałby kolejne tapnięcie do końca
  // poprzedniego żądania. Odrzucony przez serwer zapis cofa się w
  // `outbox.start(… dropped)` przeładowaniem dziennika.
  const saveEx=(planId,kind,dayKey,i,name,patch)=>{
    const key=exKey(planId,kind,dayKey,i);
    const prev=exLog.today[key]||{done:false,maxLoad:null};
    const next={...prev,...patch};
    // Pozycja bez odhaczenia i bez ciężaru nie ma czego pamiętać — serwer
    // kasuje wtedy wiersz, więc i tutaj znika z mapy.
    setExLog(l=>{const t={...l.today};if(next.done||next.maxLoad!=null)t[key]={...next};else delete t[key];return {...l,today:t};});
    api.setPlanLog({planId,dayKey,kind,exIndex:i,exName:name,date:today(),done:!!next.done,maxLoad:next.maxLoad}).then(()=>{
      // Zapisany ciężar zmienia historię tego ćwiczenia — wyrzucamy ją
      // z pamięci, żeby następne rozwinięcie pokazało świeże dane.
      if(Object.hasOwn(patch,"maxLoad"))setExHistory(p=>{const n={...p};delete n[name];return n;});
    });
  };
  const [avoidName,setAvoidName]=useState("");
  const [avoidNote,setAvoidNote]=useState("");
  const [showAvoidForm,setShowAvoidForm]=useState(false);
  const [editAvoidId,setEditAvoidId]=useState(null);
  const [editAvoidVal,setEditAvoidVal]=useState("");
  const [editAvoidNote,setEditAvoidNote]=useState("");
  // /kalorie bez podstrony: licznik, jeśli BMI już policzone — inaczej profil.
  const bmiTab=route.sub||(serverProfile?.bmi?"tracker":"bmi");
  const setBmiTab=k=>navigate(calPath(k));
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [foods,setFoods]=useState([]);
  const [foodCats,setFoodCats]=useState([]);
  const [dayEntries,setDayEntries]=useState([]);
  const [dailyTotals,setDailyTotals]=useState({});
  const [error,setError]=useState("");

  const year=new Date().getFullYear();

  // Przy wejściu pytamy serwer, czy ciasteczko sesji jest jeszcze ważne.
  useEffect(()=>{
    api.me()
      .then(({user})=>setUser(user))
      .catch(()=>setUser(null))
      .finally(()=>setAuthChecked(true));
  },[]);

  const logout=async()=>{
    await outbox.flush();
    await api.logout().catch(()=>{});
    // Kopie odpowiedzi API z service workera (sw.js) — kolejne konto na tym
    // telefonie nie może zobaczyć danych poprzedniego bez sieci.
    if(typeof caches!=="undefined")caches.delete("sledzik-api").catch(()=>{});
    setUser(null);setHabits([]);setHabitLogs({});setGoals([]);setServerProfile(null);setCalcs([]);setShowSettings(false);
    setFoods([]);setDayEntries([]);setDailyTotals({});totalsBase.current={};setKotwice([]);setLoading(true);
    loadedYears.current=new Set([year-1,year]);
  };

  // Odhaczenia trzymamy jako mapę "<idNawyku>_<data>" — taki kształt jest
  // wygodny dla widoków miesiąca i roku, które sięgają po konkretny dzień.
  const logsToMap=rows=>Object.fromEntries(rows.map(r=>[`${r.habitId}_${r.day}`,true]));

  // Lata trzymane w pamięci. Od startu bieżący i poprzedni — bez poprzedniego
  // 1–6 stycznia seria i „% w tygodniu" sięgały w grudzień, którego nie było,
  // i spadały do zera. Kolejne lata dociąga nawigacja ‹ w widoku roku.
  const loadedYears=useRef(new Set([year-1,year]));
  const yearSpan=()=>{const ys=[...loadedYears.current];return [Math.min(...ys),Math.max(...ys)];};

  const reloadLogs=useCallback(async()=>{
    const [from,to]=yearSpan();
    const rows=await api.logs(`${from}-01-01`,`${to}-12-31`);
    setHabitLogs(overlayLogs(logsToMap(rows),outbox.pending()));
  },[year]);

  // Katalog produktów filtruje baza, nie przeglądarka: rośnie z każdym importem
  // z Open Food Facts, a serwer i tak oddaje najwyżej `limit` wierszy — przy
  // filtrowaniu lokalnym produkty spoza tej setki przestałyby się znajdować bez
  // żadnego komunikatu. `truncated` mówi, że lista jest ucięta.
  const [foodsTruncated,setFoodsTruncated]=useState(false);
  const reloadFoods=useCallback(async(params={})=>{
    const r=await api.foods(params);
    setFoods(r.items);setFoodsTruncated(r.truncated);
  },[]);

  // Posiłki dodane bez sieci czekają w kolejce — dzień i kalendarz pokazują
  // je od razu, oznaczone, zanim serwer je przyjmie.
  // `totalsBase` — sumy dzienne z serwera, bez kolejki; nakładka liczy się
  // od niej, więc po zmianie w kolejce nic nie dolicza się podwójnie.
  const totalsBase=useRef({});
  const showPendingMeals=useCallback(()=>{
    setDayEntries(d=>overlayMeals(d,outbox.pending(),calDateRef.current));
    setDailyTotals(overlayTotals(totalsBase.current,outbox.pending()));
  },[]);
  const reloadDay=useCallback(async(day)=>{
    setDayEntries(overlayMeals(await api.meals(day),outbox.pending(),day));
  },[]);

  const reloadTotals=useCallback(async()=>{
    const all=await Promise.all([...loadedYears.current].map(y=>api.dailyTotals(y)));
    totalsBase.current=Object.fromEntries(all.flat().map(r=>[r.day,Math.round(r.kcal)]));
    setDailyTotals(overlayTotals(totalsBase.current,outbox.pending()));
  },[year]);

  // Widok roku poszedł w rok, którego jeszcze nie ma w pamięci.
  const ensureYear=useCallback(async y=>{
    if(loadedYears.current.has(y))return;
    loadedYears.current.add(y);
    await Promise.all([reloadLogs(),reloadTotals()]);
  },[reloadLogs,reloadTotals]);

  // Bez sieci service worker oddaje ostatnie kopie odpowiedzi; czego w nich
  // nie ma (np. dziennik planu z nowego dnia), dostaje pustą wartość, a całość
  // wczytuje się jeszcze raz, gdy sieć wróci (loadTick). Błąd HTTP nadal
  // przerywa — to nie brak sieci, tylko coś do pokazania.
  const loadMissed=useRef(false);
  const [loadTick,setLoadTick]=useState(0);
  // ── Praca bez sieci ──
  // Kolejka zapisów konta: rusza po zalogowaniu (i wysyła, co zostało
  // z poprzedniej sesji), staje przy wylogowaniu. Zapis odrzucony przez
  // serwer cofa się stanem z serwera; wygasła sesja czeka na logowanie.
  const [sync,setSync]=useState(outbox.state());
  const reloadMeals=()=>Promise.all([reloadDay(calDateRef.current),reloadTotals()]).catch(()=>{});
  const [online,setOnline]=useState(()=>typeof navigator==="undefined"||navigator.onLine!==false);
  useEffect(()=>outbox.subscribe(setSync),[]);
  useEffect(()=>{
    outbox.start(user?.id??null,{
      dropped:e=>{
        setError(`Nie udało się zapisać zmiany: ${e.message}`);
        reloadLogs().catch(()=>{});reloadMeals();
        api.planLog(today()).then(xl=>setExLog({today:overlayPlanLog(exToMap(xl.today),outbox.pending(),today(),exKey),last:exToMap(xl.last)})).catch(()=>{});
      },
      auth:()=>{setLoginNotice("Sesja wygasła — zaloguj się ponownie. Zmiany zrobione w międzyczasie wyślą się po zalogowaniu.");setUser(null);},
      sent:e=>{
        if(!e.key.startsWith(MEAL_KEY))return;
        setMealAdded(a=>a.map(r=>r.clientId===e.body.clientId?{...r,pending:false}:r));
        reloadMeals();
      },
    });
  },[user?.id]);
  useEffect(()=>{
    const on=()=>{setOnline(true);outbox.flush();if(loadMissed.current)setLoadTick(t=>t+1);};
    const off=()=>setOnline(false);
    const visible=()=>{if(document.visibilityState==="visible")outbox.flush();};
    window.addEventListener("online",on);window.addEventListener("offline",off);
    document.addEventListener("visibilitychange",visible);
    return ()=>{window.removeEventListener("online",on);window.removeEventListener("offline",off);document.removeEventListener("visibilitychange",visible);};
  },[]);

  useEffect(()=>{
    if(!user)return;
    (async()=>{
      try{
        loadMissed.current=false;
        // Najpierw wysyłka tego, co czeka w kolejce (np. odhaczenia z wczoraj
        // bez sieci) — inaczej odczyt mógłby wyprzedzić zapis i pokazać stan
        // sprzed niego. Bez sieci nie czekamy dłużej niż 3 s.
        await Promise.race([outbox.flush(),new Promise(r=>setTimeout(r,3000))]);
        const soft=(pr,fallback)=>pr.catch(e=>{if(e.status)throw e;loadMissed.current=true;return fallback;});
        const [h,p,f,c,a,av,ms,pr,ci,tu,pl,xl,dsh,gl,cc]=await Promise.all([
          soft(api.habits(),[]),soft(api.profile(),{}),soft(api.foods({}),{items:[],truncated:false}),soft(api.foodCategories(),[]),
          soft(api.anchors(),[]),soft(api.avoid(),[]),soft(api.measurements(),[]),soft(api.principles(),[]),soft(api.checkins(14),[]),
          soft(api.techniqueUses(30),[]),soft(api.plans(),[]),soft(api.planLog(today()),{today:[],last:[]}),soft(api.dishes(),[]),soft(api.goals(),[]),
          soft(api.profileCalcs(),[]),
        ]);
        setHabits(h);setGoals(gl);setServerProfile(p);setCalcs(cc);setFoods(f.items);setFoodsTruncated(f.truncated);setFoodCats(c);setKotwice(a);setAvoidItems(av);setPlans(pl);
        setExLog({today:overlayPlanLog(exToMap(xl.today),outbox.pending(),today(),exKey),last:exToMap(xl.last)});setDishes(dsh);
        setMeasurements(ms);setPrinciples(pr);setCheckins(ci);
        setTechUses(Object.fromEntries(tu.map(r=>[r.technique,r])));
        setProfile(profileToForm(p));
        await Promise.all([reloadLogs(),reloadTotals(),reloadDay(calDate)].map(pr=>soft(pr)));
      }catch(e){
        setError(e.message);
      }
      setLoading(false);
    })();
  },[user,reloadLogs,reloadTotals,reloadDay,loadTick]);

  // Zmiana wybranego dnia dociąga tylko ten dzień, zamiast trzymać w pamięci
  // cały dziennik — sumy roczne przychodzą osobno, policzone w SQL.
  const [dayLoading,setDayLoading]=useState(false);
  useEffect(()=>{
    if(user&&!loading){
      setDayLoading(true);
      reloadDay(calDate).catch(e=>setError(e.message)).finally(()=>setDayLoading(false));
    }
    // Edycja dotyczy konkretnego wpisu — po zmianie dnia nie ma czego edytować.
    setEditGramsId(null);
  },[calDate,user]);

  // `savingRef` zamiast samego stanu: stan aktualizuje się po renderze, więc dwa
  // szybkie tapnięcia „Zapisz" zdążyły wysłać dwa żądania i zrobić duplikat.
  const savingRef=useRef(false);
  const run=async fn=>{
    if(savingRef.current)return;
    savingRef.current=true;setSaving(true);setError("");
    try{ await fn(); }
    catch(e){
      // Wygasła sesja to nie błąd do banera — to powrót do logowania z wyjaśnieniem.
      if(e.status===401){setLoginNotice("Sesja wygasła — zaloguj się ponownie.");setUser(null);}
      else setError(e.message);
    }
    finally{ savingRef.current=false;setSaving(false); }
  };

  // ── Nawyki ──
  const addHabit=()=>run(async()=>{
    if(!newName.trim())return;
    const h=await api.addHabit({name:newName.trim(),category:newCat,reminderTime:newTime||null,
      durationMin:newDuration,required:newRequired});
    setHabits(x=>[...x,h]);setNewName("");setNewTime("");setNewDuration(30);setNewRequired(true);setShowForm(false);
  });
  const deleteHabit=id=>run(async()=>{
    await api.deleteHabit(id);
    setHabits(x=>x.filter(h=>h.id!==id));
    // Baza zdejmuje powiązania kaskadą; tutaj trzeba to samo zrobić ręcznie,
    // inaczej cel liczyłby postęp z nawyku, którego już nie ma.
    setGoals(g=>g.map(x=>x.habitIds.includes(id)?{...x,habitIds:x.habitIds.filter(i=>i!==id)}:x));
    await reloadLogs();
  });
  // Godzina i długość bloku zapisują się razem — to jedno „kiedy" w planie dnia.
  const updateTime=(id,time,durationMin)=>run(async()=>{
    const h=await api.patchHabit(id,{reminderTime:time||null,...(durationMin?{durationMin}:{})});
    setHabits(x=>x.map(o=>o.id===id?h:o));setEditTimeId(null);
  });
  const updateRequired=(id,required)=>run(async()=>{
    const h=await api.patchHabit(id,{required});
    setHabits(x=>x.map(o=>o.id===id?h:o));
  });
  const updateName=(id,name)=>run(async()=>{
    if(!name.trim())return;
    const h=await api.patchHabit(id,{name:name.trim()});
    setHabits(x=>x.map(o=>o.id===id?h:o));setEditNameId(null);
  });
  // Jak saveEx: przez kolejkę, bez `run` — dwa nawyki odhaczone szybko po
  // sobie to dwa zapisy, a nie jeden zgubiony.
  const toggleHabit=(habitId,date)=>{
    const key=`${habitId}_${date}`;
    const next=!habitLogs[key];
    setHabitLogs(l=>{const c={...l};if(next)c[key]=true;else delete c[key];return c;});
    api.setLog(habitId,date,next);
  };
  const isChecked=(habitId,date)=>!!habitLogs[`${habitId}_${date}`];
  // Seria „do utrzymania": jeśli dziś jeszcze nie odhaczone, liczy się od wczoraj.
  // Wcześniej 30-dniowa seria znikała o północy i wracała po odhaczeniu —
  // bodziec dokładnie odwrotny do zamierzonego.
  const getStreak=id=>{
    const d=new Date();
    if(!habitLogs[`${id}_${toISO(d)}`])d.setDate(d.getDate()-1);
    let s=0;
    while(habitLogs[`${id}_${toISO(d)}`]){s++;d.setDate(d.getDate()-1);}
    return s;
  };
  const getWeeklyRate=id=>{const d=getLast7();return Math.round((d.filter(x=>habitLogs[`${id}_${x}`]).length/7)*100);};
  const getView=id=>progressView[id]||"7dni";
  const setView=(id,v)=>setProgressView(p=>({...p,[id]:v}));
  // Nawyk z nieznaną kategorią trafia do pierwszego kafla — nie ma własnego
  // koloru, więc dostaje kolor tego kafla.
  const habitsByCat=Object.fromEntries(CATEGORIES.map(c=>[c.label,[]]));
  const sortedHabits=[...habits].sort((a,b)=>{
    const at=a.reminderTime,bt=b.reminderTime;
    if(!at&&!bt)return 0;if(!at)return 1;if(!bt)return-1;return at.localeCompare(bt);
  });
  for(const h of sortedHabits)(habitsByCat[h.category]||habitsByCat[CATEGORIES[0].label]).push(h);

  // ── Cele ──
  // Każda akcja oddaje cały wiersz celu (z `habitIds`), więc stan podmieniamy
  // tym, co wróciło, zamiast składać go po swojej stronie.
  const putGoal=g=>setGoals(l=>l.some(x=>x.id===g.id)?l.map(x=>x.id===g.id?g:x):[...l,g]);
  const addGoal=body=>run(async()=>putGoal(await api.addGoal(body)));
  const patchGoal=(id,body)=>run(async()=>putGoal(await api.patchGoal(id,body)));
  const deleteGoal=id=>run(async()=>{
    await api.deleteGoal(id);
    setGoals(l=>l.filter(x=>x.id!==id));
  });
  const linkHabit=(goalId,habitId,on)=>run(async()=>putGoal(await api.linkHabit(goalId,habitId,on)));
  // Nowy nawyk prosto z karty celu: ląduje w kategorii celu i od razu jest
  // podpięty — bez tego trzeba by przejść do nawyków, dodać, wrócić i podpiąć.
  const addHabitToGoal=(goal,name)=>run(async()=>{
    const h=await api.addHabit({name,category:goal.category,reminderTime:null});
    setHabits(x=>[...x,h]);
    putGoal(await api.linkHabit(goal.id,h.id,true));
  });
  // Cele, którym służy nawyk — do podpisu na karcie nawyku.
  const goalsByHabit={};
  for(const g of goals)for(const hid of g.habitIds)(goalsByHabit[hid]||=[]).push(g);

  // ── Profil: wyliczenia BMI i zapotrzebowania ──
  // Każde wyliczenie obowiązuje od `calcFrom` do dnia przed kolejnym, więc
  // nowe liczenie nie przepisuje limitu dni, które były pod starym.
  const afterCalcs=async list=>{
    setCalcs(list);
    setServerProfile(await api.profile());
    setMeasurements(await api.measurements());
  };
  const calcAll=()=>run(async()=>{
    const {weight:w,height:h,age,sex,activity,neck,waist,hips}=profile;
    if(!w||!h||!age)return;
    const {calcs:list}=await api.addCalc({
      validFrom:calcFrom||today(),
      weightKg:parseDecimal(String(w)),heightCm:parseDecimal(String(h)),ageYears:+age,sex,activity:+activity,
      // Puste pole zostaje puste — serwer traktuje "" jako brak pomiaru
      // i po prostu nie liczy z niego tkanki tłuszczowej. Biodra zapisujemy
      // także dla mężczyzn: pole jest wtedy ukryte, ale wpisana wcześniej
      // wartość nie znika przy zmianie płci w formularzu.
      neckCm:neck,waistCm:waist,hipsCm:hips,
    });
    await afterCalcs(list);
    setCalcFrom(today());
  });
  const deleteCalc=id=>run(async()=>{
    const {calcs:list}=await api.deleteCalc(id);
    await afterCalcs(list);
  });
  // Wyliczenie w mocy danego dnia (null przed pierwszym).
  const calcFor=day=>calcOn(calcs,day);

  const todayStr=today();
  const todayEntries=dayEntries;
  // Ten sam produkt dopisany kilka razy w ciągu dnia pokazuje się jako jedna
  // pozycja z sumą. Wpisy zostają osobnymi wierszami w bazie — grupujemy
  // dopiero przy wyświetlaniu, więc każdy da się nadal poprawić i skasować.
  const dayGroups=(()=>{
    const map=new Map();
    for(const e of todayEntries){
      // Produkt usunięty z katalogu ma foodId = null; wtedy łączy nazwa.
      const key=e.foodId!=null?`f:${e.foodId}`:`n:${e.name}`;
      const g=map.get(key);
      if(g){
        g.entries.push(e);
        for(const k of ["grams","kcal","proteinG","carbsG","fatG","fiberG","saltG"])g[k]+=e[k];
      }else{
        map.set(key,{key,name:e.name,entries:[e],
          grams:e.grams,kcal:e.kcal,proteinG:e.proteinG,carbsG:e.carbsG,
          fatG:e.fatG,fiberG:e.fiberG,saltG:e.saltG});
      }
    }
    return [...map.values()];
  })();
  const n1=v=>Math.round(v*10)/10;
  const totToday=todayEntries.reduce((a,e)=>({
    cal:a.cal+e.kcal,p:a.p+e.proteinG,c:a.c+e.carbsG,
    f:a.f+e.fatG,fb:a.fb+e.fiberG,s:a.s+e.saltG,
  }),{cal:0,p:0,c:0,f:0,fb:0,s:0});
  const tdee=serverProfile?.tdee??null;
  const bmiVal=serverProfile?.bmi??null;

  // ── Posiłki ──
  // Posiłek ma klucz z przeglądarki (`clientId`). Gdy serwer nie odpowiada
  // (brak sieci, telefon bez Tailscale, wdrożenie w toku), wpis idzie do
  // kolejki i wysyła się sam — zamiast przepaść z „Failed to fetch”.
  // Odmowa serwera (4xx, 500) to dalej zwykły błąd w banerze.
  const isPending=id=>typeof id==="string"&&id.startsWith("p:");
  const pendingKey=id=>MEAL_KEY+id.slice(2);
  const queueMeal=body=>outbox.put(MEAL_KEY+body.clientId,"POST","/meals",body);
  // Odświeżenie dnia i kalendarza po zmianie posiłku. Bez sieci (i bez kopii
  // w service workerze) zostaje stan na ekranie z aktualną kolejką na wierzchu
  // — zmiana w kolejce się udała, więc to nie jest błąd do pokazania.
  const refreshMeals=async()=>{
    try{await Promise.all([reloadDay(calDate),reloadTotals()]);}
    catch(e){if(e.status)throw e;showPendingMeals();}
  };
  const addFood=()=>run(async()=>{
    if(!selFood||!(gramsNum>0))return;
    const ratio=gramsNum/100;
    const r1=v=>Math.round((v||0)*ratio*10)/10;
    const body={
      clientId:newClientId(),
      day:calDate,foodId:selFood.id??null,name:selFood.name,grams:gramsNum,
      kcal:Math.round(selFood.kcal*ratio),
      proteinG:r1(selFood.proteinG),carbsG:r1(selFood.carbsG),
      fatG:r1(selFood.fatG),fiberG:r1(selFood.fiberG),saltG:r1(selFood.saltG),
      eatenAt:mealTime||null,
    };
    let row;
    try{
      row=await api.addMeal(body);
    }catch(e){
      if(e.status&&e.status<502)throw e;
      await queueMeal(body);
      // Kolejka próbuje od razu; jeśli w tej chwili się udało, wpis jest zwykły.
      const waiting=outbox.pending().some(x=>x.key===MEAL_KEY+body.clientId);
      row={...body,id:waiting?pendingMealId(body.clientId):body.clientId,pending:waiting};
    }
    await refreshMeals();
    // Okno zostaje otwarte: posiłek to zwykle kilka produktów o tej samej
    // godzinie. Czyścimy wybór produktu, godzina i lista zostają.
    setMealAdded(a=>[...a,row]);
    setSelFood(null);setSearch("");setGrams("100");setOffResults(null);setOffQuery("");closeCustomForm();
  });
  // Zmiana wpisu z kolejki: nowy pełny stan pod tym samym kluczem, z tym
  // samym przeskalowaniem co na serwerze (PATCH /meals/:id).
  const patchPending=(id,{grams,...rest})=>{
    const e=outbox.pending().find(x=>x.key===pendingKey(id));
    if(!e)return;
    const b={...e.body,...rest};
    if(grams!==undefined&&grams!==b.grams){
      const k=grams/b.grams,r2=v=>Math.round((v||0)*k*100)/100;
      Object.assign(b,{grams,kcal:r2(b.kcal),proteinG:r2(b.proteinG),carbsG:r2(b.carbsG),fatG:r2(b.fatG),fiberG:r2(b.fiberG),saltG:r2(b.saltG)});
    }
    return queueMeal(b);
  };
  const changeMeal=async(id,patch)=>isPending(id)?patchPending(id,patch):api.updateMeal(id,patch);
  const dropMeal=async id=>isPending(id)?outbox.remove(pendingKey(id)):api.deleteMeal(id);
  const removeEntry=id=>run(async()=>{
    await dropMeal(id);
    await refreshMeals();
  });
  const saveGrams=id=>run(async()=>{
    const g=Number(editGramsVal);
    if(!(g>0))return;
    // Serwer przeskalowuje wartości odżywcze sam — przeglądarka wysyła samą
    // gramaturę i przyjmuje to, co wróci.
    await changeMeal(id,{grams:g,eatenAt:editMealTime||null});
    setEditGramsId(null);setEditGramsVal("");setEditMealTime("");
    await refreshMeals();
  });
  // Edycja zapisanego posiłku (tabs/MealEditor.jsx): zmiana dotyczy kilku
  // wpisów naraz — godzina całego posiłku albo usunięcie go w całości.
  const updateMealEntries=(ids,patch)=>run(async()=>{
    await Promise.all(ids.map(id=>changeMeal(id,patch)));
    await refreshMeals();
  });
  const deleteMealEntries=ids=>run(async()=>{
    await Promise.all(ids.map(id=>dropMeal(id)));
    await refreshMeals();
  });
  // „Dodaj produkt do tego posiłku”: okno dodawania otwiera się od razu na
  // kroku produktów, z godziną posiłku i jego dotychczasowym składem na liście.
  const mealPreset=useRef(null);
  const openAddToMeal=(time,entries)=>{mealPreset.current={time,entries};setModal(true);};
  // Kafel pojedynczego nawyku wewnątrz kolumny kategorii. Postęp siedzi
  // w rozwinięciu pod spodem, więc zakładka nie potrzebuje już osobnego
  // widoku „Postęp" — te same trzy horyzonty są tutaj, w wersji zwartej.

  // Okno dodawania podpowiada godzinę: dziś bieżącą, dla dawnego dnia żadnej —
  // „teraz" przy uzupełnianiu wczorajszego obiadu byłoby zmyśleniem. Zależy
  // tylko od otwarcia okna, żeby zmiana dnia w tle nie nadpisała wpisanej godziny.
  useEffect(()=>{
    if(!modal)return;
    const p=mealPreset.current;mealPreset.current=null;
    if(p){setMealTime(p.time);setMealStep("products");setMealAdded(p.entries);}
    else{setMealTime(calDate===today()?nowHHMM():"");setMealStep("time");setMealAdded([]);}
  },[modal]);
  const closeModal=()=>{setModal(false);setSelFood(null);setSearch("");setGrams("100");setOffResults(null);setOffQuery("");closeCustomForm();};
  // Escape zamyka okno produktu i arkusz ćwiczeń; otwarte okno blokuje przewijanie strony.
  useEffect(()=>{
    if(!modal)return;
    const onKey=e=>{if(e.key==="Escape")closeModal();};
    document.addEventListener("keydown",onKey);
    const prev=document.body.style.overflow; document.body.style.overflow="hidden";
    return()=>{document.removeEventListener("keydown",onKey);document.body.style.overflow=prev;};
  },[modal]);
  const closeCustomForm=()=>{
    setCustomForm({name:"",cat:"",cal:"",p:"",c:"",f:"",fb:"",s:""});
    setShowCustomForm(false);setEditFoodId(null);
  };
  // Edycja obejmuje też produkty wspólne. Wartości wbudowanych są tylko do
  // odczytu dla wszystkich, a tych z Open Food Facts — dla każdego poza
  // administratorem; oznaczenie „gotowe danie" (własne dla konta) i własną
  // wersję produktu da się ustawić tylko tutaj.
  const startEditFood=food=>{
    setEditFoodId(food.id);
    setCustomForm({name:food.name,cat:FOOD_CATEGORIES.includes(food.category)?food.category:"",cal:String(food.kcal),p:String(food.proteinG),
      c:String(food.carbsG),f:String(food.fatG),fb:String(food.fiberG),s:String(food.saltG),
      source:food.source,ro:food.source==="builtin"||(food.source==="off"&&!user?.isAdmin),
      dish:!!food.isDish,dish0:!!food.isDish});
    setShowCustomForm(true);
  };
  // Produkt świeżo dodany do katalogu: przejście do katalogu z nim
  // zaznaczonym — zostaje tylko wpisać gramaturę.
  const showInCatalog=row=>{
    setOffResults(null);setOffQuery("");setOffInfo(null);
    setSelCat("Wszystkie");setSearch(row.name);setSelFood(row);setFoodTab("local");
  };
  const saveCustomFood=()=>run(async()=>{
    const {name,cat,cal,p,c,f,fb,s,ro,dish,dish0}=customForm;
    const dishChanged=!!editFoodId&&dish!==dish0;
    if(editFoodId&&ro){
      if(dishChanged){
        await api.setDish(editFoodId,dish);
        await Promise.all([reloadDishes(),reloadFoods(foodQuery())]);
      }
      closeCustomForm();
      return;
    }
    const kcal=parseDecimal(cal);
    if(!name.trim()||!cat||cal===""||!Number.isFinite(kcal))return;
    // Błonnik i sól mają własne pierścienie i dzienne cele, więc produkt bez
    // nich zaniżałby dzienną sumę zamiast po prostu jej nie ruszać.
    // Pola przyjmują kropkę i przecinek; puste albo samo „," liczy się jako zero.
    const g=v=>parseDecimal(v)||0;
    const body={name,category:cat,kcal,proteinG:g(p),carbsG:g(c),fatG:g(f),fiberG:g(fb),saltG:g(s)};
    // Poprawka katalogu nie rusza wpisów w dzienniku — te trzymają wartości
    // z chwili dodania i opisują zjedzony posiłek, a nie dzisiejszy katalog.
    if(editFoodId){
      const row=await api.patchFood(editFoodId,body);
      if(dishChanged)await api.setDish(editFoodId,dish);
      // Zaznaczony produkt ma pokazywać poprawione wartości, nie stare.
      if(selFood?.id===row.id)setSelFood({...row,isDish:dish});
      await Promise.all([reloadFoods(foodQuery()),api.foodCategories().then(setFoodCats),dishChanged&&reloadDishes()]);
      closeCustomForm();
    }else{
      const row=await api.addFood(body);
      closeCustomForm();
      showInCatalog(row);
      await api.foodCategories().then(setFoodCats);
    }
  });
  // Import wybranego wyniku z Open Food Facts do katalogu. Serwer sam pobiera
  // wartości po kodzie kreskowym, nie ufając temu, co przyszło z przeglądarki.
  const importOff=()=>run(async()=>{
    if(!selFood?.offCode)return;
    const row=await api.offImport(selFood.offCode,offCat||undefined);
    showInCatalog(row);
    await api.foodCategories().then(setFoodCats);
  });
  // Własna wersja produktu wspólnego: kopia z tymi samymi wartościami, od
  // razu otwarta do poprawienia. W katalogu tego konta zastępuje oryginał.
  const copyFood=()=>run(async()=>{
    const id=editFoodId,row=await api.copyFood(id);
    if(selFood?.id===id)setSelFood(row);
    await Promise.all([reloadFoods(foodQuery()),reloadDishes()]);
    startEditFood(row);
  });
  const deleteCatalogFood=id=>run(async()=>{
    await api.deleteFood(id);
    // Kasowanie produktu, który akurat siedzi w formularzu, zostawiłoby
    // otwartą edycję czegoś, czego już nie ma.
    if(editFoodId===id)closeCustomForm();
    if(selFood?.id===id)setSelFood(null);
    await Promise.all([reloadFoods(foodQuery()),api.foodCategories().then(setFoodCats)]);
  });

  // ── Open Food Facts ──
  // Bieżące zawężenie listy produktów. Po zapisie albo skasowaniu własnego
  // produktu odświeżamy listę tym samym filtrem, żeby nie wyskakiwała nagle
  // cała baza.
  const foodQuery=()=>({q:search.trim()||undefined,category:selCat==="Wszystkie"?undefined:selCat});

  // Zapytanie do serwera dopiero po chwili bez pisania — inaczej każda litera
  // to osobne żądanie. Lokalne filtrowanie niżej działa w międzyczasie, więc
  // lista zawęża się natychmiast, a serwer tylko ją prostuje.
  useEffect(()=>{
    if(!user||!modal||foodTab!=="local")return;
    const t=setTimeout(()=>{
      // Bez sieci zostaje lista filtrowana lokalnie — to nie błąd do banera.
      reloadFoods(foodQuery()).catch(e=>{if(e.status)setError(e.message);});
    },250);
    return()=>clearTimeout(t);
  },[user,modal,foodTab,search,selCat,reloadFoods]);

  // Dania: własne przepisy (ze składem) i pozycje katalogu oznaczone jako
  // gotowe danie. Wartości odżywcze przepisu liczy serwer ze składników, więc
  // front ich nigdy nie wysyła — tylko skład.
  const [dishes,setDishes]=useState([]);
  const reloadDishes=useCallback(async()=>{setDishes(await api.dishes());},[]);
  const saveRecipe=async(body,id)=>{
    try{
      const row=id?await api.updateRecipe(id,body):await api.addRecipe(body);
      setDishes(l=>id?l.map(d=>d.id===id?row:d):[...l,row].sort((a,b)=>
        (b.source==="recipe")-(a.source==="recipe")||a.name.localeCompare(b.name,"pl")));
      // Przepis jest też pozycją katalogu, więc lista produktów się zmieniła.
      reloadFoods(foodQuery()).catch(()=>{});
      return {ok:true,row};
    }catch(e){
      if(e.status===401){setLoginNotice("Sesja wygasła — zaloguj się ponownie.");setUser(null);}
      return {ok:false,error:e.message};
    }
  };
  const deleteRecipe=id=>run(async()=>{
    await api.deleteRecipe(id);
    setDishes(l=>l.filter(d=>d.id!==id));
    await reloadFoods(foodQuery());
  });
  // Oznaczenie pozycji katalogu jako gotowego dania (albo zdjęcie oznaczenia).
  const toggleDish=(id,isDish)=>run(async()=>{
    await api.setDish(id,isDish);
    await Promise.all([reloadDishes(),reloadFoods(foodQuery())]);
  });

  const searchOff=()=>run(async()=>{
    if(offQuery.trim().length<2)return;
    setOffLoading(true);
    try{
      const {results,dropped,need}=await api.offSearch(offQuery.trim());
      setOffResults(results);
      setOffInfo({dropped:dropped||0,need:need||1});
    } finally { setOffLoading(false); }
  });

  // Open Food Facts filtruje serwer, dania mieszczą się w pamięci i filtrują
  // się lokalnie, katalog filtruje baza (a lokalnie tylko dla natychmiastowego
  // podglądu w czasie 250 ms opóźnienia).
  const filtered=foodTab==="new"
    ?(offResults||[]).map(r=>({...r,offCode:r.code}))
    :foodTab==="dish"
      ?dishes.filter(d=>d.name.toLowerCase().includes(search.toLowerCase()))
      :foods.filter(f=>(selCat==="Wszystkie"||f.category===selCat)
        &&f.name.toLowerCase().includes(search.toLowerCase()));
  const bmiInfo=bmiVal?getBMILabel(bmiVal):null;
  const bf=serverProfile?.bodyFat??null;
  const bfCol=bf?bfColor(serverProfile.sex,bf.category):null;
  const days7=getLast7();

  const splash=txt=><div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",color:INK.soft,fontFamily:FONT}}>{txt}</div>;
  if(!authChecked)return splash("");
  if(!user)return <LoginScreen notice={loginNotice} onLogged={u=>{setLoginNotice("");setUser(u);setLoading(true);}}/>;
  if(loading)return splash("Ładowanie…");

  const ctx={ copyFood, calcs, calcFrom, setCalcFrom, deleteCalc, calcFor, updateMealEntries, deleteMealEntries, openAddToMeal, goals, goalCat, setGoalCat, goalsByHabit, addGoal, patchGoal, deleteGoal, linkHabit, addHabitToGoal, habView, setHabView, stabView, setStabView, addAvoid, addCheckin, addFood, addHabit, addKotwica, addMeasurement, authChecked, avoidItems, avoidName, avoidNote, bf, bfCol, bmiInfo, bmiTab, bmiVal, calDate, calcAll, chartMetric, checkins, ciIntensity, ciNote, ciSaved, ciState, closeCustomForm, closeModal, currentState, customForm, dailyTotals, dayEntries, dayGroups, dayLoading, days7, delKotwica, deleteRecipe, deleteAvoid, deleteCheckin, deleteCatalogFood, deleteHabit, deleteMeasurement, deletePlan, deletePrinciple, editAvoidId, editAvoidNote, editAvoidVal, editFoodId, editGramsId, editGramsVal, editMealTime, setEditMealTime, mealTime, setMealTime, mealStep, setMealStep, mealAdded, editNameId, editNameVal, editPrinciple, dishes, editTimeId, ensureYear, error, exEntry, exHistory, exLast, expandedHabit, filtered, foodCats, foodTab, foods, foodsTruncated, importOff, offCat, setOffCat, getStreak, getView, getWeeklyRate, grams, gramsNum, habCat, setHabCat, habitLogs, habits, habitsByCat, isChecked, isMobile, isNarrow, isWide, isXWide, kotwicaEmoji, kotwicaInput, kotwice, lastCheckin, loadedYears, loading, loginNotice, logout, logsToMap, mainTab, measForm, measurements, modal, n1, newCat, newName, newTime, newDuration, setNewDuration, newRequired, setNewRequired, updateRequired, offInfo, offLoading, offQuery, offResults, openGroups, philOpen, philRule, plans, principleForm, principleOffset, principles, profile, profileToForm, progressView, reloadCheckins, reloadDay, reloadFoods, reloadLogs, reloadTotals, openExHistory, reloadUses, removeEntry, run, saveAvoid, saveCustomFood, saveEx, savePlan, saveRecipe, saveGrams, savePrinciple, saving, savingRef, search, searchOff, seedPrinciples, selCat, selFood, serverProfile, setAuthChecked, setAvoidItems, setAvoidName, setAvoidNote, setBmiTab, setCalDate, setChartMetric, setCheckins, setCiIntensity, setCiNote, setCiSaved, setCiState, setCustomForm, setDailyTotals, setDayEntries, setDayLoading, setEditAvoidId, setEditAvoidNote, setEditAvoidVal, setEditFoodId, setEditGramsId, setEditGramsVal, setEditNameId, setEditNameVal, setEditTimeId, setError, setFoodTab, setExpandedHabit, setFoodCats, setFoods, setGrams, setHabitLogs, setHabits, setKotwicaEmoji, setKotwicaInput, setKotwice, setLoading, setLoginNotice, setMainTab, setMeasForm, setMeasurements, setModal, setNewCat, setNewName, setNewTime, setOffInfo, setOffLoading, setOffQuery, setOffResults, setOpenGroups, setPhilOpen, setPhilRule, setPrincipleForm, setPrincipleOffset, setPrinciples, setProfile, setProgressView, setSaving, setSearch, setSelCat, setSelFood, setServerProfile, setShowAllTech, setShowAvoidForm, setShowCustomForm, setShowForm, setShowMeasForm, setShowPrinciples, setTechExpanded, setTechUses, setUser, setView, showAllTech, showAvoidForm, showCustomForm, showForm, showMeasForm, showPrinciples, sortedHabits, splash, startEditAvoid, startEditFood, tdee, techExpanded, techUses, todayCheckins, todayEntries, todayStr, toggleDish, toggleHabit, totToday, updateName, updateTime, useTechnique, user, year, yearSpan };
  // Ten sam przycisk ustawień stoi po lewej (telefon) albo po prawej (komputer).
  const gearBtn=(<button onClick={()=>setShowSettings(v=>!v)} aria-expanded={showSettings} aria-label="Ustawienia" title="Ustawienia"
      style={{background:showSettings?"#2a2a2a":"#1a1a1a",border:"1px solid #2a2a2a",borderRadius:10,minWidth:44,minHeight:isMobile?44:36,
        padding:"0 10px",color:showSettings?"#fff":"#888",fontSize:16,cursor:"pointer"}}>⚙</button>);
  return(
    <AppContext.Provider value={ctx}>
    <div style={{minHeight:"100vh",fontFamily:FONT,color:"#f1f1f1",padding:isMobile?"16px 12px 32px":"24px 16px"}}>
      {/* Nagłówek ma własny kontener o stałej szerokości: treść zakładek
          bywa szersza (mapa mięśni), a bez tego tytuł i przycisk wylogowania
          przeskakiwały przy każdej zmianie zakładki. */}
      <div style={{maxWidth:680,margin:"0 auto"}}>

        {/* Header — tytuł na środku. Boczne kolumny mają równą szerokość
            (minmax(0,1fr)), więc przyciski po prawej nie spychają go w lewo.
            Na telefonie ⚙ idzie na lewo, a ⏻ zostaje po prawej: obie strony
            po 44 px, a dwa przyciski obok siebie nie zmieściłyby się obok
            daty przy 320 px. „Zapisywanie…" wisi pod nagłówkiem w marginesie,
            żeby nie zabierać miejsca w rzędzie ani nie przesuwać tytułu. */}
        <div style={{position:"relative",display:"grid",gridTemplateColumns:"minmax(0,1fr) auto minmax(0,1fr)",alignItems:"center",columnGap:8,marginBottom:isMobile?16:24}}>
          <div style={{justifySelf:"start"}}>
            {isMobile&&gearBtn}
          </div>
          <div style={{minWidth:0,textAlign:"center"}}>
            <h1 style={{margin:0,fontSize:isMobile?20:24,fontWeight:700,color:BG.ink,display:"flex",alignItems:"center",justifyContent:"center",gap:"0.35em"}}>
              <Herring flip/>Śledzik<Herring/>
            </h1>
            <p style={{margin:0,color:BG.inkSoft,fontSize:isMobile?12:13,textTransform:"capitalize"}}>{new Date().toLocaleDateString("pl-PL",{weekday:"long",month:"long",day:"numeric"})}</p>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",justifyContent:"flex-end",minWidth:0}}>
            {!isMobile&&gearBtn}
            <button onClick={logout} title={`Zalogowany jako ${user.login}`} aria-label={isMobile?"Wyloguj":undefined}
              style={{background:"#1a1a1a",border:"1px solid #2a2a2a",borderRadius:10,padding:"8px 12px",minWidth:isMobile?44:0,minHeight:isMobile?44:undefined,
                maxWidth:"100%",color:"#888",fontSize:13,cursor:"pointer",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
              {isMobile?"⏻":`${user.login} · Wyloguj`}
            </button>
          </div>
          {saving&&<span role="status" style={{position:"absolute",top:"100%",right:0,fontSize:11,color:BG.inkSoft,lineHeight:"16px"}}>Zapisywanie…</span>}
        </div>

        {(!online||sync.offline)&&(
          <div role="status" style={{background:"#161616",border:"1px solid #5a4a1a",borderRadius:12,padding:"10px 14px",
            marginBottom:16,color:"#f1d58a",fontSize:13,lineHeight:1.5}}>
            📴 Brak połączenia. {sync.pending
              ?<>Zmiany czekające na wysłanie: <b>{sync.pending}</b> — pójdą same, gdy sieć wróci.</>
              :"Widzisz ostatnio zapisane dane; odhaczenia, ćwiczenia i posiłki zapiszą się, gdy sieć wróci."}
          </div>
        )}

        {showSettings&&(
          <div className="rozwin" style={{background:"#161616",border:"1px solid #2a2a2a",borderRadius:12,padding:14,marginBottom:16}}>
            <div id="tabs-visible-h" style={{fontSize:13,fontWeight:700,color:"#f1f1f1"}}>Widoczne zakładki</div>
            <div style={{fontSize:11.5,color:INK.soft,margin:"4px 0 8px",lineHeight:1.5}}>
              Odznaczone znikają z paska u góry. Dane zostają — wystarczy zaznaczyć z powrotem.
            </div>
            <div role="group" aria-labelledby="tabs-visible-h" style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(2,minmax(0,1fr))",gap:6}}>
              {TABS.map(t=>{
                const on=!hiddenTabs.includes(t.key);
                const last=on&&tabs.length===1;
                return(
                  <label key={t.key} title={last?"Musi zostać co najmniej jedna zakładka":undefined}
                    style={{display:"flex",alignItems:"center",gap:10,minHeight:44,padding:"0 12px",borderRadius:10,minWidth:0,
                      border:`1px solid ${on?"#3a3a3a":"#262626"}`,background:on?"#1e1e1e":"transparent",
                      cursor:last||saving?"default":"pointer",color:on?"#f1f1f1":INK.soft,fontSize:13,fontWeight:600}}>
                    <input type="checkbox" checked={on} disabled={last||saving} onChange={()=>toggleTabVisible(t.key)}
                      style={{width:18,height:18,margin:0,flexShrink:0,accentColor:"#4ade80",cursor:"inherit"}}/>
                    <span style={{minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.long}</span>
                  </label>
                );
              })}
            </div>
            {tabs.length===1&&(
              <div style={{fontSize:11.5,color:INK.soft,marginTop:6,lineHeight:1.5}}>Została jedna zakładka — pasek zakładek jest ukryty, aplikacja otwiera się od razu na niej.</div>
            )}

            {tabs.length>1&&(<>
            <div style={{fontSize:13,fontWeight:700,color:"#f1f1f1",marginTop:16}}>Zakładka startowa</div>
            <div style={{fontSize:11.5,color:INK.soft,margin:"4px 0 10px",lineHeight:1.5}}>
              Tu otwiera się aplikacja ze skrótu na ekranie głównym. Zapisuje się na koncie — działa tak samo na każdym urządzeniu.
            </div>
            <div role="radiogroup" aria-label="Zakładka startowa" style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {START_OPTIONS.filter(o=>!hiddenTabs.includes(parseRoute(o.path).tab)).map(o=>{
                const on=homeFor(user.startTab,hiddenTabs)===o.path;
                return(
                  <button key={o.path} role="radio" aria-checked={on} onClick={()=>{if(!on)saveStartTab(o.path===HOME?null:o.path);}}
                    style={{minHeight:44,padding:"4px 14px",borderRadius:22,cursor:on?"default":"pointer",fontSize:13,fontWeight:600,
                      border:`1px solid ${on?"#f1f1f1":"#333"}`,background:on?"#f1f1f1":"transparent",color:on?"#000":INK.soft}}>
                    {on&&"✓ "}{o.label}
                  </button>
                );
              })}
            </div>
            </>)}
          </div>
        )}

        {error&&(
          <div style={{background:"#2a0f0f",border:"1px solid #6b2020",borderRadius:12,padding:"10px 14px",
            marginBottom:16,color:"#f87171",fontSize:13,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
            <span>{error}</span>
            <button onClick={()=>setError("")} style={{background:"none",border:"none",color:"#f87171",cursor:"pointer",fontSize:16,flexShrink:0}}>✕</button>
          </div>
        )}

        {/* Main tabs */}
        {tabs.length>1&&<nav aria-label="Zakładki" style={{display:"flex",gap:4,background:"#161616",borderRadius:10,padding:4,marginBottom:isMobile?16:20}}>
          {tabs.map(({key:k,long,short})=>(
            <button key={k} onClick={()=>setMainTab(k)} aria-current={mainTab===k?"page":undefined} style={{flex:1,minWidth:0,background:mainTab===k?"#2a2a2a":"transparent",border:"none",borderRadius:8,padding:isMobile?"9px 2px":"8px 4px",color:mainTab===k?"#fff":INK.soft,fontWeight:600,cursor:"pointer",fontSize:isNarrow?11:isMobile?12:13,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{isMobile?short:long}</button>
          ))}
        </nav>}
      </div>

      {/* mapa mięśni i licznik kalorii potrzebują więcej szerokości; nawyki
          jeszcze więcej, bo stawiają obok siebie sześciokąt, listy kategorii
          i listę niewolnika */}
      {/* `key` na zakładce jest po to, żeby animacja wejścia (.wejscie)
          odpalała się przy każdej zmianie zakładki, a nie raz na starcie. */}
      <div key={mainTab} className="wejscie"
        style={{maxWidth:mainTab==="nawyki"?1400:
          // Mięśnie od 1000 px zajmują cały ekran (trzy kolumny dopasowane do
          // okna); Stabilizacja sama bierze 90% szerokości (kafle w kolumnach).
          (mainTab==="miesnie"||mainTab==="stabilizacja")&&isWide?"none":
          mainTab==="miesnie"||mainTab==="kalorie"?1180:680,margin:"0 auto"}}>
        {mainTab==="nawyki"&&<HabitsTab/>}
        {mainTab==="kalorie"&&<CaloriesTab/>}
        {/* Sylwetka według płci wybranej w kalkulatorze BMI (formularz startuje
            z ostatniego wyliczenia, więc po przeładowaniu to płeć z niego). */}
        {mainTab==="miesnie"&&<MuscleMap profile={serverProfile} sex={profile.sex==="F"?"F":"M"}/>}
        {mainTab==="stabilizacja"&&<StabilityTab/>}
      </div>
    </div>
    </AppContext.Provider>
  );
}
