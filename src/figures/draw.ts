// Zeichnet Grafiken (Koordinatensysteme, Funktionsgraphen, Geometrie) so, wie
// man sie mit Lineal und freier Hand ins Heft zeichnet: leicht unruhige Linien,
// handschriftliche Beschriftungen, Einheiten passend zum Karopapier.

import { smoothNoise } from '../engine/handmodel';
import { MM } from '../engine/paper';
import { hashString, mix, Rng } from '../engine/rng';
import type { RGB, Stroke, StrokeCmd } from '../engine/types';
import type { FigureSpec, GeoSpec, GraphSpec, PointSpec } from './spec';

export interface FigureLabel {
  text: string;
  /** Ankerpunkt in pt */
  x: number;
  y: number;
  /** Größe relativ zur Schrift */
  size: number;
  /** horizontale Ausrichtung am Ankerpunkt; y = Grundlinie */
  align: 'l' | 'c' | 'r';
  /** senkrecht zentriert statt Grundlinie */
  middle?: boolean;
}

export interface FigureMetrics {
  /** pt je Einheit */
  unit: number;
  /** Datenbereich */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Zeichenfläche in pt (ohne Rand) */
  w: number;
  h: number;
  /** Platz über/unter/links der Zeichenfläche für Pfeile und Beschriftungen */
  padTop: number;
  padBottom: number;
  padLeft: number;
  padRight: number;
}

export interface FigureStyle {
  width: number;
  color: RGB;
  nat: number;
  seed: number;
  /** x-Höhe der Schrift in pt (für Abstände von Beschriftungen) */
  xh: number;
}

const niceFloor = (v: number) => Math.floor(v + 1e-9);
const niceCeil = (v: number) => Math.ceil(v - 1e-9);

function graphYRange(spec: GraphSpec): [number, number] {
  if (spec.y) return spec.y;
  const vals: number[] = [];
  const [a, b] = spec.x;
  for (const f of spec.fns)
    for (let i = 0; i <= 200; i++) {
      const v = f.fn(a + ((b - a) * i) / 200);
      if (Number.isFinite(v)) vals.push(v);
    }
  for (const p of spec.points) vals.push(p.y);
  if (!vals.length) return [-3, 3];
  vals.sort((p, q) => p - q);
  const lo = vals[Math.floor(vals.length * 0.03)];
  const hi = vals[Math.ceil(vals.length * 0.97) - 1];
  let y0 = Math.max(-12, Math.min(0, niceFloor(lo) - 1));
  let y1 = Math.min(12, Math.max(0, niceCeil(hi) + 1));
  for (const p of spec.points) {
    y0 = Math.min(y0, niceFloor(p.y) - 1);
    y1 = Math.max(y1, niceCeil(p.y) + 1);
  }
  if (y1 - y0 < 2) y1 = y0 + 2;
  return [y0, y1];
}

function geoBounds(spec: GeoSpec): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const acc = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  };
  for (const p of spec.points.values()) acc(p.x, p.y);
  for (const it of spec.items)
    if (it.t === 'circle') {
      const c = spec.points.get(it.center)!;
      acc(c.x - it.r, c.y - it.r);
      acc(c.x + it.r, c.y + it.r);
    }
  if (!Number.isFinite(x0)) return [0, 0, 4, 3];
  if (x1 - x0 < 1) x1 = x0 + 1;
  if (y1 - y0 < 1) y1 = y0 + 1;
  return [x0, y0, x1, y1];
}

/**
 * Größe der Grafik bestimmen. `grid` = Kästchengröße in pt (Karopapier), damit
 * Achsen und Einheiten auf den Kästchenlinien liegen.
 */
export function measureFigure(spec: FigureSpec, maxW: number, maxH: number, grid: number | null, xh: number): FigureMetrics {
  let x0: number, x1: number, y0: number, y1: number;
  if (spec.kind === 'graph') {
    [x0, x1] = spec.x;
    [y0, y1] = graphYRange(spec);
  } else {
    [x0, y0, x1, y1] = geoBounds(spec);
  }
  const lab = xh * 2.2;
  const padTop = spec.kind === 'graph' ? lab : lab * 0.9;
  const padBottom = spec.kind === 'graph' ? lab * 0.9 : lab * 0.9;
  const padLeft = lab * 1.1;
  const padRight = spec.kind === 'graph' ? lab * 1.2 : lab * 1.1;
  const wantCm = spec.unit ?? 1;
  let unit = wantCm * 10 * MM;
  if (grid) unit = grid * Math.max(1, Math.round(unit / grid));
  const fitW = (maxW - padLeft - padRight) / (x1 - x0);
  const fitH = (maxH - padTop - padBottom) / (y1 - y0);
  const fit = Math.min(fitW, fitH);
  if (unit > fit) {
    unit = grid && fit >= grid ? grid * Math.floor(fit / grid) : fit;
  }
  return { unit, x0, x1, y0, y1, w: (x1 - x0) * unit, h: (y1 - y0) * unit, padTop, padBottom, padLeft, padRight };
}

// ---------- Freihand-Linien ----------

class Pen {
  readonly r: Rng;
  private st: FigureStyle;
  constructor(st: FigureStyle, key: string) {
    this.st = st;
    this.r = new Rng(mix(hashString(key) ^ st.seed));
  }
  private j(k = 1) {
    return this.r.gauss() * 0.16 * MM * Math.max(0.3, this.st.nat) * k;
  }
  /** Gerade Linie mit Lineal: minimal gebogen, Enden leicht versetzt. */
  line(ax: number, ay: number, bx: number, by: number, width = this.st.width, overshoot = 0): Stroke {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    const o0 = overshoot * (0.4 + this.r.next() * 0.6);
    const o1 = overshoot * (0.4 + this.r.next() * 0.6);
    const sx = ax - ux * o0 + this.j(0.4), sy = ay - uy * o0 + this.j(0.4);
    const ex = bx + ux * o1 + this.j(0.4), ey = by + uy * o1 + this.j(0.4);
    const bow = this.r.gauss() * Math.min(0.35 * MM, len * 0.004) * (0.4 + this.st.nat);
    const nx = -uy, ny = ux;
    const c = (t: number) => ({ x: sx + (ex - sx) * t + nx * bow, y: sy + (ey - sy) * t + ny * bow });
    const c1 = c(1 / 3), c2 = c(2 / 3);
    return { cmds: [{ t: 'M', x: sx, y: sy }, { t: 'C', x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: ex, y: ey }], width, color: this.st.color };
  }
  /** Freihandkurve durch Punkte (Catmull-Rom), mit leichter Unruhe. */
  curve(pts: [number, number][], width = this.st.width, noise = 1): Stroke | null {
    if (pts.length < 2) return null;
    const nz = smoothNoise(this.r.next() * 4294967296, [9 * MM, 3.5 * MM]);
    let s = 0;
    const p = pts.map((q, i) => {
      if (i) s += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]);
      const a = i > 0 ? pts[i - 1] : q;
      const b = i < pts.length - 1 ? pts[i + 1] : q;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d = nz(s) * 0.12 * MM * (0.3 + this.st.nat) * noise;
      return [q[0] - ((b[1] - a[1]) / len) * d, q[1] + ((b[0] - a[0]) / len) * d] as [number, number];
    });
    const cmds: StrokeCmd[] = [{ t: 'M', x: p[0][0], y: p[0][1] }];
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
      cmds.push({
        t: 'C',
        x1: p1[0] + (p2[0] - p0[0]) / 6,
        y1: p1[1] + (p2[1] - p0[1]) / 6,
        x2: p2[0] - (p3[0] - p1[0]) / 6,
        y2: p2[1] - (p3[1] - p1[1]) / 6,
        x: p2[0],
        y: p2[1],
      });
    }
    return { cmds, width, color: this.st.color };
  }
  arrowHead(tx: number, ty: number, dx: number, dy: number, size: number): Stroke[] {
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const out: Stroke[] = [];
    for (const s of [1, -1]) {
      const a = (26 + this.r.gauss() * 3) * (Math.PI / 180) * s;
      const bx = tx - size * (ux * Math.cos(a) - uy * Math.sin(a));
      const by = ty - size * (uy * Math.cos(a) + ux * Math.sin(a));
      out.push(this.line(bx, by, tx, ty, this.st.width));
    }
    return out;
  }
  cross(x: number, y: number, size: number): Stroke[] {
    const h = size / 2;
    return [this.line(x - h, y - h, x + h, y + h, this.st.width * 0.9), this.line(x - h, y + h, x + h, y - h, this.st.width * 0.9)];
  }
  dot(x: number, y: number, r: number): Stroke {
    const k = 0.5523 * r;
    return {
      cmds: [
        { t: 'M', x: x + r, y },
        { t: 'C', x1: x + r, y1: y + k, x2: x + k, y2: y + r, x, y: y + r },
        { t: 'C', x1: x - k, y1: y + r, x2: x - r, y2: y + k, x: x - r, y },
        { t: 'C', x1: x - r, y1: y - k, x2: x - k, y2: y - r, x, y: y - r },
        { t: 'C', x1: x + k, y1: y - r, x2: x + r, y2: y - k, x: x + r, y },
      ],
      width: 0,
      color: this.st.color,
      fill: true,
    };
  }
  /** Kreisbogen von Winkel a0 bis a1 (Bogenmaß, mathematisch, y nach oben) um (cx, cy) in Seitenkoordinaten. */
  arc(cx: number, cy: number, r: number, a0: number, a1: number, width = this.st.width, freehand = true): Stroke | null {
    const n = Math.max(6, Math.ceil((Math.abs(a1 - a0) * r) / (1.2 * MM)));
    const pts: [number, number][] = [];
    const wob = freehand ? smoothNoise(this.r.next() * 4294967296, [2.4, 0.9]) : () => 0;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const rr = r * (1 + wob(a) * (freehand ? 0.012 : 0.004) * (0.3 + this.st.nat));
      pts.push([cx + rr * Math.cos(a), cy - rr * Math.sin(a)]);
    }
    return this.curve(pts, width, freehand ? 1 : 0.25);
  }
}

/** Ungefährer Platzbedarf einer Beschriftung (pt). */
function labelBox(l: FigureLabel, xh: number): [number, number, number, number] {
  const w = [...l.text].length * xh * l.size * 1.05 + xh * 0.2;
  const h = xh * l.size * 1.9;
  const x0 = l.align === 'l' ? l.x : l.align === 'r' ? l.x - w : l.x - w / 2;
  const yb = l.middle ? l.y + (xh * l.size) / 2 : l.y;
  return [x0, yb - h * 0.8, x0 + w, yb + h * 0.2];
}

export function drawFigure(spec: FigureSpec, m: FigureMetrics, left: number, top: number, st: FigureStyle, key: string): { strokes: Stroke[]; labels: FigureLabel[] } {
  const X = (x: number) => left + m.padLeft + (x - m.x0) * m.unit;
  const Y = (y: number) => top + m.padTop + (m.y1 - y) * m.unit;
  const pen = new Pen(st, key);
  const strokes: Stroke[] = [];
  const labels: FigureLabel[] = [];
  const add = (s: Stroke | Stroke[] | null) => {
    if (!s) return;
    if (Array.isArray(s)) strokes.push(...s);
    else strokes.push(s);
  };
  const lab = st.xh;

  if (spec.kind === 'graph') {
    const thin = st.width * 0.85;
    // Achsen (nur wenn 0 im Bereich, sonst am Rand)
    const ax = Math.min(Math.max(0, m.y0), m.y1); // y-Wert der x-Achse
    const ay = Math.min(Math.max(0, m.x0), m.x1); // x-Wert der y-Achse
    const arrow = 2.2 * MM;
    add(pen.line(X(m.x0), Y(ax), X(m.x1) + arrow * 1.4, Y(ax), thin));
    add(pen.arrowHead(X(m.x1) + arrow * 1.4, Y(ax), 1, 0, arrow));
    add(pen.line(X(ay), Y(m.y0), X(ay), Y(m.y1) - arrow * 1.4, thin));
    add(pen.arrowHead(X(ay), Y(m.y1) - arrow * 1.4, 0, -1, arrow));
    labels.push({ text: 'x', x: X(m.x1) + arrow * 1.1, y: Y(ax) - lab * 0.9, size: 0.85, align: 'c' });
    labels.push({ text: 'y', x: X(ay) + lab * 0.9, y: Y(m.y1) - arrow * 0.9, size: 0.85, align: 'l', middle: true });
    // Einteilung
    const stepFor = (u: number) => (u >= 6.5 * MM ? 1 : u >= 3.2 * MM ? 2 : u >= 1.4 * MM ? 5 : 10);
    const step = stepFor(m.unit);
    const tick = 1.1 * MM;
    for (let v = Math.ceil(m.x0); v <= Math.floor(m.x1); v++) {
      if (v === ay) continue;
      add(pen.line(X(v), Y(ax) - tick, X(v), Y(ax) + tick, thin * 0.85));
      if (v % step === 0) labels.push({ text: v < 0 ? `−${-v}` : String(v), x: X(v), y: Y(ax) + tick + lab * 1.75, size: 0.62, align: 'c' });
    }
    for (let v = Math.ceil(m.y0); v <= Math.floor(m.y1); v++) {
      if (v === ax) continue;
      add(pen.line(X(ay) - tick, Y(v), X(ay) + tick, Y(v), thin * 0.85));
      if (v % step === 0) labels.push({ text: v < 0 ? `−${-v}` : String(v), x: X(ay) - tick - lab * 0.6, y: Y(v), size: 0.62, align: 'r', middle: true });
    }
    if (spec.grid) {
      for (let v = Math.ceil(m.x0); v <= Math.floor(m.x1); v++)
        if (v !== ay) add({ ...pen.line(X(v), Y(m.y0), X(v), Y(m.y1), thin * 0.35), color: st.color.map((c) => c + (1 - c) * 0.65) as RGB });
      for (let v = Math.ceil(m.y0); v <= Math.floor(m.y1); v++)
        if (v !== ax) add({ ...pen.line(X(m.x0), Y(v), X(m.x1), Y(v), thin * 0.35), color: st.color.map((c) => c + (1 - c) * 0.65) as RGB });
    }
    // Funktionen
    const curvePts: [number, number][] = [];
    const fnSegs: [number, number][][][] = [];
    spec.fns.forEach((f) => {
      const n = Math.max(40, Math.ceil(m.w / (0.8 * MM)));
      const yLo = m.y0 - 0.02 * (m.y1 - m.y0), yHi = m.y1 + 0.02 * (m.y1 - m.y0);
      let seg: [number, number][] = [];
      const segs: [number, number][][] = [];
      let prev: { x: number; y: number } | null = null;
      const edge = (a: { x: number; y: number }, x: number, y: number) => {
        const yb = (a.y > yHi || y > yHi) ? yHi : yLo;
        if ((a.y - yb) * (y - yb) < 0) {
          const t = (yb - a.y) / (y - a.y);
          seg.push([X(a.x + (x - a.x) * t), Y(yb)]);
        }
      };
      for (let i = 0; i <= n; i++) {
        const x = m.x0 + ((m.x1 - m.x0) * i) / n;
        const y = f.fn(x);
        const ok = Number.isFinite(y) && y >= yLo && y <= yHi;
        const jump = !!prev && Number.isFinite(y) && Number.isFinite(prev.y) && Math.abs(y - prev.y) > (m.y1 - m.y0) * 0.6;
        if (ok && !jump) {
          if (!seg.length && prev && Number.isFinite(prev.y)) edge(prev, x, y);
          seg.push([X(x), Y(y)]);
        } else {
          if (seg.length && prev && Number.isFinite(y) && !jump) edge(prev, x, y);
          if (seg.length > 1) segs.push(seg);
          seg = [];
        }
        prev = { x, y };
      }
      if (seg.length > 1) segs.push(seg);
      for (const sg of segs) {
        add(pen.curve(sg, st.width * 1.05));
        curvePts.push(...sg);
      }
      fnSegs.push(segs);
    });
    // Beschriftungen ohne Überschneidungen platzieren
    const boxes: [number, number, number, number][] = labels.map((l) => labelBox(l, lab));
    const axisPts: [number, number][] = [];
    for (let t = 0; t <= 1; t += 0.02) {
      axisPts.push([X(m.x0 + (m.x1 - m.x0) * t), Y(ax)]);
      axisPts.push([X(ay), Y(m.y0 + (m.y1 - m.y0) * t)]);
    }
    const score = (l: FigureLabel) => {
      const b = labelBox(l, lab);
      let sc = 0;
      for (const o of boxes) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) sc += 10;
      for (const q of curvePts) if (q[0] > b[0] - 1 && q[0] < b[2] + 1 && q[1] > b[1] - 1 && q[1] < b[3] + 1) sc += 1;
      for (const q of axisPts) if (q[0] > b[0] && q[0] < b[2] && q[1] > b[1] && q[1] < b[3]) sc += 0.5;
      if (b[0] < left || b[2] > left + m.padLeft + m.w + m.padRight || b[1] < top || b[3] > top + m.padTop + m.h + m.padBottom) sc += 4;
      return sc;
    };
    const place = (cands: FigureLabel[]) => {
      let best = cands[0], bs = Infinity;
      cands.forEach((c, i) => {
        const v = score(c) + i * 0.05;
        if (v < bs) {
          bs = v;
          best = c;
        }
      });
      labels.push(best);
      boxes.push(labelBox(best, lab));
    };
    const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace('.', ','));
    for (const p of spec.points) {
      if (p.x < m.x0 || p.x > m.x1 || p.y < m.y0 || p.y > m.y1) continue;
      const px = X(p.x), py = Y(p.y);
      add(pen.cross(px, py, 1.6 * MM));
      const text = `${p.name}(${fmt(p.x)}|${fmt(p.y)})`;
      const d = lab * 0.8;
      place([
        { text, x: px + d, y: py - d * 0.6, size: 0.72, align: 'l' },
        { text, x: px + d, y: py + d * 2.2, size: 0.72, align: 'l' },
        { text, x: px - d, y: py - d * 0.6, size: 0.72, align: 'r' },
        { text, x: px - d, y: py + d * 2.2, size: 0.72, align: 'r' },
      ]);
    }
    spec.fns.forEach((f, fi) => {
      if (f.name === 'y') return;
      const cands: FigureLabel[] = [];
      for (const sg of fnSegs[fi]) {
        if (sg.length < 4) continue;
        for (const t of [0.92, 0.82, 0.12, 0.7, 0.25, 0.55]) {
          const [px, py] = sg[Math.min(sg.length - 1, Math.round((sg.length - 1) * t))];
          cands.push({ text: f.name, x: px + lab * 0.6, y: py - lab * 0.5, size: 0.85, align: 'l' });
          cands.push({ text: f.name, x: px - lab * 0.6, y: py - lab * 0.5, size: 0.85, align: 'r' });
        }
      }
      if (cands.length) place(cands);
    });
    return { strokes, labels };
  }

  // ---------- Geometrie ----------
  const P = (n: string) => spec.points.get(n)!;
  const cx = [...spec.points.values()].reduce((s, p) => s + p.x, 0) / Math.max(1, spec.points.size);
  const cy = [...spec.points.values()].reduce((s, p) => s + p.y, 0) / Math.max(1, spec.points.size);
  const usedPts = new Set<string>();
  const labelPoint = (p: PointSpec, awayX: number, awayY: number) => {
    let dx = p.x - awayX, dy = p.y - awayY;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      dx = -0.7;
      dy = 0.7;
    } else {
      dx /= len;
      dy /= len;
    }
    const d = lab * 1.5;
    labels.push({ text: p.name, x: X(p.x) + dx * d, y: Y(p.y) - dy * d, size: 0.85, align: 'c', middle: true });
  };
  for (const it of spec.items) {
    if (it.t === 'poly') {
      const pts = it.pts.map(P);
      const segs = it.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        add(pen.line(X(a.x), Y(a.y), X(b.x), Y(b.y), st.width, 0.7 * MM));
        const lb = it.labels?.[i];
        if (lb) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          let nx = -(b.y - a.y), ny = b.x - a.x;
          const l = Math.hypot(nx, ny) || 1;
          nx /= l;
          ny /= l;
          if (nx * (mx - cx) + ny * (my - cy) < 0) {
            nx = -nx;
            ny = -ny;
          }
          labels.push({ text: lb, x: X(mx) + nx * lab * 1.4, y: Y(my) - ny * lab * 1.4, size: 0.8, align: 'c', middle: true });
        }
      }
      const pcx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const pcy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      for (const p of pts)
        if (!usedPts.has(p.name)) {
          usedPts.add(p.name);
          labelPoint(p, it.closed ? pcx : cx, it.closed ? pcy : cy);
        }
    } else if (it.t === 'circle') {
      const c = P(it.center);
      // Zirkel: sauberer Kreis, Anfang und Ende überlappen leicht
      const a0 = pen.r.next() * Math.PI * 2;
      add(pen.arc(X(c.x), Y(c.y), it.r * m.unit, a0, a0 + Math.PI * 2 + 0.12, st.width, false));
      if (!usedPts.has(c.name)) {
        usedPts.add(c.name);
        add(pen.dot(X(c.x), Y(c.y), Math.max(0.5, st.width * 1.3)));
        labelPoint(c, c.x + 1, c.y - 1);
      }
    } else if (it.t === 'angle') {
      const a = P(it.a), v = P(it.v), b = P(it.b);
      let t0 = Math.atan2(a.y - v.y, a.x - v.x);
      let t1 = Math.atan2(b.y - v.y, b.x - v.x);
      let d = t1 - t0;
      while (d <= -Math.PI) d += Math.PI * 2;
      while (d > Math.PI) d -= Math.PI * 2;
      if (d < 0) [t0, t1] = [t1, t0];
      if (t1 < t0) t1 += Math.PI * 2;
      const side = Math.min(Math.hypot(a.x - v.x, a.y - v.y), Math.hypot(b.x - v.x, b.y - v.y)) * m.unit;
      const r = Math.min(7 * MM, side * 0.3);
      add(pen.arc(X(v.x), Y(v.y), r, t0, t1, st.width * 0.85));
      const mid = (t0 + t1) / 2;
      if (it.right) add(pen.dot(X(v.x) + Math.cos(mid) * r * 0.5, Y(v.y) - Math.sin(mid) * r * 0.5, Math.max(0.45, st.width * 1.1)));
      if (it.label) labels.push({ text: it.label, x: X(v.x) + Math.cos(mid) * (r + lab * 1.1), y: Y(v.y) - Math.sin(mid) * (r + lab * 1.1), size: 0.75, align: 'c', middle: true });
    }
  }
  for (const p of spec.points.values())
    if (!usedPts.has(p.name)) {
      add(pen.cross(X(p.x), Y(p.y), 1.5 * MM));
      labelPoint(p, cx, cy);
    }
  return { strokes, labels };
}
