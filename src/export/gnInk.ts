// Radierbare Handschrift: macht aus dem fertigen Layout einzelne Stiftstriche
// (Mittellinie + Breite), so wie ein Stift sie zeichnen würde.
//
// Quellen in dieser Reihenfolge:
//  1. Vorhandene Stiftpfade: Striche des Layouts (Unterstreichungen, Bruchstriche,
//     Grafiken) und die Apple-Pencil-Punkte selbst gezeichneter Handschriften.
//  2. Sonst die Glyphenumrisse der Schrift: Jede Glyphe wird einzeln gerastert,
//     auf ihre Mittellinie ausgedünnt und wieder in Linienzüge übersetzt. Weil jede
//     Glyphe für sich verarbeitet wird, gehören die Striche eines Buchstabens nie zu
//     einem Nachbarbuchstaben – ein radiertes „l“ lässt das andere „l“ stehen.
//
// Die Mittellinie ist eine Näherung: Strichreihenfolge und Druckverlauf einer echten
// Hand gibt es in einer Schrift nicht. Rein rechnerisch, ohne DOM – läuft im Browser
// und in Tests.

import type { DocumentLayout, GlyphOutline, Matrix, PathCmd, PlacedGlyph, RGB, Stroke } from '../engine/types';

/** Ein Stiftstrich in Seitenkoordinaten (pt, y nach unten). */
export interface InkStroke {
  /** x, y im Wechsel */
  pts: number[];
  /** Strichbreite (Durchmesser) in pt */
  width: number;
  color: RGB;
}

export interface InkPage {
  width: number;
  height: number;
  strokes: InkStroke[];
}

/** Stiftpfad einer Glyphe in Schrifteinheiten (y nach oben). */
export interface PenPath {
  /** x, y im Wechsel */
  pts: number[];
  /** Breite in Schrifteinheiten */
  width: number;
}

/** Zielauflösung der Rasterung: Pixel je pt. 8 px/pt ≈ 576 dpi. */
const PX_PER_PT = 8;
/** Größte Rasterkante in Pixeln (schützt bei riesigen Überschriften). */
const MAX_RASTER = 900;

// ---------------------------------------------------------------------------
// Geometrie

type Pt = [number, number];

function flatten(cmds: PathCmd[], tol: number): Pt[][] {
  const polys: Pt[][] = [];
  let cur: Pt[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  const push = () => {
    if (cur.length > 2) polys.push(cur);
    cur = [];
  };
  const steps = (len: number) => Math.min(48, Math.max(2, Math.ceil(Math.sqrt(len / tol))));
  for (const c of cmds) {
    switch (c.t) {
      case 'M':
        push();
        x = sx = c.v[0];
        y = sy = c.v[1];
        cur.push([x, y]);
        break;
      case 'L':
        x = c.v[0];
        y = c.v[1];
        cur.push([x, y]);
        break;
      case 'Q': {
        const [qx, qy, ex, ey] = c.v;
        const n = steps(Math.hypot(qx - x, qy - y) + Math.hypot(ex - qx, ey - qy));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          cur.push([u * u * x + 2 * u * t * qx + t * t * ex, u * u * y + 2 * u * t * qy + t * t * ey]);
        }
        x = ex;
        y = ey;
        break;
      }
      case 'C': {
        const [ax, ay, bx, by, ex, ey] = c.v;
        const n = steps(Math.hypot(ax - x, ay - y) + Math.hypot(bx - ax, by - ay) + Math.hypot(ex - bx, ey - by));
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          cur.push([
            u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex,
            u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey,
          ]);
        }
        x = ex;
        y = ey;
        break;
      }
      case 'Z':
        x = sx;
        y = sy;
        push();
        break;
    }
  }
  push();
  return polys;
}

/** Füllt Polygone (Nicht-Null-Regel) in eine Maske; gemessen wird in Pixelmitten. */
export function rasterize(polys: Pt[][], w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const edges: [number, number, number, number, number][] = [];
  for (const p of polys)
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (a[1] === b[1]) continue;
      edges.push(a[1] < b[1] ? [a[0], a[1], b[0], b[1], 1] : [b[0], b[1], a[0], a[1], -1]);
    }
  const xs: [number, number][] = [];
  for (let row = 0; row < h; row++) {
    const yc = row + 0.5;
    xs.length = 0;
    for (const [x0, y0, x1, y1, dir] of edges) if (yc >= y0 && yc < y1) xs.push([x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0), dir]);
    if (xs.length < 2) continue;
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      wind += xs[i][1];
      if (!wind) continue;
      const from = Math.max(0, Math.ceil(xs[i][0] - 0.5));
      const to = Math.min(w - 1, Math.floor(xs[i + 1][0] - 0.5));
      for (let col = from; col <= to; col++) mask[row * w + col] = 1;
    }
  }
  return mask;
}

/** Abstand jedes Tintenpixels zum nächsten Papierpixel (Chamfer 1/√2). */
function distance(mask: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  const BIG = 1e6, D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? BIG : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  return d;
}

/** Zhang-Suen-Ausdünnung auf eine Pixel breite Mittellinie (in place). */
export function thin(m: Uint8Array, w: number, h: number): void {
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  const del: number[] = [];
  for (let changed = true; changed; ) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (!m[y * w + x]) continue;
          const p2 = get(x, y - 1), p3 = get(x + 1, y - 1), p4 = get(x + 1, y), p5 = get(x + 1, y + 1);
          const p6 = get(x, y + 1), p7 = get(x - 1, y + 1), p8 = get(x - 1, y), p9 = get(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) a++;
          if (a !== 1) continue;
          if (pass === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
          del.push(y * w + x);
        }
      for (const i of del) m[i] = 0;
      if (del.length) changed = true;
    }
  }
}

const N8: Pt[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** Nachbarn eines Skelettpixels; Diagonalen nur, wenn kein gerader Weg dorthin führt. */
function neighbours(sk: Uint8Array, w: number, h: number, i: number): number[] {
  const x = i % w, y = (i - x) / w;
  const on = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < w && yy < h && sk[yy * w + xx] === 1;
  const out: number[] = [];
  for (const [dx, dy] of N8) {
    if (!on(x + dx, y + dy)) continue;
    if (dx && dy && (on(x + dx, y) || on(x, y + dy))) continue;
    out.push((y + dy) * w + x + dx);
  }
  return out;
}

/** Zerlegt das Skelett in Pfade zwischen Enden und Verzweigungen (Schleifen bleiben erhalten). */
function skeletonPaths(sk: Uint8Array, w: number, h: number): number[][] {
  const adj = new Map<number, number[]>();
  for (let i = 0; i < sk.length; i++) if (sk[i]) adj.set(i, neighbours(sk, w, h, i));
  const seen = new Set<string>();
  const ek = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const paths: number[][] = [];
  const walk = (start: number, next: number): number[] => {
    const path = [start, next];
    seen.add(ek(start, next));
    let prev = start, cur = next;
    while (adj.get(cur)!.length === 2) {
      const nx = adj.get(cur)!.find((p) => p !== prev)!;
      const e = ek(cur, nx);
      if (seen.has(e)) break;
      seen.add(e);
      path.push(nx);
      prev = cur;
      cur = nx;
    }
    return path;
  };
  for (const [p, nb] of adj) {
    if (!nb.length) paths.push([p]);
    else if (nb.length !== 2) for (const q of nb) if (!seen.has(ek(p, q))) paths.push(walk(p, q));
  }
  for (const [p, nb] of adj) for (const q of nb) if (!seen.has(ek(p, q))) paths.push(walk(p, q));
  return paths;
}

/** Entfernt kurze Ausläufer, die nur von Ecken der Umrisse stammen. */
function prune(sk: Uint8Array, w: number, h: number, dist: Float32Array): void {
  for (let round = 0; round < 3; round++) {
    let removed = false;
    for (const path of skeletonPaths(sk, w, h)) {
      if (path.length < 2) continue;
      const deg = (i: number) => neighbours(sk, w, h, i).length;
      const a = path[0], b = path[path.length - 1];
      const da = deg(a), db = deg(b);
      let tip = -1, junction = -1;
      if (da === 1 && db >= 3) [tip, junction] = [0, path.length - 1];
      else if (db === 1 && da >= 3) [tip, junction] = [path.length - 1, 0];
      if (tip < 0) continue;
      const r = dist[path[junction]];
      if (path.length - 1 > Math.max(3, r * 1.25)) continue;
      for (let k = 0; k < path.length; k++) if (k !== junction) sk[path[k]] = 0;
      removed = true;
    }
    if (!removed) break;
  }
}

/** Verbindet an Verzweigungen die Äste, die am geradesten weiterlaufen – wie ein durchgezogener Stiftzug. */
function joinAtJunctions(paths: Pt[][]): Pt[][] {
  const out = paths.map((p) => p.slice());
  const alive = out.map(() => true);
  const key = (p: Pt) => `${p[0]},${p[1]}`;
  const dirAt = (p: Pt[], atStart: boolean): Pt => {
    const n = Math.min(p.length - 1, 6);
    const a = atStart ? p[0] : p[p.length - 1];
    const b = atStart ? p[n] : p[p.length - 1 - n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (let guard = 0; guard < 200; guard++) {
    const ends = new Map<string, { i: number; s: boolean }[]>();
    out.forEach((p, i) => {
      if (!alive[i] || p.length < 2) return;
      const k0 = key(p[0]), k1 = key(p[p.length - 1]);
      if (k0 === k1) return; // geschlossene Schleife
      for (const [k, s] of [[k0, true], [k1, false]] as const) {
        if (!ends.has(k)) ends.set(k, []);
        ends.get(k)!.push({ i, s });
      }
    });
    let best: { a: { i: number; s: boolean }; b: { i: number; s: boolean }; dot: number } | null = null;
    for (const list of ends.values()) {
      if (list.length < 2) continue;
      for (let x = 0; x < list.length; x++)
        for (let y = x + 1; y < list.length; y++) {
          const a = list[x], b = list[y];
          if (a.i === b.i) continue;
          const da = dirAt(out[a.i], a.s), db = dirAt(out[b.i], b.s);
          const dot = da[0] * db[0] + da[1] * db[1];
          if (dot < -0.55 && (!best || dot < best.dot)) best = { a, b, dot };
        }
    }
    if (!best) break;
    const pa = best.a.s ? out[best.a.i].slice().reverse() : out[best.a.i];
    const pb = best.b.s ? out[best.b.i] : out[best.b.i].slice().reverse();
    out[best.a.i] = pa.concat(pb.slice(1));
    alive[best.b.i] = false;
  }
  return out.filter((_, i) => alive[i]);
}

function smooth(p: Pt[]): Pt[] {
  if (p.length < 5) return p;
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = Math.max(0, i - 2), b = Math.min(p.length - 1, i + 2);
    let sx = 0, sy = 0;
    for (let k = a; k <= b; k++) {
      sx += p[k][0];
      sy += p[k][1];
    }
    out.push([sx / (b - a + 1), sy / (b - a + 1)]);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Ramer-Douglas-Peucker. */
export function simplify(p: Pt[], tol: number): Pt[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = p[a], [bx, by] = p[b];
    const l = Math.hypot(bx - ax, by - ay);
    let far = -1, fd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = l ? Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / l : Math.hypot(p[i][0] - ax, p[i][1] - ay);
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}

const median = (v: number[]) => {
  const s = v.slice().sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
};

/**
 * Mittellinien einer gefüllten Form. `toPx` bildet Formkoordinaten auf Pixel ab,
 * `fromPx` zurück. Ergebnis in Formkoordinaten; Breite in Pixeln.
 */
export function centerlines(polys: Pt[][], w: number, h: number): { pts: Pt[]; widthPx: number }[] {
  // Rand von 2 px, damit auch Randpixel einen echten Abstand zum Papier haben
  const W = w + 4, H = h + 4;
  const moved = polys.map((p) => p.map(([x, y]) => [x + 2, y + 2] as Pt));
  const mask = rasterize(moved, W, H);
  const dist = distance(mask, W, H);
  const sk = mask.slice();
  thin(sk, W, H);
  prune(sk, W, H, dist);
  const paths = skeletonPaths(sk, W, H);
  const asPts = paths.map((path) => path.map((i) => [(i % W) - 2 + 0.5, Math.floor(i / W) - 2 + 0.5] as Pt));
  const widths = new Map<string, number>();
  for (const path of paths) for (const i of path) widths.set(`${(i % W) - 2 + 0.5},${Math.floor(i / W) - 2 + 0.5}`, dist[i]);
  const joined = joinAtJunctions(asPts);
  const out: { pts: Pt[]; widthPx: number }[] = [];
  for (const p of joined) {
    const radii = p.map((q) => widths.get(`${q[0]},${q[1]}`) ?? 1);
    const r = median(radii);
    // kleine Pixelinseln (Kanten-Rauschen) verwerfen, echte Punkte (i-Punkt) behalten
    if (p.length === 1 && r < 1.5) continue;
    out.push({ pts: simplify(smooth(p), 0.3), widthPx: Math.max(1, 2 * r - 0.6) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Glyphen und Layout

const apply = (m: Matrix, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

/** Mittellinien einer Glyphe in Schrifteinheiten (zwischengespeichert je Form und Größenstufe). */
const glyphCache = new Map<string, PenPath[]>();

function tracedGlyph(key: string, outline: GlyphOutline, unitsPerPx: number, nib: Pt | null): PenPath[] {
  const ck = `${key}|${unitsPerPx.toFixed(3)}|${nib ? nib.map((v) => v.toFixed(1)).join(',') : ''}`;
  const hit = glyphCache.get(ck);
  if (hit) return hit;
  const base = flatten(outline.cmds, unitsPerPx * 0.25);
  const copies: Pt[][] = [];
  const steps = nib ? [-0.5, -0.25, 0, 0.25, 0.5] : [0];
  for (const t of steps) for (const p of base) copies.push(nib ? p.map(([x, y]) => [x + nib[0] * t, y + nib[1] * t] as Pt) : p);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of copies)
    for (const [x, y] of p) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  let out: PenPath[] = [];
  if (Number.isFinite(x0)) {
    const w = Math.ceil((x1 - x0) / unitsPerPx) + 1;
    const h = Math.ceil((y1 - y0) / unitsPerPx) + 1;
    // y nach oben (Schrifteinheiten) → Pixelzeilen nach unten
    const px = copies.map((p) => p.map(([x, y]) => [(x - x0) / unitsPerPx, (y1 - y) / unitsPerPx] as Pt));
    out = centerlines(px, w, h).map((c) => ({
      pts: c.pts.flatMap(([x, y]) => [x0 + x * unitsPerPx, y1 - y * unitsPerPx]),
      width: c.widthPx * unitsPerPx,
    }));
  }
  if (glyphCache.size > 4000) glyphCache.clear();
  glyphCache.set(ck, out);
  return out;
}

/** Stiftstriche einer platzierten Glyphe in Seitenkoordinaten. */
export function glyphInk(layout: DocumentLayout, g: PlacedGlyph): InkStroke[] {
  const m = g.m;
  const sc = scaleOf(m);
  const extra = g.sw > 0 ? g.sw : 0;
  const pen = layout.glyphs.pen?.(g);
  if (pen && pen.length) {
    return pen
      .filter((p) => p.pts.length >= 2)
      .map((p) => {
        const pts: number[] = [];
        for (let i = 0; i + 1 < p.pts.length; i += 2) pts.push(...apply(m, p.pts[i], p.pts[i + 1]));
        return { pts, width: p.width * sc + extra, color: g.color };
      });
  }
  // Pixelgröße so wählen, dass in Seitenkoordinaten etwa PX_PER_PT erreicht wird
  const outline = layout.glyphs.outline(g);
  const [bx0, by0, bx1, by1] = outline.bbox;
  let unitsPerPx = 1 / (PX_PER_PT * sc);
  const span = Math.max(bx1 - bx0, by1 - by0);
  if (span / unitsPerPx > MAX_RASTER) unitsPerPx = span / MAX_RASTER;
  // Größenstufen (±10 %), damit gleiche Buchstaben den Zwischenspeicher teilen
  unitsPerPx = Math.exp(Math.round(Math.log(unitsPerPx) * 10) / 10);
  let nib: Pt | null = null;
  if (g.nib) {
    // Federversatz von Seiten- in Schrifteinheiten umrechnen (inverse lineare Abbildung)
    const det = m[0] * m[3] - m[1] * m[2];
    if (det) nib = [(m[3] * g.nib[0] - m[2] * g.nib[1]) / det, (-m[1] * g.nib[0] + m[0] * g.nib[1]) / det];
  }
  return tracedGlyph(layout.glyphs.key(g), outline, unitsPerPx, nib).map((p) => {
    const pts: number[] = [];
    for (let i = 0; i + 1 < p.pts.length; i += 2) pts.push(...apply(m, p.pts[i], p.pts[i + 1]));
    return { pts, width: p.width * sc + extra, color: g.color };
  });
}

/** Striche des Layouts (Linien, Kurven) als Stiftstriche; gefüllte Formen über ihre Mittellinie. */
export function strokeInk(s: Stroke): InkStroke[] {
  const out: InkStroke[] = [];
  if (s.fill) {
    const cmds: PathCmd[] = s.cmds.map((c) =>
      c.t === 'C' ? { t: 'C', v: [c.x1, c.y1, c.x2, c.y2, c.x, c.y] } : { t: c.t, v: [c.x, c.y] },
    );
    const polys = flatten(cmds, 0.05);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of polys)
      for (const [x, y] of p) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    if (!Number.isFinite(x0)) return out;
    const k = PX_PER_PT;
    const px = polys.map((p) => p.map(([x, y]) => [(x - x0) * k, (y - y0) * k] as Pt));
    for (const c of centerlines(px, Math.ceil((x1 - x0) * k) + 1, Math.ceil((y1 - y0) * k) + 1))
      out.push({ pts: c.pts.flatMap(([x, y]) => [x0 + x / k, y0 + y / k]), width: c.widthPx / k, color: s.color });
    return out;
  }
  let cur: number[] = [];
  let x = 0, y = 0;
  const flush = () => {
    if (cur.length >= 4) out.push({ pts: cur, width: s.width, color: s.color });
    cur = [];
  };
  for (const c of s.cmds) {
    if (c.t === 'M') {
      flush();
      x = c.x;
      y = c.y;
      cur.push(x, y);
    } else if (c.t === 'L') {
      x = c.x;
      y = c.y;
      cur.push(x, y);
    } else {
      const n = Math.min(32, Math.max(4, Math.ceil(Math.hypot(c.x - x, c.y - y) / 1.5)));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push(
          u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        );
      }
      x = c.x;
      y = c.y;
    }
  }
  flush();
  return out;
}

/** Alle Seiten (oder eine Auswahl) als Stiftstriche. */
export function layoutInk(layout: DocumentLayout, pages?: number[]): InkPage[] {
  const idx = pages ?? layout.pages.map((_, i) => i);
  return idx
    .filter((i) => layout.pages[i])
    .map((i) => {
      const strokes: InkStroke[] = [];
      for (const line of layout.pages[i].lines) {
        for (const w of line.words) for (const g of w.glyphs) strokes.push(...glyphInk(layout, g));
        for (const s of line.strokes) strokes.push(...strokeInk(s));
      }
      return { width: layout.paper.width, height: layout.paper.height, strokes };
    });
}
