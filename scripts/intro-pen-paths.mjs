// Erzeugt src/intro/introPen.ts: Schreibpfade (Mittellinien) der Wortmarke „Scriptavelle“.
// Die Glyphen werden im Browser gerastert, per Zhang-Suen ausgedünnt, kurze Serifen-Äste
// entfernt und die Striche in einer natürlichen Schreibreihenfolge verbunden.
//   NODE_PATH=… node scripts/intro-pen-paths.mjs [Vorschau.png]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const src = readFileSync(new URL('../src/intro/introArt.ts', import.meta.url), 'utf8');
const ART = JSON.parse(src.slice(src.indexOf('= {') + 2, src.lastIndexOf('};') + 1));
const glyphs = ART.word.glyphs;

// Startpunkt je Buchstabe (Anteil der Glyphenbox: x von links, y von oben)
const HINTS = [
  [0.95, 0.05], // S
  [0.95, 0.2], // c
  [0.05, 0.25], // r
  [0.25, 0.45], // i
  [0.5, 0.15], // p
  [0.6, 0.0], // t
  [0.9, 0.0], // a
  [0.0, 0.05], // v
  [0.05, 0.62], // e
  [0.85, 0.0], // l
  [0.85, 0.0], // l
  [0.05, 0.62], // e
];

// Serifen-Schwelle je Buchstabe (Anteil der Glyphenhöhe), sonst 0,075
const PRUNE = { 4: 0.17 };

const browser = await chromium.launch();
const page = await browser.newPage();
const res = await page.evaluate(
  ({ glyphs, HINTS, PRUNE }) => {
    const S = 0.36; // Pixel je Schrifteinheit
    globalThis.__dbg = [];
    const out = [];
    const preview = document.createElement('canvas');
    for (let gi = 0; gi < glyphs.length; gi++) {
      const path = new Path2D(glyphs[gi]);
      // exakte Box über ein SVG-Element (Pfade enthalten auch H/V-Befehle)
      const ns = 'http://www.w3.org/2000/svg';
      const svgEl = document.createElementNS(ns, 'svg');
      const pe = document.createElementNS(ns, 'path');
      pe.setAttribute('d', glyphs[gi]);
      svgEl.appendChild(pe);
      document.body.appendChild(svgEl);
      const bb = pe.getBBox();
      svgEl.remove();
      const minX = bb.x, maxX = bb.x + bb.width, minY = bb.y, maxY = bb.y + bb.height;
      const pad = 6;
      const W = Math.ceil((maxX - minX) * S) + pad * 2;
      const H = Math.ceil((maxY - minY) * S) + pad * 2;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.setTransform(S, 0, 0, S, pad - minX * S, pad - minY * S);
      g.fill(path);
      const img = g.getImageData(0, 0, W, H).data;
      const A = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) A[i] = img[i * 4 + 3] > 110 ? 1 : 0;
      // Abstandstransformation (Chamfer 3-4) für die Strichbreite
      const D = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) D[i] = A[i] ? 1e9 : 0;
      const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : D[y * W + x]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x]) D[y * W + x] = Math.min(D[y * W + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) if (A[y * W + x]) D[y * W + x] = Math.min(D[y * W + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
      // Zhang-Suen-Ausdünnung
      const B = A.slice();
      const px = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : B[y * W + x]);
      let changed = true;
      while (changed) {
        changed = false;
        for (let step = 0; step < 2; step++) {
          const del = [];
          for (let y = 1; y < H - 1; y++)
            for (let x = 1; x < W - 1; x++) {
              if (!B[y * W + x]) continue;
              const p2 = px(x, y - 1), p3 = px(x + 1, y - 1), p4 = px(x + 1, y), p5 = px(x + 1, y + 1), p6 = px(x, y + 1), p7 = px(x - 1, y + 1), p8 = px(x - 1, y), p9 = px(x - 1, y - 1);
              const n = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
              if (n < 2 || n > 6) continue;
              const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
              let t = 0;
              for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) t++;
              if (t !== 1) continue;
              if (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
              del.push(y * W + x);
            }
          for (const i of del) B[i] = 0;
          if (del.length) changed = true;
        }
      }
      // Graph aus Skelettpixeln
      const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      const nb = (i) => {
        const x = i % W, y = (i / W) | 0;
        const r = [];
        for (const [dx, dy] of N8) if (px(x + dx, y + dy)) r.push((y + dy) * W + x + dx);
        return r;
      };
      // Edges: Ketten zwischen Knoten (Grad != 2)
      const isNode = (i) => nb(i).length !== 2;
      const seen = new Set();
      const key = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
      let edges = [];
      const pixels = [];
      for (let i = 0; i < W * H; i++) if (B[i]) pixels.push(i);
      const walk = (start, next) => {
        const chain = [start, next];
        seen.add(key(start, next));
        let prev = start, cur = next;
        while (!isNode(cur)) {
          const n = nb(cur).filter((k) => k !== prev);
          if (!n.length) break;
          const nx = n[0];
          if (seen.has(key(cur, nx))) break;
          seen.add(key(cur, nx));
          chain.push(nx);
          prev = cur;
          cur = nx;
          if (cur === start) break;
        }
        return chain;
      };
      for (const i of pixels) if (isNode(i)) for (const n of nb(i)) if (!seen.has(key(i, n))) edges.push(walk(i, n));
      // reine Schleifen ohne Knoten
      for (const i of pixels) {
        const n = nb(i);
        if (n.length === 2 && !seen.has(key(i, n[0]))) edges.push(walk(i, n[0]));
      }
      // Knoten zusammenfassen: benachbarte Knotenpixel bilden einen Knoten
      const nodeOf = new Map();
      let nid = 0;
      for (const i of pixels) {
        if (!isNode(i) || nodeOf.has(i)) continue;
        const stack = [i];
        nodeOf.set(i, nid);
        while (stack.length) {
          const c = stack.pop();
          for (const n of nb(c)) if (isNode(n) && !nodeOf.has(n)) (nodeOf.set(n, nid), stack.push(n));
        }
        nid++;
      }
      const endNode = (p) => {
        if (!nodeOf.has(p)) nodeOf.set(p, nid++);
        return nodeOf.get(p);
      };
      let E = edges
        .filter((ch) => ch.length >= 2)
        .map((ch) => ({ ch, a: endNode(ch[0]), b: endNode(ch[ch.length - 1]) }))
        // Kanten nur innerhalb eines Knotens (Pixelhaufen) weglassen
        .filter((e) => !(e.a === e.b && e.ch.length < 6));
      const deg = () => {
        const d = new Map();
        for (const e of E) {
          d.set(e.a, (d.get(e.a) ?? 0) + 1);
          d.set(e.b, (d.get(e.b) ?? 0) + 1);
        }
        return d;
      };
      // Serifen und Ausläufer kappen (kurze Äste an Endpunkten)
      const glyphH = (maxY - minY) * S;
      const spur = Math.max(6, glyphH * (PRUNE[gi] ?? 0.075));
      for (let round = 0; round < 3; round++) {
        const d = deg();
        E = E.filter((e) => {
          const leaf = d.get(e.a) === 1 || d.get(e.b) === 1;
          const bothLeaf = d.get(e.a) === 1 && d.get(e.b) === 1;
          return !(leaf && !bothLeaf && e.ch.length < spur);
        });
      }
      // Grad-2-Knoten verschmelzen
      for (let guard = 0; guard < 200; guard++) {
        const d = deg();
        const n2 = [...d.entries()].find(([n, k]) => k === 2 && E.filter((e) => e.a === n || e.b === n).length === 2 && !E.some((e) => e.a === n && e.b === n));
        if (!n2) break;
        const [n] = n2;
        const [e1, e2] = E.filter((e) => e.a === n || e.b === n);
        const c1 = e1.b === n ? e1.ch : e1.ch.slice().reverse();
        const c2 = e2.a === n ? e2.ch : e2.ch.slice().reverse();
        const m = { ch: c1.concat(c2.slice(1)), a: e1.b === n ? e1.a : e1.b, b: e2.a === n ? e2.b : e2.a };
        E = E.filter((e) => e !== e1 && e !== e2).concat([m]);
      }
      const xy = (i) => [i % W, (i / W) | 0];
      if (globalThis.__dbg) globalThis.__dbg.push({ gi, W, H, spur, E: E.map((e) => ({ a: e.a, b: e.b, n: e.ch.length, s: xy(e.ch[0]), t: xy(e.ch[e.ch.length - 1]) })), raw: edges.map((ch) => ch.length) });
      const nodePos = new Map();
      for (const e of E) {
        nodePos.set(e.a, xy(e.ch[0]));
        nodePos.set(e.b, xy(e.ch[e.ch.length - 1]));
      }
      // Reihenfolge: vom Startpunkt aus, an Kreuzungen möglichst geradeaus
      const [hx, hy] = HINTS[gi];
      const hint = [pad + (maxX - minX) * S * hx, pad + (maxY - minY) * S * hy];
      const used = new Set();
      const strokes = [];
      const dir = (ch, fromEnd) => {
        const k = Math.min(ch.length - 1, 8);
        const p = fromEnd ? xy(ch[ch.length - 1]) : xy(ch[0]);
        const q = fromEnd ? xy(ch[ch.length - 1 - k]) : xy(ch[k]);
        return [q[0] - p[0], q[1] - p[1]];
      };
      let cur = null;
      let pos = hint;
      while (used.size < E.length) {
        const free = E.filter((e) => !used.has(e));
        const d = new Map();
        for (const e of free) {
          d.set(e.a, (d.get(e.a) ?? 0) + 1);
          d.set(e.b, (d.get(e.b) ?? 0) + 1);
        }
        // Start: freier Endpunkt nahe der aktuellen Position (am Anfang: der Hinweis)
        let best = null;
        for (const [n, k] of d) {
          const p = nodePos.get(n);
          const dist = Math.hypot(p[0] - pos[0], p[1] - pos[1]) * (k === 1 ? 1 : 1.6);
          if (!best || dist < best.dist) best = { n, dist };
        }
        cur = best.n;
        let chain = [];
        let heading = null;
        for (;;) {
          const opts = E.filter((e) => !used.has(e) && (e.a === cur || e.b === cur));
          if (!opts.length) break;
          let pick = opts[0];
          if (heading && opts.length > 1) {
            let bestCos = -2;
            for (const e of opts) {
              const v = dir(e.ch, e.b === cur && e.a !== cur);
              const cos = (v[0] * heading[0] + v[1] * heading[1]) / (Math.hypot(...v) * Math.hypot(...heading) || 1);
              if (cos > bestCos) (bestCos = cos, (pick = e));
            }
          }
          used.add(pick);
          const fwd = pick.a === cur;
          const ch = fwd ? pick.ch : pick.ch.slice().reverse();
          chain = chain.length ? chain.concat(ch.slice(1)) : ch.slice();
          cur = fwd ? pick.b : pick.a;
          const k = Math.min(ch.length - 1, 8);
          const p = xy(ch[ch.length - 1]);
          const q = xy(ch[ch.length - 1 - k]);
          heading = [p[0] - q[0], p[1] - q[1]];
        }
        if (chain.length < 2) continue;
        const pts = chain.map(xy);
        const half = Math.max(...chain.map((i) => D[i]));
        strokes.push({ pts, half });
        pos = pts[pts.length - 1];
      }
      // Zwei Striche vom selben Punkt (z. B. t-Querstrich in zwei Hälften) zu einem verbinden
      for (let k = strokes.length - 1; k > 0; k--) {
        const a = strokes[k - 1].pts, b = strokes[k].pts;
        if (Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1]) < 14 && a.length < 60 && b.length < 60) {
          const left = a[a.length - 1][0] < b[b.length - 1][0] ? a : b;
          const right = left === a ? b : a;
          strokes.splice(k - 1, 2, { pts: left.slice().reverse().concat(right.slice(1)), half: Math.max(strokes[k - 1].half, strokes[k].half) });
        }
      }
      // Teile ohne Strich (i-Punkt): kurzer Tupfer durch die Mitte
      const covered = new Uint8Array(W * H);
      for (const st of strokes) for (const [x, y] of st.pts) covered[y * W + x] = 1;
      const lab = new Int32Array(W * H).fill(-1);
      for (let i = 0; i < W * H; i++) {
        if (!A[i] || lab[i] >= 0) continue;
        const comp = [];
        const st = [i];
        lab[i] = i;
        while (st.length) {
          const c = st.pop();
          comp.push(c);
          const x = c % W, y = (c / W) | 0;
          for (const [dx, dy] of N8) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const k = ny * W + nx;
            if (A[k] && lab[k] < 0) (lab[k] = i, st.push(k));
          }
        }
        if (comp.some((c) => covered[c]) || comp.length < 20) continue;
        let cx = 0, cy = 0, r = 0;
        for (const c of comp) (cx += c % W, cy += (c / W) | 0, (r = Math.max(r, D[c])));
        cx /= comp.length;
        cy /= comp.length;
        const k = r * 0.45;
        strokes.push({ pts: [[cx + k, cy - k], [cx, cy], [cx - k, cy + k]], half: r });
      }
      // Vereinfachen (Ramer-Douglas-Peucker) und glätten, zurück in Schrifteinheiten
      const rdp = (pts, eps) => {
        if (pts.length < 3) return pts;
        const [a, b] = [pts[0], pts[pts.length - 1]];
        let mi = 0, md = 0;
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const dd = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L;
          if (dd > md) (md = dd, (mi = i));
        }
        if (md <= eps) return [a, b];
        return rdp(pts.slice(0, mi + 1), eps).slice(0, -1).concat(rdp(pts.slice(mi), eps));
      };
      const chaikin = (pts) => {
        if (pts.length < 3) return pts;
        const o = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const [p, q] = [pts[i], pts[i + 1]];
          o.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
        }
        o.push(pts[pts.length - 1]);
        return o;
      };
      const toUnits = (p) => [Math.round(((p[0] - pad) / S + minX) * 10) / 10, Math.round(((p[1] - pad) / S + minY) * 10) / 10];
      out.push(
        strokes.map((s) => ({
          w: Math.round(((s.half * 2 + 3) / S) * 10) / 10,
          p: chaikin(chaikin(rdp(s.pts, 0.8))).map(toUnits).flat(),
        })),
      );
      // Vorschau
      if (gi === 0) {
        preview.width = 4300 * S * 0.5;
        preview.height = 1000 * S * 0.5;
      }
    }
    return { out, dbg: globalThis.__dbg };
  },
  { glyphs, HINTS, PRUNE },
);

const result = res.out;
if (process.env.PEN_DEBUG) for (const d of res.dbg) if (process.env.PEN_DEBUG.split(',').includes(String(d.gi))) console.log(JSON.stringify(d));
const body = `// Automatisch erzeugt von scripts/intro-pen-paths.mjs – nicht von Hand ändern.
// Schreibpfade (Mittellinien) der Wortmarke in Schrifteinheiten: je Buchstabe die Striche
// in Schreibreihenfolge; w = Breite der Aufdeckspur.
/* eslint-disable */
export const PEN_STROKES: { w: number; p: number[] }[][] = ${JSON.stringify(result)};
`;
writeFileSync(new URL('../src/intro/introPen.ts', import.meta.url), body);
console.log(result.map((g, i) => `${i}: ${g.length} Striche, ${g.map((s) => s.p.length / 2).join('/')} Punkte`).join('\n'));

if (process.argv[2]) {
  // Vorschau: Glyphen grau, Striche farbig mit Startpunkt
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -800 4280 1050" width="2140" height="525" style="background:#111">
  <g fill="#444">${glyphs.map((d) => `<path d="${d}"/>`).join('')}</g>
  ${result
    .map((g) =>
      g
        .map((s, k) => {
          const pts = [];
          for (let i = 0; i < s.p.length; i += 2) pts.push(`${s.p[i]},${s.p[i + 1]}`);
          const hue = (k * 90) % 360;
          return `<polyline points="${pts.join(' ')}" fill="none" stroke="hsl(${hue} 90% 60%)" stroke-width="10"/><circle cx="${s.p[0]}" cy="${s.p[1]}" r="18" fill="hsl(${hue} 90% 60%)"/><text x="${s.p[0] + 20}" y="${s.p[1] - 20}" fill="#fff" font-size="60">${k + 1}</text>`;
        })
        .join(''),
    )
    .join('')}
</svg>`;
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.setViewportSize({ width: 2140, height: 525 });
  await page.screenshot({ path: process.argv[2] });
}
await browser.close();
