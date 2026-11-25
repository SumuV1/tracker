// Dopasowanie kształtów mięśni do konturu sylwetki — używane przez
// gen-body-art.mjs dla sylwetki żeńskiej, w której mięśnie biblioteki
// zostawiały szerokie, nierówne pasy pustego konturu (talia, biodra, boki
// lędźwi, łydki, przedramiona).
//
// Na rastrze (K pikseli na jednostkę, resvg bez wygładzania krawędzi):
//  1. każdy kształt rośnie w wolne miejsce wewnątrz konturu (bez głowy,
//     dłoni, stóp, kolan i włosów) — piksel dostaje najbliższy kształt;
//  2. wszystkie są ścinane do równej szczeliny: `gap` między mięśniami
//     (mediana w sylwetce męskiej ≈ 6,7), `margin` od konturu, `partMargin`
//     od części ciała;
//  3. maska każdego kształtu jest rozmywana (zaokrąglone rogi), obrysowana
//     (marching squares), uproszczona i zapisana jako krzywe Béziera.
// Kawałki odcięte przy ścinaniu zostają tylko, gdy da się w nie trafić.
// Wymaga @resvg/resvg-js w katalogu uruchomienia (jak puppeteer-core).
import path from "path";
import { createRequire } from "module";
const { Resvg } = createRequire(path.join(process.cwd(), "x.js"))("@resvg/resvg-js");

// Rysuje ścieżki: każda grupa ma kolor = indeks. Zwraca Int32Array etykiet (0 = tło).
function rasterize(groups, K, W = 1448, H = 1448) {
  const parts = [];
  groups.forEach((ds, gi) => {
    const id = gi + 1, col = `rgb(${id & 255},${(id >> 8) & 255},${(id >> 16) & 255})`;
    for (const d of ds) parts.push(`<path d="${d}" fill="${col}"/>`);
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges"><rect width="${W}" height="${H}" fill="#000"/>${parts.join("")}</svg>`;
  const img = new Resvg(svg, { fitTo: { mode: "width", value: W * K }, shapeRendering: 0 }).render();
  const px = img.pixels, n = img.width * img.height, out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = px[4 * i] | (px[4 * i + 1] << 8) | (px[4 * i + 2] << 16);
  return { lab: out, w: img.width, h: img.height };
}

// Dokładna euklidesowa transformata odległości (Felzenszwalb–Huttenlocher).
// `src[i]` = true dla pikseli źródłowych. Zwraca odległość (w pikselach).
function edt(src, w, h) {
  const INF = 1e20, f = new Float64Array(Math.max(w, h)), d = new Float64Array(w * h);
  const v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1), g = new Float64Array(Math.max(w, h));
  const pass = (n) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      while (true) { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s <= z[k]) { k--; } else break; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; g[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = src[y * w + x] ? 0 : INF; pass(h); for (let y = 0; y < h; y++) d[y * w + x] = g[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = d[y * w + x]; pass(w); for (let x = 0; x < w; x++) d[y * w + x] = Math.sqrt(g[x]); }
  return d;
}

// Zwraca nowe `muscles` (te same identyfikatory) dla sylwetki
// { outline, parts, hair, muscles } w układzie 1448 × 1448.
export function fitMuscles(A, opts = {}) {
  const { K = 3, gap = 6, margin = 4.5, partMargin = 4, smooth = 2, tol = 0.55 } = opts;
  const ids = Object.keys(A.muscles), shapes = [];
  for (const id of ids) A.muscles[id].forEach(d => shapes.push({ id, d }));
  const o = rasterize([A.outline], K), blk = rasterize([[...A.parts, ...A.hair]], K);
  const m = rasterize(shapes.map(s => [s.d]), K);
  const { w, h } = o, n = w * h;
  // Dozwolone: wnętrze konturu bez części ciała.
  const allowed = new Uint8Array(n);
  for (let i = 0; i < n; i++) allowed[i] = o.lab[i] && !blk.lab[i] ? 1 : 0;

  // 1) Rozrost: wielokrotne źródła, kolejka kubełkowa z wagami 5/7
  //    (przybliżenie odległości euklidesowej) — piksel bierze najbliższy kształt.
  const lab = new Int32Array(n), dist = new Int32Array(n).fill(1 << 30);
  const buckets = [];
  const push = (i, d) => { (buckets[d] ||= []).push(i); };
  for (let i = 0; i < n; i++) if (m.lab[i] && allowed[i]) { lab[i] = m.lab[i]; dist[i] = 0; push(i, 0); }
  const nb = [[-1, 0, 5], [1, 0, 5], [0, -1, 5], [0, 1, 5], [-1, -1, 7], [1, -1, 7], [-1, 1, 7], [1, 1, 7]];
  for (let d = 0; d < buckets.length; d++) {
    const b = buckets[d]; if (!b) continue;
    for (const i of b) {
      if (dist[i] !== d) continue;
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy, c] of nb) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X; if (!allowed[j]) continue;
        const nd = d + c; if (nd < dist[j]) { dist[j] = nd; lab[j] = lab[i]; push(j, nd); }
      }
    }
    buckets[d] = null;
  }

  // 2) Szczeliny: odległość do granicy z innym kształtem i do brzegu
  //    (osobno kontur i części ciała).
  const bIn = new Uint8Array(n), bOut = new Uint8Array(n), bPart = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!o.lab[i]) { bOut[i] = 1; continue; }
    if (blk.lab[i]) { bPart[i] = 1; continue; }
    const L = lab[i];
    if ((x > 0 && lab[i - 1] && lab[i - 1] !== L) || (x < w - 1 && lab[i + 1] && lab[i + 1] !== L) ||
        (y > 0 && lab[i - w] && lab[i - w] !== L) || (y < h - 1 && lab[i + w] && lab[i + w] !== L)) bIn[i] = 1;
  }
  const dIn = edt(bIn, w, h), dOut = edt(bOut, w, h), dPart = edt(bPart, w, h);
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (lab[i] && dIn[i] >= gap / 2 * K && dOut[i] >= margin * K && dPart[i] >= partMargin * K) keep[i] = 1;

  // 3) Każdy kształt osobno: maska → rozmycie (zaokrąglone rogi) → kontur.
  const out = {}; ids.forEach(id => out[id] = []);
  const box = shapes.map(() => [w, h, -1, -1]);
  for (let i = 0; i < n; i++) if (keep[i]) { const s = lab[i] - 1, x = i % w, y = (i / w) | 0, b = box[s];
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  // Margines tablicy większy niż zasięg rozmycia (3 przebiegi pudełkowe), inaczej
  // izolinia dochodzi do brzegu i obrys się urywa.
  const R = 3 * Math.max(1, Math.round(smooth * K * 0.85)) + 3;
  shapes.forEach((s, si) => {
    const b = box[si]; if (b[2] < 0) throw new Error(`body-fit: kształt ${s.id} zniknął przy ścinaniu`);
    const x0 = b[0] - R - 2, y0 = b[1] - R - 2, W = b[2] - x0 + R + 3, H = b[3] - y0 + R + 3;
    let f = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x0 + x, Y = y0 + y;
      if (X >= 0 && Y >= 0 && X < w && Y < h && keep[Y * w + X] && lab[Y * w + X] === si + 1) f[y * W + x] = 1; }
    f = blur(f, W, H, smooth * K);
    const cs = contours(f, W, H, 0.5);
    // Główny kawałek zostaje zawsze; odcięte przy ścinaniu tylko wtedy, gdy
    // są na tyle duże, żeby w nie trafić (≥ 150 j², ≥ 20 % głównego).
    const big = cs.map(l => [l, Math.abs(area(l)) / K / K]).sort((x, y) => y[1] - x[1]);
    big.forEach(([loop, ar], li) => {
      if (li && (ar < 150 || ar < 0.2 * big[0][1])) return;
      const pts = rdp(loop.map(([x, y]) => [(x + x0) / K, (y + y0) / K]), tol);
      if (pts.length >= 3) out[s.id].push(catmull(pts));
    });
  });
  return out;
}

// Rozmycie gaussowskie (trzy przebiegi pudełkowe).
function blur(a, W, H, sigma) {
  const r = Math.max(1, Math.round(sigma * 0.85));
  let s = a, t = new Float32Array(W * H);
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < H; y++) { let acc = 0; const o = y * W;
      for (let x = -r; x < W + r; x++) { const add = x + r < W && x + r >= 0 ? s[o + x + r] : 0, sub = x - r - 1 >= 0 && x - r - 1 < W ? s[o + x - r - 1] : 0; acc += add - sub; if (x >= 0 && x < W) t[o + x] = acc / (2 * r + 1); } }
    [s, t] = [t, s];
    for (let x = 0; x < W; x++) { let acc = 0;
      for (let y = -r; y < H + r; y++) { const add = y + r < H && y + r >= 0 ? s[(y + r) * W + x] : 0, sub = y - r - 1 >= 0 && y - r - 1 < H ? s[(y - r - 1) * W + x] : 0; acc += add - sub; if (y >= 0 && y < H) t[y * W + x] = acc / (2 * r + 1); } }
    [s, t] = [t, s];
  }
  return s;
}

// Marching squares: zamknięte pętle izolinii `lv`. Punkty identyfikujemy
// numerem krawędzi siatki (poziome: 2·i, pionowe: 2·i+1), nie współrzędnymi,
// więc łączenie odcinków jest jednoznaczne.
function contours(f, W, H, lv) {
  const next = new Map(), pos = new Map();
  const hE = (x, y) => 2 * (y * W + x), vE = (x, y) => 2 * (y * W + x) + 1;
  const pt = (id) => {
    if (pos.has(id)) return pos.get(id);
    const i = id >> 1, x = i % W, y = (i / W) | 0, v0 = f[i];
    const v1 = id & 1 ? f[i + W] : f[i + 1], t = (lv - v0) / (v1 - v0);
    const p = id & 1 ? [x, y + t] : [x + t, y]; pos.set(id, p); return p;
  };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = f[y * W + x], b = f[y * W + x + 1], c = f[(y + 1) * W + x + 1], d = f[(y + 1) * W + x];
    const idx = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const T = hE(x, y), B = hE(x, y + 1), L = vE(x, y), R = vE(x + 1, y);
    // kierunek: wnętrze po prawej (oś y w dół)
    const tab = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[R, T]], 5: [[L, T], [R, B]], 6: [[B, T]], 7: [[L, T]], 8: [[T, L]], 9: [[T, B]], 10: [[T, R], [B, L]], 11: [[T, R]], 12: [[R, L]], 13: [[R, B]], 14: [[B, L]] };
    for (const [p, q] of tab[idx]) next.set(p, q);
  }
  const loops = [], used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = []; let cur = start;
    while (cur !== undefined && !used.has(cur)) { used.add(cur); loop.push(pt(cur)); cur = next.get(cur); }
    if (cur !== start) throw new Error("body-fit: otwarta pętla obrysu");
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}
const area = p => p.reduce((s, [x, y], i) => { const [X, Y] = p[(i + 1) % p.length]; return s + x * Y - X * y; }, 0) / 2;
function rdp(pts, eps) {
  // zamknięta pętla: dzielimy w dwóch najdalszych punktach
  const far = (a) => { let bi = 0, bd = -1; pts.forEach((p, i) => { const d = (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2; if (d > bd) { bd = d; bi = i; } }); return bi; };
  const i1 = far(pts[0]), i2 = far(pts[i1]);
  const [s, e] = i1 < i2 ? [i1, i2] : [i2, i1];
  const simp = arr => { if (arr.length < 3) return arr; const [a, b] = [arr[0], arr[arr.length - 1]]; let bi = 0, bd = 0;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    for (let i = 1; i < arr.length - 1; i++) { const p = arr[i]; const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > bd) { bd = d; bi = i; } }
    return bd > eps ? [...simp(arr.slice(0, bi + 1)).slice(0, -1), ...simp(arr.slice(bi))] : [a, b]; };
  const A1 = simp(pts.slice(s, e + 1)), A2 = simp([...pts.slice(e), ...pts.slice(0, s + 1)]);
  return [...A1.slice(0, -1), ...A2.slice(0, -1)];
}
// Zamknięta krzywa Catmulla-Roma jako sześcienne Béziery.
function catmull(p) {
  const n = p.length, f = v => +v.toFixed(1), P = i => p[(i + n) % n];
  let s = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    s += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return s + "Z";
}
