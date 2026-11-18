import { CATEGORIES, DAY_LABELS, INK , BG, kb, habLayout } from "../lib/ui.js";
import { IconBtn, DeleteBtn, TimePickerForm } from "../components/buttons.jsx";
import { Swatch, DurationChips, RequiredSwitch, HabitTimeEditor, fmtDuration } from "../components/habitTime.jsx";
import { MonthView, YearView } from "../components/calendar.jsx";
import { HabitHex } from "../components/charts.jsx";
import { useApp } from "../lib/appContext.js";
import { TabIntro } from "../components/TabIntro.jsx";
import GoalsView from "./Goals.jsx";
import DayPlan from "./DayPlan.jsx";
import { ViewSwitch } from "../components/ViewSwitch.jsx";

// Trzy widoki zakładki: nawyki (codzienne kroki), grafik (te same nawyki
// na osi doby, dnia albo tygodnia) i cele (kierunek, pod który się je
// podpina). Widok wynika z adresu — /nawyki, /nawyki/grafik albo /nawyki/cele.
const HAB_VIEWS=[["nawyki","🌱 Nawyki"],["plan","🗓 Grafik"],["cele","🎯 Cele"]];

export default function HabitsTab(){
  const { habView, setHabView, isMobile }=useApp();
  return(
    <div>
      <TabIntro eyebrow="NAWYKI I CELE" color="#4ade80">
        Odhaczaj nawyki każdego dnia — sześciokąt pokazuje, ile już za Tobą. Grafik rozkłada je na godziny dnia i tygodnia, cele zbierają pod jeden kierunek.
      </TabIntro>
      <ViewSwitch opts={HAB_VIEWS} value={habView} onChange={setHabView} isMobile={isMobile}/>
      {habView==="cele"?<GoalsView/>:habView==="plan"?<DayPlan/>:<HabitsView/>}
    </div>
  );
}

function HabitsView(){
  const { goalsByHabit, addAvoid, addHabit, avoidItems, avoidName, avoidNote, days7, deleteAvoid, deleteHabit, editAvoidId, editAvoidNote, editAvoidVal, editNameId, editNameVal, editTimeId, ensureYear, newDuration, setNewDuration, newRequired, setNewRequired, updateRequired, expandedHabit, getStreak, habCat, setHabCat, getView, getWeeklyRate, habitLogs, habits, habitsByCat, isChecked, isMobile, isWide, isXWide, newCat, newName, newTime, saveAvoid, setAvoidName, setAvoidNote, setEditAvoidId, setEditAvoidNote, setEditAvoidVal, setEditNameId, setEditNameVal, setEditTimeId, setExpandedHabit, setNewCat, setNewName, setNewTime, setShowAvoidForm, setShowForm, setView, showAvoidForm, showForm, startEditAvoid, todayStr, toggleHabit, updateName, updateTime }=useApp();
  const renderHabitCard=(habit,cat)=>{
    const checked=isChecked(habit.id,todayStr);
    const streak=getStreak(habit.id);
    const rate7=getWeeklyRate(habit.id);
    const open=!!expandedHabit[habit.id];
    const view=getView(habit.id);
    const isEditingTime=editTimeId===habit.id;
    return(
      <div key={habit.id} style={{background:"#161616",border:`1px solid ${checked?cat.color+"44":"#1e1e1e"}`,
        borderRadius:12,padding:"10px 11px",marginBottom:8,transition:"border-color 0.2s"}}>
        <div style={{display:"flex",alignItems:"flex-start",gap:9}}>
          {/* Główna akcja aplikacji. Kółko zostaje 24 px, ale przycisk pod nim
              ma pełny cel dotyku — kciuk obok kółka nie może wchodzić w edycję nazwy. */}
          <button type="button" onClick={()=>toggleHabit(habit.id,todayStr)} aria-label={checked?"Odznacz":"Odhacz"} aria-pressed={checked}
            style={{width:isMobile?44:32,height:isMobile?44:32,margin:isMobile?"-10px -6px -10px -10px":"-4px -2px -4px -4px",background:"none",border:"none",padding:0,
              cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
            <span style={{width:24,height:24,borderRadius:"50%",border:`2px solid ${cat.color}`,background:checked?cat.color:"transparent",
              display:"flex",alignItems:"center",justifyContent:"center",transition:"background 0.2s"}}>
              {checked&&<span className="fajka" style={{color:"#000",fontSize:12,fontWeight:700}}>✓</span>}
            </span>
          </button>
          <div style={{flex:1,minWidth:0}}>
            {editNameId===habit.id?(
              <div style={{display:"flex",gap:5,alignItems:"center"}}>
                <input value={editNameVal} autoFocus
                  onChange={e=>setEditNameVal(e.target.value)}
                  onKeyDown={e=>{if(e.key==="Enter")updateName(habit.id,editNameVal);if(e.key==="Escape")setEditNameId(null);}}
                  style={{flex:1,minWidth:0,background:"#0a0a0a",border:`1px solid ${cat.color}`,borderRadius:6,padding:"4px 8px",color:"#fff",fontSize:13,fontWeight:600,outline:"none"}}/>
                <IconBtn onClick={()=>updateName(habit.id,editNameVal)} title="Zapisz nazwę" size={24} bg="#1a3a1a" border="#2d6b20" color="#86efac">✓</IconBtn>
                <IconBtn onClick={()=>setEditNameId(null)} title="Anuluj" size={24} bg="#222" border="#444" color="#aaa">✕</IconBtn>
              </div>
            ):(
              <div {...kb(()=>{setEditNameId(habit.id);setEditNameVal(habit.name);})} data-tap="pad" title="Kliknij, aby zmienić nazwę" aria-label={`${habit.name} — zmień nazwę`}
                style={{fontWeight:600,fontSize:13.5,lineHeight:1.3,wordBreak:"break-word",cursor:"pointer",
                  opacity:checked?0.5:1,textDecoration:checked?"line-through":"none"}}>{habit.name} <span aria-hidden="true" style={{fontSize:10,color:INK.faint,opacity:0.8}}>✎</span></div>
            )}
            <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap",marginTop:3}}>
              {/* Cele, którym służy nawyk — sam podpis; podpina się w widoku celów. */}
              {(goalsByHabit[habit.id]||[]).filter(g=>!g.achievedAt).map(g=>(
                <span key={g.id} title={`Służy celowi: ${g.name}`} style={{fontSize:11,color:INK.soft,background:"#1f1f1f",borderRadius:6,
                  padding:"1px 6px",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>🎯 {g.name}</span>
              ))}
              {streak>0&&<span style={{fontSize:11,color:checked?"#888":INK.faint}} title={checked?`${streak} dni z rzędu`:`${streak} dni z rzędu — dziś jeszcze nie`}>🔥 {streak}{!checked&&<span style={{color:INK.faint}}> · dziś jeszcze nie</span>}</span>}
              <button onClick={()=>setEditTimeId(isEditingTime?null:habit.id)} data-tap="pad" title="Godzina i długość w planie dnia"
                style={{background:habit.reminderTime?"#222":"none",border:"none",borderRadius:6,
                  padding:habit.reminderTime?"2px 7px":"2px 2px",color:habit.reminderTime?"#aaa":INK.faint,fontSize:11,cursor:"pointer"}}>
                🕐{habit.reminderTime?` ${habit.reminderTime} · ${fmtDuration(habit.durationMin||30)}`:""}
              </button>
              {/* Jedno tapnięcie przełącza: obowiązkowy (pełny blok w planie
                  dnia) ↔ opcjonalny (blok w paski). */}
              <button onClick={()=>updateRequired(habit.id,!habit.required)} data-tap="pad" aria-label={`${habit.required?"Obowiązkowy":"Opcjonalny"} — przełącz`}
                title="Obowiązkowy czy opcjonalny — przełącz"
                style={{display:"inline-flex",alignItems:"center",gap:5,background:"#1f1f1f",border:"none",borderRadius:6,
                  padding:"2px 7px",color:INK.soft,fontSize:11,cursor:"pointer"}}>
                <Swatch color={cat.color} required={habit.required} size={9}/>{habit.required?"obowiązkowy":"opcjonalny"}
              </button>
            </div>
          </div>
          <DeleteBtn onDelete={()=>deleteHabit(habit.id)} title="Usuń nawyk" size={24}/>
        </div>
        {isEditingTime&&(
          <div style={{marginTop:9}}>
            {/* stacked: w wąskim kaflu siatka godzin i przyciski nie zmieszczą się obok siebie */}
            <HabitTimeEditor stacked habit={habit} onSave={(t,d)=>updateTime(habit.id,t,d)}
              onClose={()=>setEditTimeId(null)} onRemove={habit.reminderTime?()=>updateTime(habit.id,""):null}/>
          </div>
        )}
        <button onClick={()=>setExpandedHabit(p=>({...p,[habit.id]:!p[habit.id]}))}
          style={{width:"100%",marginTop:8,background:open?"#1c1c1c":"transparent",border:"1px solid #232323",
            borderRadius:8,color:open?"#999":INK.soft,cursor:"pointer",fontSize:11,fontWeight:600,padding:0,minHeight:isMobile?36:28,
            display:"flex",alignItems:"center",justifyContent:"center",gap:5}}>
          {open?"▲ Zwiń":"▼ Postęp"}
        </button>
        {open&&(
          <div style={{marginTop:9,paddingTop:9,borderTop:"1px solid #1e1e1e"}}>
            <div style={{display:"flex",gap:3,marginBottom:9}}>
              {["7dni","miesiąc","rok"].map(v=>(
                <button key={v} onClick={()=>setView(habit.id,v)}
                  style={{flex:1,background:view===v?cat.color:"#1f1f1f",color:view===v?"#000":INK.soft,border:"none",
                    borderRadius:6,padding:0,minHeight:isMobile?36:28,fontSize:11,fontWeight:700,cursor:"pointer"}}>{v}</button>
              ))}
            </div>
            {view==="7dni"&&(
              <div>
                <div style={{display:"flex",gap:3,marginBottom:8}}>
                  {days7.map(d=>{
                    const done=isChecked(habit.id,d);
                    const di=new Date(d+"T00:00:00").getDay();
                    return(
                      // Klikalna jest cała kolumna (pasek + podpis dnia), nie sam
                      // 24-pikselowy pasek — inaczej cel dotyku był za niski.
                      <div key={d} {...kb(()=>toggleHabit(habit.id,d))} title={d} aria-label={d} aria-pressed={done}
                        style={{flex:1,minWidth:0,textAlign:"center",padding:"2px 0",cursor:"pointer"}}>
                        <div style={{height:24,borderRadius:5,background:done?cat.color:"#2a2a2a",transition:"background 0.2s"}}/>
                        <div style={{fontSize:9,color:INK.muted,marginTop:3}}>{DAY_LABELS[di]}</div>
                      </div>
                    );
                  })}
                </div>
                <div style={{background:"#2a2a2a",borderRadius:99,height:5,overflow:"hidden"}}>
                  <div style={{width:`${rate7}%`,height:"100%",background:cat.color,borderRadius:99,transition:"width 0.4s"}}/>
                </div>
              </div>
            )}
            {view==="miesiąc"&&<MonthView compact habitId={habit.id} logs={habitLogs} color={cat.color} toggle={toggleHabit}/>}
            {view==="rok"&&<YearView compact habitId={habit.id} logs={habitLogs} color={cat.color} onYear={ensureYear}/>}
            <div style={{fontSize:10.5,color:INK.muted,marginTop:8,lineHeight:1.4}}>
              {streak>0?`🔥 ${streak} dni z rzędu`:"Zacznij serię już dziś!"}{view==="7dni"?` · ${rate7}% w tygodniu`:""}
            </div>
          </div>
        )}
      </div>
    );
  };
  const statyKat=CATEGORIES.map(cat=>{
    const list=habitsByCat[cat.label]||[];
    return {cat,done:list.filter(h=>isChecked(h.id,todayStr)).length,total:list.length};
  });
  // Wybrana kategoria to jednocześnie rozwinięta sekcja i podświetlony wycinek
  // — jeden stan zamiast dwóch, więc rysunek i lista nie mogą się rozjechać.
  const wybierz=label=>{
    const nowy=habCat===label?null:label;
    setHabCat(nowy);
    if(nowy)requestAnimationFrame(()=>document.getElementById("kat-"+CATEGORIES.findIndex(c=>c.label===nowy))
      ?.scrollIntoView?.({behavior:"smooth",block:"nearest"}));
  };

  // Sześciokąt, nawyki, lista niewolnika — szerokości i progi w habLayout.
  const L=habLayout({isMobile,isWide,isXWide});
  return(
    <div style={L.grid}>

      {/* ── lewa kolumna: sześciokąt ── */}
      <div style={{minWidth:0,position:isWide?"sticky":"static",top:16}}>
        {habits.length>0&&(
          <div style={{background:"#121317",border:"1px solid #1e1e1e",borderRadius:14,padding:isMobile?8:16}}>
            <HabitHex stats={statyKat} selected={habCat} onSelect={wybierz} size={L.hexSize}/>
            <div style={{fontSize:11,color:INK.faint,textAlign:"center",marginTop:10,lineHeight:1.5}}>
              {habCat?"Tapnij ponownie, żeby zwinąć.":"Tapnij wycinek, żeby rozwinąć kategorię."}
            </div>
          </div>
        )}
      </div>

      <div style={L.rest}>
      {/* ── środek: nawyki, każda kategoria jako lista rozwijana ── */}
      <div style={{minWidth:0}}>
        {habits.length===0&&(
          <div style={{textAlign:"center",padding:"60px 0",color:INK.muted}}>
            <div style={{fontSize:40,marginBottom:12}}>🌱</div>
            <p>Brak nawyków. Dodaj swój pierwszy!</p>
          </div>
        )}
        {habits.length>0&&statyKat.map(({cat,done,total},i)=>{
          const open=habCat===cat.label;
          return(
            <div key={cat.label} id={"kat-"+i} style={{background:"#121317",border:`1px solid ${open?cat.color+"55":"#1e1e1e"}`,
              borderRadius:14,marginBottom:8,overflow:"hidden"}}>
              <div {...kb(()=>wybierz(cat.label))} aria-expanded={open}
                style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",cursor:"pointer",minHeight:56}}>
                <span style={{width:11,height:11,borderRadius:3,background:cat.color,flexShrink:0}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:14,fontWeight:700,color:"#f0f0f0",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{cat.label}</div>
                  {/* Pasek zostaje widoczny po zwinięciu — bez niego zwinięta
                      sekcja nie mówi nic poza nazwą. */}
                  <div style={{background:"#232323",borderRadius:99,height:4,overflow:"hidden",marginTop:6,maxWidth:220}}>
                    <div style={{width:total?`${(done/total)*100}%`:"0%",height:"100%",background:cat.color,borderRadius:99,transition:"width .35s cubic-bezier(.2,.8,.3,1)"}}/>
                  </div>
                </div>
                <span style={{fontSize:12,color:INK.soft,flexShrink:0,fontVariantNumeric:"tabular-nums"}}>{total?`${done}/${total}`:"—"}</span>
                <span aria-hidden="true" style={{color:INK.muted,fontSize:11,flexShrink:0,display:"inline-block",
                  transition:"transform .22s cubic-bezier(.2,.8,.3,1)",transform:open?"rotate(180deg)":"none"}}>▼</span>
              </div>
              {open&&(
                <div className="rozwin" style={{padding:"0 12px 12px"}}>
                  {total===0&&(
                    <div style={{fontSize:12,color:INK.faint,fontStyle:"italic",padding:"2px 2px 10px"}}>
                      Nic tu jeszcze nie ma — dodaj pierwszy nawyk w tej kategorii.
                    </div>
                  )}
                  {(habitsByCat[cat.label]||[]).map(h=>renderHabitCard(h,cat))}
                </div>
              )}
            </div>
          );
        })}

        {showForm&&(
          <div style={{background:"#161616",border:"1px solid #2a2a2a",borderRadius:14,padding:16,marginTop:12}}>
            <input value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addHabit()} placeholder="Nazwa nawyku…"
              style={{width:"100%",background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"10px 12px",color:"#fff",fontSize:14,boxSizing:"border-box",marginBottom:10,outline:"none"}} autoFocus/>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
              {/* Nazwa kategorii w kolorze tekstu, tożsamość niesie kropka —
                  przy sześciu kolorach etykieta w barwie serii robi się
                  nieczytelna, a i tak nie odróżnia dwóch sąsiednich. */}
              {CATEGORIES.map(c=>{
                const on=newCat===c.label;
                return(
                  <button key={c.label} onClick={()=>setNewCat(c.label)} aria-pressed={on}
                    style={{display:"flex",alignItems:"center",gap:7,minHeight:44,border:`1px solid ${on?c.color:"#333"}`,
                      background:on?c.bg:"transparent",color:on?"#f1f1f1":INK.soft,borderRadius:22,padding:"4px 14px",
                      cursor:"pointer",fontSize:13,fontWeight:600}}>
                    <span style={{width:10,height:10,borderRadius:3,background:c.color,flexShrink:0}}/>
                    {c.label}
                  </button>
                );
              })}
            </div>
            <div style={{marginBottom:14}}>
              <label style={{fontSize:12,color:"#888",display:"block",marginBottom:8}}>Godzina (opcjonalnie) — z nią nawyk staje się blokiem w planie dnia</label>
              <TimePickerForm value={newTime} onChange={setNewTime}/>
              {newTime&&<button onClick={()=>setNewTime("")} style={{marginTop:6,background:"none",border:"none",color:INK.soft,cursor:"pointer",fontSize:12,padding:"8px 0",minHeight:36}}>Usuń godzinę ×</button>}
              {newTime&&(
                <div style={{marginTop:8}}>
                  <div style={{fontSize:12,color:"#888",marginBottom:8}}>Długość</div>
                  <DurationChips value={newDuration} onChange={setNewDuration}/>
                </div>
              )}
            </div>
            <div style={{marginBottom:14}}>
              <div style={{fontSize:12,color:"#888",marginBottom:8}}>Rodzaj</div>
              <RequiredSwitch value={newRequired} onChange={setNewRequired} color={(CATEGORIES.find(c=>c.label===newCat)||CATEGORIES[0]).color}/>
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={addHabit} style={{background:"#fff",color:"#000",border:"none",borderRadius:8,padding:"8px 20px",fontWeight:600,cursor:"pointer",flex:1}}>Dodaj</button>
              <button onClick={()=>{setShowForm(false);setNewName("");setNewTime("");setNewDuration(30);setNewRequired(true);}} style={{background:"#222",color:"#aaa",border:"none",borderRadius:8,padding:"8px 16px",cursor:"pointer"}}>Anuluj</button>
            </div>
          </div>
        )}
        {!showForm&&(
          <button onClick={()=>{if(habCat)setNewCat(habCat);setShowForm(true);}} style={{width:"100%",marginTop:12,padding:"13px",
            borderRadius:12,border:"2px dashed #333",background:BG.panel,color:INK.soft,
            fontWeight:600,fontSize:14,cursor:"pointer"}}>
            + Dodaj nawyk
          </button>
        )}
      </div>

      {/* prawa kolumna (albo pod nawykami, gdy nie ma na nią miejsca) */}
      <div style={{background:"#161616",border:"1px solid #1e1e1e",borderRadius:14,padding:16,minWidth:0,
        position:L.sideSticky?"sticky":"static",top:16}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:17}}>⛓️</span>
          <div style={{fontWeight:700,fontSize:15,color:"#f1f1f1"}}>Lista niewolnika</div>
          <span style={{marginLeft:"auto",fontSize:11,color:INK.soft}}>{avoidItems.length}</span>
        </div>
        <div style={{fontSize:11.5,color:INK.soft,lineHeight:1.55,margin:"6px 0 14px"}}>
          Rzeczy, od których trzymasz się z daleka. Odwrotność nawyku — nie ma tu czego odhaczać,
          liczy się sama lista.
        </div>

        {avoidItems.length===0&&(
          <div style={{textAlign:"center",padding:"24px 0",color:INK.faint}}>
            <div style={{fontSize:26,marginBottom:8}}>🚫</div>
            <div style={{fontSize:12.5}}>Lista jest pusta.</div>
          </div>
        )}
        {avoidItems.map(it=>(
          <div key={it.id} style={{background:"#0f0f0f",border:"1px solid #241818",borderLeft:"3px solid #b03b3b",
            borderRadius:10,padding:"9px 11px",marginBottom:8,display:"flex",alignItems:"flex-start",gap:8}}>
            <div style={{flex:1,minWidth:0}}>
              {editAvoidId===it.id?(
                <div>
                  <div style={{display:"flex",gap:5,alignItems:"center"}}>
                    <input value={editAvoidVal} autoFocus
                      onChange={e=>setEditAvoidVal(e.target.value)}
                      onKeyDown={e=>{if(e.key==="Enter")saveAvoid(it.id);if(e.key==="Escape")setEditAvoidId(null);}}
                      style={{flex:1,minWidth:0,background:"#0a0a0a",border:"1px solid #b03b3b",borderRadius:6,padding:"4px 8px",color:"#fff",fontSize:13,fontWeight:600,outline:"none"}}/>
                    <IconBtn onClick={()=>saveAvoid(it.id)} title="Zapisz" size={24} bg="#1a3a1a" border="#2d6b20" color="#86efac">✓</IconBtn>
                    <IconBtn onClick={()=>setEditAvoidId(null)} title="Anuluj" size={24} bg="#222" border="#444" color="#aaa">✕</IconBtn>
                  </div>
                  <input value={editAvoidNote} placeholder="Dlaczego (opcjonalnie)"
                    onChange={e=>setEditAvoidNote(e.target.value)}
                    onKeyDown={e=>{if(e.key==="Enter")saveAvoid(it.id);if(e.key==="Escape")setEditAvoidId(null);}}
                    style={{width:"100%",boxSizing:"border-box",marginTop:6,background:"#0a0a0a",border:"1px solid #2a2a2a",borderRadius:6,padding:"4px 8px",color:"#ccc",fontSize:11.5,outline:"none"}}/>
                </div>
              ):(
                <>
                  <div {...kb(()=>startEditAvoid(it))} data-tap="pad" title="Kliknij, aby zmienić" aria-label={`${it.name} — zmień`}
                    style={{fontSize:13,fontWeight:600,color:"#e8e8e8",cursor:"pointer",wordBreak:"break-word",lineHeight:1.35}}>{it.name}</div>
                  {it.note&&(
                    <div onClick={()=>startEditAvoid(it)} aria-hidden="true" style={{fontSize:11,color:INK.soft,marginTop:4,lineHeight:1.5,cursor:"pointer"}}>{it.note}</div>
                  )}
                </>
              )}
            </div>
            <DeleteBtn onDelete={()=>deleteAvoid(it.id)} title="Usuń z listy" size={24}/>
          </div>
        ))}

        {showAvoidForm?(
          <div style={{background:"#0f0f0f",border:"1px solid #2a2a2a",borderRadius:10,padding:11,marginTop:10}}>
            <input value={avoidName} onChange={e=>setAvoidName(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&addAvoid()} placeholder="Od czego trzymasz się z daleka?" autoFocus
              style={{width:"100%",boxSizing:"border-box",background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"9px 11px",color:"#fff",fontSize:13,marginBottom:8,outline:"none"}}/>
            <input value={avoidNote} onChange={e=>setAvoidNote(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&addAvoid()} placeholder="Dlaczego (opcjonalnie)"
              style={{width:"100%",boxSizing:"border-box",background:"#0a0a0a",border:"1px solid #333",borderRadius:8,padding:"9px 11px",color:"#fff",fontSize:12.5,marginBottom:10,outline:"none"}}/>
            <div style={{display:"flex",gap:8}}>
              <button onClick={addAvoid} disabled={!avoidName.trim()}
                style={{flex:1,background:avoidName.trim()?"#b03b3b":"#222",color:avoidName.trim()?"#fff":INK.muted,border:"none",borderRadius:8,padding:"8px 16px",fontWeight:700,fontSize:13,cursor:avoidName.trim()?"pointer":"not-allowed"}}>Dodaj</button>
              <button onClick={()=>{setShowAvoidForm(false);setAvoidName("");setAvoidNote("");}}
                style={{background:"#222",color:"#aaa",border:"none",borderRadius:8,padding:"8px 16px",cursor:"pointer",fontSize:13}}>Anuluj</button>
            </div>
          </div>
        ):(
          <button onClick={()=>setShowAvoidForm(true)} style={{width:"100%",marginTop:8,padding:"11px",
            borderRadius:12,border:"2px dashed #3a2020",background:"transparent",color:"#a05555",
            fontWeight:600,fontSize:13,cursor:"pointer"}}>
            + Dodaj do listy
          </button>
        )}
      </div>
      </div>
    </div>
  );
}
