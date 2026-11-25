import { useState } from "react";
import { INK, DAY_LABELS, MONTHS_PL, today, getDaysInMonth, getDaysInYear, kb, OVER, plDate } from "../lib/ui.js";
import { dayLevel, NO_LIMIT } from "../lib/calcRanges.js";

// `compact` = widok wchodzi do wąskiego kafla kategorii, a nie na całą
// szerokość zakładki: mniejsze odstępy, mniejsze podpisy, ten sam układ.
export function MonthView({habitId,logs,color,toggle,compact=false}){
  const now=new Date();
  const [year,setYear]=useState(now.getFullYear());
  const [month,setMonth]=useState(now.getMonth());
  const days=getDaysInMonth(year,month);
  const firstDow=new Date(year,month,1).getDay();
  const done=days.filter(d=>logs[`${habitId}_${d}`]).length;
  // Mianownik to dni, które już były — inaczej 15 września pokazuje „7 %"
  // przy dwóch odhaczeniach, bo liczy też dni z przyszłości.
  const elapsed=days.filter(d=>d<=today()).length;
  const rate=elapsed?Math.round((done/elapsed)*100):0;
  const prevM=()=>{if(month===0){setMonth(11);setYear(y=>y-1);}else setMonth(m=>m-1);};
  const nextM=()=>{if(month===11){setMonth(0);setYear(y=>y+1);}else setMonth(m=>m+1);};
  return(
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
        <button onClick={prevM} aria-label="Poprzedni miesiąc" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>‹</button>
        <span style={{fontSize:compact?11.5:13,fontWeight:600,color:"#ccc"}}>{MONTHS_PL[month]} {year} — {rate}%</span>
        <button onClick={nextM} aria-label="Następny miesiąc" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>›</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:compact?2:3,marginBottom:4}}>
        {DAY_LABELS.map((l,i)=><div key={i} style={{fontSize:compact?9.5:10,color:INK.muted,textAlign:"center"}}>{l}</div>)}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:compact?2:3}}>
        {Array(firstDow).fill(null).map((_,i)=><div key={`b${i}`}/>)}
        {days.map(d=>{
          const checked=logs[`${habitId}_${d}`];
          const day=parseInt(d.slice(8));
          const isT=d===today();
          const future=d>today();
          // data-tap="free": kratka siatki 7 kolumn, jej wielkość wyznacza szerokość karty
          return <div key={d} {...(future?{}:kb(()=>toggle(habitId,d)))} data-tap="free" aria-pressed={!!checked} aria-label={d}
            style={{aspectRatio:"1",borderRadius:compact?4:5,background:checked?color:"#2a2a2a",cursor:future?"default":"pointer",opacity:future?0.35:1,display:"flex",alignItems:"center",justifyContent:"center",fontSize:compact?9.5:10,color:checked?"#000":isT?"#fff":INK.muted,fontWeight:isT?700:400,outline:isT?`2px solid ${color}`:"none",outlineOffset:-1,transition:"background 0.15s"}}>{day}</div>;
        })}
      </div>
    </div>
  );
}

export function YearView({habitId,logs,color,compact=false,onYear}){
  const [year,setYearRaw]=useState(new Date().getFullYear());
  const setYear=f=>setYearRaw(y=>{const n=f(y);onYear?.(n);return n;});
  const days=getDaysInYear(year);
  const done=days.filter(d=>logs[`${habitId}_${d}`]).length;
  const elapsed=days.filter(d=>d<=today()).length;
  const rate=elapsed?Math.round((done/elapsed)*100):0;
  const byMonth=Array.from({length:12},(_,mi)=>getDaysInMonth(year,mi));
  return(
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
        <button onClick={()=>setYear(y=>y-1)} aria-label="Poprzedni rok" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>‹</button>
        <span style={{fontSize:compact?11.5:13,fontWeight:600,color:"#ccc"}}>{year} — {rate}% ({done}/{elapsed})</span>
        <button onClick={()=>setYear(y=>y+1)} aria-label="Następny rok" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>›</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:`repeat(auto-fit,minmax(${compact?52:100}px,1fr))`,gap:compact?4:6}}>
        {byMonth.map((mDays,mi)=>{
          const mDone=mDays.filter(d=>logs[`${habitId}_${d}`]).length;
          const mRate=mDays.length?mDone/mDays.length:0;
          return(
            <div key={mi}>
              <div style={{fontSize:compact?8.5:10,color:INK.muted,marginBottom:compact?2:3,textAlign:"center"}}>{MONTHS_PL[mi]}</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:compact?1:2}}>
                {Array(new Date(year,mi,1).getDay()).fill(null).map((_,i)=><div key={`b${i}`}/>)}
                {mDays.map(d=><div key={d} style={{aspectRatio:"1",borderRadius:compact?1.5:2,background:logs[`${habitId}_${d}`]?color:"#2a2a2a",opacity:logs[`${habitId}_${d}`]?0.85:0.4}} title={d}/>)}
              </div>
              <div style={{marginTop:compact?2:3,background:"#2a2a2a",borderRadius:99,height:compact?2:3,overflow:"hidden"}}>
                <div style={{width:`${mRate*100}%`,height:"100%",background:color,borderRadius:99}}/>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// `limitFor(dzień)` daje limit kcal z wyliczenia, które obowiązywało tego
// dnia (null przed pierwszym) — procent każdej kratki liczy się od niego,
// a nie od dzisiejszego limitu. Bez żadnego wyliczenia kalendarz pokazuje
// samą intensywność względem najbardziej kalorycznego dnia.
const LEVEL_COLOR={lt50:"#1e3a2a",lt85:"#22c55e",lt100:"#4ade80",
  // Te same dwa kolory, co nadwyżka w pierścieniach postępu — bursztyn
  // zaraz po przekroczeniu celu, czerwień przy dużym przekroczeniu.
  lt120:OVER.from,over:OVER.to};
const LEGEND=[["lt50","<50%"],["lt85","50–85%"],["lt100","85–100%"],["lt120","100–120%"],["over",">120%"]];

export function CalYearView({calLogs,limitFor,onYear,onPickDay}){
  const [year,setYearRaw]=useState(new Date().getFullYear());
  const setYear=f=>setYearRaw(y=>{const n=f(y);onYear?.(n);return n;});
  const byMonth=Array.from({length:12},(_,mi)=>getDaysInMonth(year,mi));
  const maxCal=Math.max(1,...Object.values(calLogs).map(v=>v||0));
  const anyLimit=byMonth.some(m=>m.some(d=>limitFor?.(d)));
  const level=d=>dayLevel(calLogs[d]||0,limitFor?.(d));
  const noLimitDays=anyLimit&&byMonth.some(m=>m.some(d=>level(d).key==="nolimit"));
  const getColor=d=>{
    const cal=calLogs[d]||0,lv=level(d);
    if(lv.key==="empty")return"#1e1e1e";
    if(lv.key!=="nolimit")return LEVEL_COLOR[lv.key];
    if(anyLimit)return NO_LIMIT;
    const intensity=Math.min(1,cal/maxCal);
    return`rgb(20,${Math.round(70+intensity*130)},50)`;
  };
  const title=d=>{
    const cal=calLogs[d]||0,lim=limitFor?.(d);
    if(!cal||!lim)return`${plDate(d)}: ${Math.round(cal)} kcal${cal&&anyLimit?" (bez limitu)":""}`;
    return`${plDate(d)}: ${Math.round(cal)} z ${lim} kcal (${Math.round(cal/lim*100)}%)`;
  };
  return(
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
        <button onClick={()=>setYear(y=>y-1)} aria-label="Poprzedni rok" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>‹</button>
        <span style={{fontSize:13,fontWeight:600,color:"#ccc"}}>Kalorie {year}</span>
        <button onClick={()=>setYear(y=>y+1)} aria-label="Następny rok" style={{background:"none",border:"none",color:"#aaa",cursor:"pointer",fontSize:18,padding:0,width:44,height:44,margin:"-10px -4px"}}>›</button>
      </div>
      {anyLimit && (
        <div style={{display:"flex",gap:10,marginBottom:10,flexWrap:"wrap"}}>
          {[...LEGEND.map(([k,l])=>[LEVEL_COLOR[k],l]),...(noLimitDays?[[NO_LIMIT,"bez limitu"]]:[])].map(([c,l])=>(
            <div key={l} style={{display:"flex",alignItems:"center",gap:4,fontSize:10,color:"#888"}}>
              <div style={{width:10,height:10,borderRadius:2,background:c}}/>{l}
            </div>
          ))}
        </div>
      )}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(100px,1fr))",gap:6}}>
        {byMonth.map((mDays,mi)=>{
          const mCal=mDays.reduce((s,d)=>s+(calLogs[d]||0),0);
          return(
            <div key={mi}>
              <div style={{fontSize:10,color:INK.muted,marginBottom:3,textAlign:"center"}}>{MONTHS_PL[mi]}</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2}}>
                {Array(new Date(year,mi,1).getDay()).fill(null).map((_,i)=><div key={`b${i}`}/>)}
                {mDays.map(d=><div key={d} title={title(d)} onClick={()=>onPickDay?.(d)}
                  style={{aspectRatio:"1",borderRadius:2,background:getColor(d),cursor:onPickDay&&d<=today()?"pointer":"default"}}/>)}
              </div>
              <div style={{fontSize:9,color:INK.muted,marginTop:3,textAlign:"center"}}>{mCal>0?`${mCal} kcal`:""}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

