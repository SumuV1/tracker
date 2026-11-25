#!/usr/bin/env node
// Generuje frontend/src/lib/bodyArt.js z grafiki pakietu react-muscle-highlighter
// (licencja MIT): sylwetkę męską i żeńską. Uruchamiany ręcznie, tylko przy
// zmianie grafiki albo przypisań.
//
// Wymaga Chrome z portem debugowania (getBBox liczy przeglądarka) oraz
// puppeteer-core, svgpath i @resvg/resvg-js w katalogu, z którego się uruchamia — nie
// w zależnościach aplikacji:
//   podman run --rm -d --name chrome --network host docker.io/zenika/alpine-chrome \
//     --no-sandbox --headless --remote-debugging-port=9233 about:blank
//   cd $(mktemp -d) && npm i puppeteer-core svgpath@2.6.0 @resvg/resvg-js && npm pack react-muscle-highlighter@1.2.0 \
//     && mkdir pkg && tar xzf react-muscle-highlighter-1.2.0.tgz -C pkg
//   node ~/tracker/scripts/gen-body-art.mjs pkg/package ~/tracker/frontend/src/lib/bodyArt.js
//
// Kształty przypisywane do naszych mięśni po GEOMETRII (lustrzana ramka), nie po
// indeksie — kolejność ścieżek po prawej stronie biblioteki różni się od lewej.
//
// Sylwetka żeńska ma w bibliotece ten sam podział na mięśnie co męska, ale
// inny układ współrzędnych (oś przodu 320,5, tyłu 1142,5, kok sięga y 0).
// Generator przenosi ją do układu męskiego: te same osie, czubek koka na
// wysokości czubka głowy mężczyzny, stopy na tej samej linii — dzięki temu
// kadry BODY_VIEW są wspólne, a sylwetka wychodzi o ok. 6 % niższa, mniej
// więcej tyle, ile wynosi średnia różnica wzrostu. Jej mięśnie zostawiały
// w konturze szerokie, nierówne pasy pustki, więc po przypisaniu są
// dopasowywane do konturu (scripts/body-fit.mjs): wypełniają go z równą
// szczeliną, jak w sylwetce męskiej.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { fitMuscles } from "./body-fit.mjs";
const puppeteer = createRequire(path.join(process.cwd(), "x.js"))("puppeteer-core");
const [PKG, OUT] = process.argv.slice(2);
if (!PKG || !OUT) { console.error("Użycie: gen-body-art.mjs <katalog pakietu> <plik wyjściowy>"); process.exit(1); }
const P = path.resolve(PKG) + "/dist/esm/";
const BROWSER = process.env.CHROME_URL || "http://127.0.0.1:9233";
const VERSION = JSON.parse(fs.readFileSync(path.join(PKG, "package.json"), "utf8")).version;

const svgpath = createRequire(path.join(process.cwd(), "x.js"))("svgpath");
const asset = async f => Object.values(await import(pathToFileURL(P+"assets/"+f+".js")))[0];
const outlines = file => Object.fromEntries([...fs.readFileSync(P+"components/"+file+".js","utf8")
  .matchAll(/d: "([^"]+)", "aria-label": "(?:fe)?male-body-outline-(front|back)"/g)].map(m=>[m[2],m[1]]));
const LICENSE=fs.readFileSync(path.join(PKG,"LICENSE"),"utf8").trim();

// Męska: osie 364 / 1084, bez przekształcenia. Żeńska: osie 320,5 / 1142,5,
// skala dobrana tak, by y 0 (czubek koka) → 96, a y 1433 (stopy) → 1351.
const FS = (1351 - 96) / 1433;
const SEX = {
  M: { front:"bodyFront", back:"bodyBack", wrapper:"SvgMaleWrapper", axis:{front:364, back:1084}, move:null },
  F: { front:"bodyFemaleFront", back:"bodyFemaleBack", wrapper:"SvgFemaleWrapper", axis:{front:320.5, back:1142.5},
       move:{ front:d=>svgpath(d).scale(FS).translate(364-320.5*FS, 96).round(1).toString(),
              back: d=>svgpath(d).scale(FS).translate(1084-1142.5*FS, 96).round(1).toString() } },
};

// Przypisanie kształtu biblioteki do naszego mięśnia. Współrzędne w ramce
// biblioteki danej płci, prawa strona już odbita na lewą.
function assignM(F, s, side, [x0, y0, x1, y1]) {
  const h = y1 - y0;
  if(F){
    if(s==="chest") return "pectoralis";
    if(s==="abs") return "rectus_abdominis";
    if(s==="biceps") return "biceps";
    if(s==="triceps") return "triceps";
    if(s==="trapezius") return "trapezius";
    if(s==="deltoids") return "deltoid_front";
    if(s==="quadriceps") return "quadriceps";
    if(s==="tibialis") return "tibialis";
    if(s==="calves") return "gastrocnemius";
    if(s==="forearm") return "forearm_front";
    // „neck": środek → szeroki szyi, ukośny pas od ucha do mostka →
    // mostkowo-obojczykowo-sutkowy, wąski pas z boku → pochyłe.
    if(s==="neck") return side==="common"?"platysma":y0<260?"sternocleidomastoid":"scalenes";
    // „obliques": trzy boczne palce pod pachą to zębaty przedni, reszta skośne.
    if(s==="obliques") return x0<=261&&y1<=495?"serratus":"obliques";
    // „adductors": najdłuższy ukośny pas do przyśrodkowej strony kolana to
    // krawiecki, krótsze kształty wewnątrz uda — przywodziciele.
    if(s==="adductors") return h>200?"sartorius":"adductors";
  } else {
    if(s==="neck"||s==="trapezius") return "trapezius";
    if(s==="deltoids") return "deltoid_back";
    if(s==="triceps") return "triceps";
    if(s==="forearm") return "forearm_back";
    if(s==="gluteal") return "gluteus";
    if(s==="hamstring") return "hamstrings";
    if(s==="calves") return "gastrocnemius";
    if(s==="adductors") return "adductors";
    if(s==="lower-back") return "erector_spinae";
    // „upper-back": duży kształt sięgający do lędźwi to najszerszy, dwa
    // mniejsze na łopatce — podgrzebieniowy i obły (dołączony do niego).
    if(s==="upper-back") return y1>500?"latissimus":"infraspinatus";
  }
  return null;
}
// Żeńska ma te same grupy, tylko inne liczby: „neck" — pas od ucha zaczyna
// się wyżej niż y 270; „obliques" — pięć krótkich palców przy żebrach to
// zębaty przedni (kończą się nad y 500), długi kształt niżej to skośne;
// „upper-back" — jak w męskiej (najszerszy sięga poniżej y 500).
function assignF(F, s, side, bb) {
  const [, y0, , y1] = bb;
  if(F && s==="neck") return side==="common"?"platysma":y0<270?"sternocleidomastoid":"scalenes";
  if(F && s==="obliques") return y1<=500?"serratus":"obliques";
  return assignM(F, s, side, bb);
}

const items=[];
for(const [sex,cfg] of Object.entries(SEX)) for(const v of ["front","back"])
  for(const m of await asset(cfg[v])) for(const side of ["left","right","common"]) (m.path[side]||[]).forEach(d=>items.push({sex,v,slug:m.slug,side,d}));
const b=await puppeteer.connect({browserURL:BROWSER});const p=await b.newPage();
const bbs=await p.evaluate(ds=>{const s=document.createElementNS("http://www.w3.org/2000/svg","svg");document.body.appendChild(s);
  return ds.map(d=>{const e=document.createElementNS("http://www.w3.org/2000/svg","path");e.setAttribute("d",d);s.appendChild(e);const bb=e.getBBox();return [bb.x,bb.y,bb.x+bb.width,bb.y+bb.height];});},items.map(i=>i.d));
await p.close();await b.disconnect();

const art={}, unassigned=[];
for(const [sex,cfg] of Object.entries(SEX)){
  const o=outlines(cfg.wrapper), mv=(v,d)=>cfg.move?cfg.move[v](d):d;
  art[sex]={ outline:[mv("front",o.front),mv("back",o.back)], parts:[], hair:[], muscles:{} };
}
items.forEach((it,i)=>{
  const cfg=SEX[it.sex], A=art[it.sex], d=cfg.move?cfg.move[it.v](it.d):it.d;
  let [x0,y0,x1,y1]=bbs[i]; const c=cfg.axis[it.v];
  if(it.side==="right") [x0,x1]=[2*c-x1,2*c-x0];           // lustro na lewą stronę
  const s=it.slug;
  if(s==="hair") return A.hair.push(d);
  if(["head","hands","feet","knees","ankles"].includes(s)) return A.parts.push(d);
  const id=(it.sex==="F"?assignF:assignM)(it.v==="front",s,it.side,[x0,y0,x1,y1]);
  if(!id) return unassigned.push(`${it.sex}/${it.v}/${s}/${it.side}`);
  (A.muscles[id]||=[]).push(d);
});
if(unassigned.length){console.error("NIEPRZYPISANE:",unassigned);process.exit(1);}
const before=Object.values(art.F.muscles).flat().length;
art.F.muscles=fitMuscles(art.F);
console.log("dopasowanie F: kształtów", before, "→", Object.values(art.F.muscles).flat().length);
const missing=Object.keys(art.M.muscles).filter(k=>!art.F.muscles[k]?.length);
if(missing.length){console.error("BRAK W SYLWETCE ŻEŃSKIEJ:",missing);process.exit(1);}
const J=x=>JSON.stringify(x);
const sexSrc=(name,A)=>`  ${name}: {
    outline: ${J(A.outline)},
    // Części ciała bez mięśni w słowniku: głowa, dłonie, stopy, kolana, kostki.
    parts: ${J(A.parts)},
    hair: ${J(A.hair)},
    muscles: {
${Object.entries(A.muscles).map(([k,v])=>`      ${k}:${J(v)},`).join("\n")}
    },
  },`;
const src=`// ── Grafika sylwetki i mięśni ──────────────────────────────────────────────
// PLIK GENEROWANY (scripts/gen-body-art.mjs) — nie edytować ręcznie. Kształty pochodzą z pakietu
// react-muscle-highlighter ${VERSION} (licencja MIT, treść niżej). Generator
// przypisuje ścieżki biblioteki do NASZYCH identyfikatorów mięśni (MUSCLES
// w lib/muscles.js) po geometrii, nie po kolejności — po prawej stronie
// biblioteki ścieżki leżą w innej kolejności niż po lewej. Zbiorcze grupy
// biblioteki są rozdzielone: „neck" → szeroki szyi / mostkowo-obojczykowo-
// sutkowy / pochyłe, „obliques" → zębaty przedni / skośne, „adductors" →
// krawiecki / przywodziciele, „upper-back" → najszerszy / podgrzebieniowy
// (z obłym). Układ współrzędnych: 1448 × 1448, przód x 0–724 (oś 364),
// tył x 724–1448 (oś 1084) — wspólny dla obu sylwetek (żeńska przeniesiona
// do niego przez generator, a jej mięśnie dopasowane do konturu —
// scripts/body-fit.mjs).

/*! Grafika sylwetki i mięśni: react-muscle-highlighter ${VERSION}
 * https://github.com/soroojshehryar/react-muscle-highlighter
 *
 * ${LICENSE.split("\n").join("\n * ").replace(/ \* $/gm," *")}
 */

// Kadry: obie sylwetki albo jedna (telefon). Postać zajmuje y 96–1351.
export const BODY_VIEW = { both:"30 80 1388 1290", front:"30 80 668 1290", back:"750 80 668 1290" };
// Sylwetka według płci z kalkulatora BMI: M — męska, F — żeńska. Obie mają
// ten sam zestaw mięśni.
export const BODY_ART = {
${sexSrc("M",art.M)}
${sexSrc("F",art.F)}
};
`;
fs.writeFileSync(OUT,src);
for(const [k,A] of Object.entries(art)) console.log(k, Object.entries(A.muscles).map(([m,v])=>`${m}:${v.length}`).join(" "), "| parts",A.parts.length,"hair",A.hair.length);
console.log("bajtów",src.length);
