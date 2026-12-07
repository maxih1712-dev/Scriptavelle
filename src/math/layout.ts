// Handschriftlicher Formelsatz: setzt den TeX-Baum in Boxen aus Glyphen der
// gewählten Handschrift und gezeichneten Strichen (Bruchstriche, Wurzelzeichen,
// große Klammern, Integrale, Pfeile …). Koordinaten in pt, y nach unten,
// Ursprung auf der Grundlinie am linken Rand.

import type { GlyphFont } from '../engine/hb';
import { Rng } from '../engine/rng';
import type { StrokeCmd } from '../engine/types';
import { parseTex, type AtomClass, type MNode } from './tex';

export interface MGlyph {
  k: 'g';
  font: GlyphFont;
  id: number;
  x: number;
  y: number;
  /** pt pro Schrifteinheit */
  s: number;
  bold?: boolean;
}
export interface MStroke {
  k: 's';
  cmds: StrokeCmd[];
  w: number;
}
export type MItem = MGlyph | MStroke;

/** Linke Kante der gezeichneten Glyphen einer Box. */
function inkLeft(items: MItem[]): number {
  let l = Infinity;
  for (const it of items) {
    if (it.k !== 'g') continue;
    const b = it.font.outline(it.id).bbox;
    if (b[0] <= b[2]) l = Math.min(l, it.x + b[0] * it.s);
  }
  return Number.isFinite(l) ? l : 0;
}

/** Einzelnes Schriftzeichen ohne Striche (Buchstabe, Ziffer, Satzzeichen, Operator). */
function isSimple(b: MBox, h: number): boolean {
  return b.items.length > 0 && b.items.length <= 2 && b.items.every((it) => it.k === 'g') && b.a < h * 2.2 && b.d < h * 1.2;
}

/** Rechte Kante der gezeichneten Glyphen einer Box (aus den echten Konturen). */
function inkRight(items: MItem[]): number {
  let r = -Infinity;
  for (const it of items) {
    if (it.k !== 'g') continue;
    const b = it.font.outline(it.id).bbox;
    if (b[0] <= b[2]) r = Math.max(r, it.x + b[2] * it.s);
  }
  return Number.isFinite(r) ? r : 0;
}

export interface MBox {
  w: number;
  /** Höhe über der Grundlinie (≥ 0). */
  a: number;
  /** Tiefe unter der Grundlinie (≥ 0). */
  d: number;
  items: MItem[];
  cls: AtomClass;
  /** Rechteck des \boxed-Inhalts (für Doppelunterstreichung). */
  result?: { x0: number; x1: number; y: number };
}

export interface MathEnv {
  main: GlyphFont;
  /** pt pro Schrifteinheit der Hauptschrift */
  mainScale: number;
  fallback: GlyphFont | null;
  fallbackScale: number;
  /** x-Höhe der Hauptschrift in pt */
  xh: number;
  /** Strichstärke für gezeichnete Linien in pt */
  rule: number;
  /** Abstand der Papierlinien in pt (Zeilen in Gleichungssystemen) */
  pitch: number;
  /** Natürliche Unruhe der Striche 0–1 */
  wobble: number;
  seed: number;
  /** \boxed{} als doppelte Unterstreichung statt Rahmen */
  boxedAsUnderline: boolean;
}

interface Style {
  size: number;
  display: boolean;
  /** oberste Ebene einer abgesetzten Formel */
  top: boolean;
  bold: boolean;
}

const empty = (w = 0, cls: AtomClass = 'ord'): MBox => ({ w, a: 0, d: 0, items: [], cls });

function shiftItems(items: MItem[], dx: number, dy: number): MItem[] {
  return items.map((it) => {
    if (it.k === 'g') return { ...it, x: it.x + dx, y: it.y + dy };
    return {
      ...it,
      cmds: it.cmds.map((c) =>
        c.t === 'C'
          ? { ...c, x1: c.x1 + dx, y1: c.y1 + dy, x2: c.x2 + dx, y2: c.y2 + dy, x: c.x + dx, y: c.y + dy }
          : { ...c, x: c.x + dx, y: c.y + dy },
      ),
    };
  });
}

/** Ein Satz von Grundformen, die nicht aus Schriften kommen, sondern gezeichnet werden. */
export const ALWAYS_DRAWN = new Set(['α', '−', '√', '∫', '∬', '∭', '∮', '⇒', '⇐', '⇔', '≡', '∈', '∉', '∋', '⊂', '⊆', '⊃', '⊇', '∪', '∩', '∀', '∃', '∠', '⊥', '∥', '∘', '′', '″', '∓', '⟨', '⟩', '∣', '↔', '↦', '⋯', '⋮', '⋱', '⌊', '⌋', '⌈', '⌉', '∧', '∨', '¬', '⇌', '≅', '≪', '≫', '∝', 'ℝ', 'ℕ', 'ℤ', 'ℚ', 'ℂ', 'ℙ', '△', '∅', '≔', '↑', '↓', '≃', '∼', '⋆', '∗', '≢', '≰', '≱', '≮', '≯', '⊄', '≁']);

const SPACE_TABLE: Record<string, number> = {
  'ord-op': 3, 'ord-bin': 4, 'ord-rel': 5, 'ord-inner': 3,
  'op-ord': 3, 'op-op': 3, 'op-rel': 5, 'op-inner': 3,
  'bin-ord': 4, 'bin-op': 4, 'bin-open': 4, 'bin-inner': 4,
  'rel-ord': 5, 'rel-op': 5, 'rel-open': 5, 'rel-inner': 5,
  'close-op': 3, 'close-bin': 4, 'close-rel': 5, 'close-inner': 3,
  'punct-ord': 3, 'punct-op': 3, 'punct-rel': 3, 'punct-open': 3, 'punct-close': 3, 'punct-punct': 3, 'punct-inner': 3,
  'inner-ord': 3, 'inner-op': 3, 'inner-bin': 4, 'inner-rel': 5, 'inner-open': 3, 'inner-punct': 3, 'inner-inner': 3,
};

export class MathLayouter {
  private env: MathEnv;
  private rng: Rng;
  private em: number;

  constructor(env: MathEnv) {
    this.env = env;
    this.rng = new Rng(env.seed);
    this.em = env.xh * 2.1;
  }

  // ---------- Grundbausteine ----------

  private xh(st: Style) {
    return this.env.xh * st.size;
  }
  private axis(st: Style) {
    return this.env.xh * 0.52 * st.size;
  }
  private rule(st: Style) {
    return this.env.rule * Math.max(0.75, Math.sqrt(st.size)) * (st.bold ? 1.35 : 1);
  }

  /** Leicht unruhiger Linienzug (natürlich gezeichnet). */
  private path(pts: [number, number][], st: Style, smooth = false): StrokeCmd[] {
    const j = this.env.wobble * this.xh(st) * 0.035;
    const p = pts.map(([x, y], i) => [x + (i ? this.rng.gauss() * j : 0), y + this.rng.gauss() * j] as [number, number]);
    const cmds: StrokeCmd[] = [{ t: 'M', x: p[0][0], y: p[0][1] }];
    if (smooth && p.length > 2) {
      for (let i = 0; i < p.length - 1; i++) {
        const p0 = p[i - 1] ?? p[i];
        const p1 = p[i];
        const p2 = p[i + 1];
        const p3 = p[i + 2] ?? p2;
        cmds.push({
          t: 'C',
          x1: p1[0] + (p2[0] - p0[0]) / 6, y1: p1[1] + (p2[1] - p0[1]) / 6,
          x2: p2[0] - (p3[0] - p1[0]) / 6, y2: p2[1] - (p3[1] - p1[1]) / 6,
          x: p2[0], y: p2[1],
        });
      }
      return cmds;
    }
    for (let i = 1; i < p.length; i++) {
      const [x0, y0] = p[i - 1];
      const [x1, y1] = p[i];
      // Gerade Linien mit einem Hauch Krümmung
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const bow = this.rng.gauss() * this.env.wobble * Math.min(len * 0.025, this.xh(st) * 0.06);
      const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      cmds.push({
        t: 'C',
        x1: x0 + (x1 - x0) / 3 + nx * bow, y1: y0 + (y1 - y0) / 3 + ny * bow,
        x2: x0 + (2 * (x1 - x0)) / 3 + nx * bow, y2: y0 + (2 * (y1 - y0)) / 3 + ny * bow,
        x: x1, y: y1,
      });
    }
    return cmds;
  }

  private stroke(pts: [number, number][], st: Style, smooth = false, w?: number): MStroke {
    return { k: 's', cmds: this.path(pts, st, smooth), w: w ?? this.rule(st) };
  }

  private dot(x: number, y: number, st: Style, r = 1.6): MStroke {
    const w = this.rule(st) * r;
    return { k: 's', cmds: [{ t: 'M', x, y }, { t: 'L', x: x + 0.01, y }], w };
  }

  private fontFor(ch: string): { font: GlyphFont; scale: number } | null {
    const { main, fallback } = this.env;
    if (main.has(ch)) return { font: main, scale: this.env.mainScale };
    if (fallback && fallback.has(ch)) return { font: fallback, scale: this.env.fallbackScale };
    return null;
  }

  /** Zeichenkette mit der Handschrift setzen (Funktionsnamen, \text, Ziffernfolgen). */
  private textBox(s: string, st: Style, cls: AtomClass = 'ord'): MBox {
    const items: MItem[] = [];
    let x = 0, a = 0, d = 0;
    const { main } = this.env;
    // Zusammenhängende Läufe einer Schrift gemeinsam formen (Kerning, Verbindungen)
    const chars = Array.from(s);
    let i = 0;
    while (i < chars.length) {
      const ch = chars[i];
      if (ch === ' ') {
        x += main.metrics.space * this.env.mainScale * st.size * 1.1;
        i++;
        continue;
      }
      const f = this.fontFor(ch);
      if (!f) {
        const b = this.procedural(ch, st) ?? this.unknown(st);
        items.push(...shiftItems(b.items, x, 0));
        a = Math.max(a, b.a);
        d = Math.max(d, b.d);
        x += b.w;
        i++;
        continue;
      }
      let j = i + 1;
      while (j < chars.length && chars[j] !== ' ' && this.fontFor(chars[j])?.font === f.font) j++;
      const run = f.font.shape(chars.slice(i, j).join(''));
      const sc = f.scale * st.size;
      for (const g of run.glyphs) {
        const o = f.font.outline(g.id);
        if (o.cmds.length) {
          items.push({ k: 'g', font: f.font, id: g.id, x: x + g.x * sc, y: -g.y * sc, s: sc, bold: st.bold });
          a = Math.max(a, o.bbox[3] * sc - g.y * sc);
          d = Math.max(d, -o.bbox[1] * sc + g.y * sc);
        }
      }
      x += run.advance * sc;
      i = j;
    }
    return { w: x, a: Math.max(0, a), d: Math.max(0, d), items, cls };
  }

  private unknown(st: Style): MBox {
    const h = this.xh(st);
    return { w: h * 0.9, a: h * 1.2, d: 0, items: [this.stroke([[h * 0.15, 0], [h * 0.15, -h * 1.1], [h * 0.75, -h * 1.1], [h * 0.75, 0], [h * 0.15, 0]], st)], cls: 'ord' };
  }

  private charBox(ch: string, st: Style, cls: AtomClass): MBox {
    if (ALWAYS_DRAWN.has(ch) || !this.fontFor(ch)) {
      const p = this.procedural(ch, st);
      if (p) return { ...p, cls };
      if (!this.fontFor(ch)) return { ...this.unknown(st), cls };
    }
    const b = this.textBox(ch, st, cls);
    // Etwas Luft um Operatoren und Relationen
    if (cls === 'bin' || cls === 'rel') {
      const pad = this.xh(st) * 0.06;
      return { ...b, w: b.w + 2 * pad, items: shiftItems(b.items, pad, 0) };
    }
    return b;
  }

  /** Gezeichnete Symbole. */
  private procedural(ch: string, st: Style): MBox | null {
    const h = this.xh(st);
    const ax = this.axis(st);
    const S = (pts: [number, number][], smooth = false) => this.stroke(pts, st, smooth);
    const box = (w: number, a: number, d: number, items: MItem[], cls: AtomClass = 'ord'): MBox => ({ w, a, d, items, cls });
    const opW = this.opWidth(st);
    if (ch === 'α') {
      // Handschriftliches Alpha: Schleife links, Schwanz kreuzt nach rechts unten
      const w = h * 1.12;
      return box(w + h * 0.12, h * 1.02, h * 0.02, [
        S([[w * 0.98, -h * 0.98], [w * 0.8, -h * 0.55], [w * 0.55, -h * 0.12], [w * 0.28, -h * 0.02], [w * 0.06, -h * 0.3], [w * 0.1, -h * 0.75], [w * 0.38, -h * 0.97], [w * 0.62, -h * 0.72], [w * 0.8, -h * 0.25], [w * 0.95, -h * 0.02], [w * 1.08, -h * 0.12]], true),
      ]);
    }
    const arrow = (dir: 1 | -1 | 0, dbl: boolean, len = h * 1.9): MItem[] => {
      const pad = h * 0.15;
      const x0 = pad, x1 = pad + len;
      const items: MItem[] = [];
      const off = dbl ? h * 0.17 : 0;
      for (const o of dbl ? [-off, off] : [0]) items.push(S([[x0 + (dir === -1 || dir === 0 ? h * 0.15 : 0), -ax + o], [x1 - (dir === 1 || dir === 0 ? h * 0.15 : 0), -ax + o]]));
      const hl = h * (dbl ? 0.42 : 0.36);
      if (dir === 1 || dir === 0) items.push(S([[x1 - hl, -ax - hl * 0.85], [x1, -ax], [x1 - hl, -ax + hl * 0.85]]));
      if (dir === -1 || dir === 0) items.push(S([[x0 + hl, -ax - hl * 0.85], [x0, -ax], [x0 + hl, -ax + hl * 0.85]]));
      return items;
    };
    switch (ch) {
      case '−':
      case '-':
        return box(opW, ax + h * 0.1, 0, [S([[opW * 0.14, -ax], [opW * 0.86, -ax]])], 'bin');
      case '∓':
      case '±': {
        const sgn = ch === '±' ? 1 : -1;
        const c = opW / 2, r = opW * 0.32;
        const items = [S([[c - r, -ax - sgn * h * 0.08], [c + r, -ax - sgn * h * 0.08]]), S([[c, -ax - sgn * h * 0.08 - r], [c, -ax - sgn * h * 0.08 + r]])];
        items.push(S([[c - r, -ax + sgn * (r + h * 0.12)], [c + r, -ax + sgn * (r + h * 0.12)]]));
        return box(opW, ax + r + h * 0.25, 0, items, 'bin');
      }
      case '→':
        return box(h * 2.2, ax + h * 0.4, 0, arrow(1, false), 'rel');
      case '←':
        return box(h * 2.2, ax + h * 0.4, 0, arrow(-1, false), 'rel');
      case '↔':
        return box(h * 2.4, ax + h * 0.4, 0, arrow(0, false, h * 2.1), 'rel');
      case '⇒':
        return box(h * 2.3, ax + h * 0.5, 0, arrow(1, true, h * 2.0), 'rel');
      case '⇐':
        return box(h * 2.3, ax + h * 0.5, 0, arrow(-1, true, h * 2.0), 'rel');
      case '⇔':
        return box(h * 2.6, ax + h * 0.5, 0, arrow(0, true, h * 2.3), 'rel');
      case '⇌':
        return box(h * 2.3, ax + h * 0.5, 0, [...arrow(1, false, h * 2).map((it) => shiftItems([it], 0, -h * 0.15)[0]), ...arrow(-1, false, h * 2).map((it) => shiftItems([it], 0, h * 0.15)[0])], 'rel');
      case '↦': {
        const items = arrow(1, false);
        items.push(S([[h * 0.15, -ax - h * 0.3], [h * 0.15, -ax + h * 0.3]]));
        return box(h * 2.2, ax + h * 0.4, 0, items, 'rel');
      }
      case '↑':
      case '↓': {
        const up = ch === '↑';
        const t = -h * 1.3, b = h * 0.1, x = h * 0.45;
        return box(h * 0.9, h * 1.35, h * 0.1, [S([[x, t], [x, b]]), up ? S([[x - h * 0.3, t + h * 0.35], [x, t], [x + h * 0.3, t + h * 0.35]]) : S([[x - h * 0.3, b - h * 0.35], [x, b], [x + h * 0.3, b - h * 0.35]])], 'rel');
      }
      case '≡':
      case '≢': {
        const w = opW;
        const items = [-0.32, 0, 0.32].map((o) => S([[w * 0.14, -ax + o * h], [w * 0.86, -ax + o * h]]));
        if (ch === '≢') items.push(S([[w * 0.65, -ax - h * 0.6], [w * 0.35, -ax + h * 0.6]]));
        return box(w, ax + h * 0.45, 0, items, 'rel');
      }
      case '≅':
      case '≃':
      case '∼': {
        const w = opW;
        const wave = (y: number) => S([[w * 0.14, y + h * 0.06], [w * 0.38, y - h * 0.12], [w * 0.62, y + h * 0.08], [w * 0.86, y - h * 0.1]], true);
        if (ch === '∼') return box(w, ax + h * 0.2, 0, [wave(-ax)], 'rel');
        const items = [wave(-ax - h * 0.25), S([[w * 0.14, -ax + h * 0.1], [w * 0.86, -ax + h * 0.1]])];
        if (ch === '≅') items.push(S([[w * 0.14, -ax + h * 0.38], [w * 0.86, -ax + h * 0.38]]));
        return box(w, ax + h * 0.45, 0, items, 'rel');
      }
      case '≔': {
        const w = opW * 1.3;
        return box(w, ax + h * 0.3, 0, [this.dot(w * 0.15, -ax - h * 0.17, st), this.dot(w * 0.15, -ax + h * 0.17, st), S([[w * 0.32, -ax - h * 0.17], [w * 0.9, -ax - h * 0.17]]), S([[w * 0.32, -ax + h * 0.17], [w * 0.9, -ax + h * 0.17]])], 'rel');
      }
      case '≪':
      case '≫':
      case '≮':
      case '≯':
      case '≰':
      case '≱': {
        const w = ch === '≪' || ch === '≫' ? opW * 1.4 : opW;
        const lt = ch === '≪' || ch === '≮' || ch === '≰';
        const v = (x0: number) => (lt ? S([[x0 + w * 0.36, -ax - h * 0.45], [x0, -ax], [x0 + w * 0.36, -ax + h * 0.45]]) : S([[x0, -ax - h * 0.45], [x0 + w * 0.36, -ax], [x0, -ax + h * 0.45]]));
        const items: MItem[] = ch === '≪' || ch === '≫' ? [v(w * 0.12), v(w * 0.4)] : [v(w * 0.32)];
        if (ch === '≰' || ch === '≱') items.push(S([[w * 0.3, -ax + h * 0.65], [w * 0.7, -ax + h * 0.65]]));
        if (ch === '≮' || ch === '≯' || ch === '≰' || ch === '≱') items.push(S([[w * 0.62, -ax - h * 0.7], [w * 0.38, -ax + h * 0.8]]));
        return box(w, ax + h * 0.6, h * 0.2, items, 'rel');
      }
      case '∝': {
        const w = opW;
        return box(w, ax + h * 0.35, 0, [S([[w * 0.86, -ax - h * 0.3], [w * 0.55, -ax - h * 0.1], [w * 0.4, -ax + h * 0.1], [w * 0.15, -ax + h * 0.05], [w * 0.15, -ax - h * 0.2], [w * 0.4, -ax - h * 0.1], [w * 0.55, -ax + h * 0.1], [w * 0.86, -ax + h * 0.3]], true)], 'rel');
      }
      case '∈':
      case '∉':
      case '∋': {
        const w = h * 1.05, r = h * 0.48, cx = w * 0.62;
        const mir = ch === '∋';
        const X = (x: number) => (mir ? w - x : x);
        const items: MItem[] = [S([[X(cx + r * 0.6), -ax - r], [X(cx - r * 0.2), -ax - r], [X(cx - r), -ax], [X(cx - r * 0.2), -ax + r], [X(cx + r * 0.6), -ax + r]], true), S([[X(cx - r), -ax], [X(cx + r * 0.5), -ax]])];
        if (ch === '∉') items.push(S([[w * 0.85, -ax - h * 0.75], [w * 0.3, -ax + h * 0.75]]));
        return box(w + h * 0.1, ax + h * 0.6, h * 0.1, items, 'rel');
      }
      case '⊂':
      case '⊆':
      case '⊃':
      case '⊇':
      case '⊄': {
        const w = h * 1.1, r = h * 0.48, cx = w * 0.6;
        const mir = ch === '⊃' || ch === '⊇';
        const X = (x: number) => (mir ? w - x : x);
        const items: MItem[] = [S([[X(cx + r * 0.7), -ax - r], [X(cx - r * 0.25), -ax - r], [X(cx - r), -ax], [X(cx - r * 0.25), -ax + r], [X(cx + r * 0.7), -ax + r]], true)];
        if (ch === '⊆' || ch === '⊇') items.push(S([[X(cx - r), -ax + r + h * 0.28], [X(cx + r * 0.7), -ax + r + h * 0.28]]));
        if (ch === '⊄') items.push(S([[w * 0.8, -ax - h * 0.75], [w * 0.3, -ax + h * 0.75]]));
        return box(w + h * 0.1, ax + h * 0.6, h * 0.35, items, 'rel');
      }
      case '∪':
      case '∩': {
        const w = h * 1.1, l = w * 0.15, r = w * 0.85, t = -ax - h * 0.5, b = -ax + h * 0.5;
        const pts: [number, number][] = ch === '∪' ? [[l, t], [l, b - h * 0.3], [(l + r) / 2, b], [r, b - h * 0.3], [r, t]] : [[l, b], [l, t + h * 0.3], [(l + r) / 2, t], [r, t + h * 0.3], [r, b]];
        return box(w, ax + h * 0.55, 0, [S(pts, true)], 'bin');
      }
      case '∧':
      case '∨': {
        const w = h * 0.95;
        const pts: [number, number][] = ch === '∧' ? [[w * 0.15, -ax + h * 0.45], [w * 0.5, -ax - h * 0.5], [w * 0.85, -ax + h * 0.45]] : [[w * 0.15, -ax - h * 0.5], [w * 0.5, -ax + h * 0.45], [w * 0.85, -ax - h * 0.5]];
        return box(w, ax + h * 0.55, 0, [S(pts)], 'bin');
      }
      case '¬': {
        const w = h * 0.95;
        return box(w, ax + h * 0.2, 0, [S([[w * 0.12, -ax], [w * 0.85, -ax], [w * 0.85, -ax + h * 0.35]])]);
      }
      case '∀': {
        const w = h * 1.15, t = -h * 1.4;
        return box(w, h * 1.45, 0, [S([[0, t], [w * 0.5, 0], [w, t]]), S([[w * 0.24, t * 0.48], [w * 0.76, t * 0.48]])]);
      }
      case '∃': {
        const w = h * 0.85, t = -h * 1.4;
        return box(w + h * 0.15, h * 1.45, 0, [S([[0, t], [w, t], [w, 0], [0, 0]]), S([[w * 0.15, t / 2], [w, t / 2]])]);
      }
      case '∅': {
        const r = h * 0.55, cx = h * 0.7;
        return box(h * 1.4, h * 1.2, h * 0.2, [S([[cx, -ax - r], [cx + r, -ax], [cx, -ax + r], [cx - r, -ax], [cx, -ax - r]], true), S([[cx + r * 0.9, -ax - r * 1.35], [cx - r * 0.9, -ax + r * 1.35]])]);
      }
      case '∠': {
        const w = h * 1.3;
        return box(w, h * 1.15, 0, [S([[w * 0.9, -h * 1.05], [w * 0.1, 0], [w * 0.95, 0]])]);
      }
      case '△': {
        const w = h * 1.3;
        return box(w, h * 1.2, 0, [S([[w * 0.1, 0], [w * 0.5, -h * 1.1], [w * 0.9, 0], [w * 0.1, 0]])]);
      }
      case '⊥': {
        const w = h * 1.2;
        return box(w, h * 1.3, 0, [S([[w / 2, -h * 1.2], [w / 2, 0]]), S([[w * 0.08, 0], [w * 0.92, 0]])], 'rel');
      }
      case '∥': {
        const w = h * 0.8;
        return box(w, h * 1.4, h * 0.2, [S([[w * 0.42, -h * 1.3], [w * 0.22, h * 0.15]]), S([[w * 0.82, -h * 1.3], [w * 0.62, h * 0.15]])], 'rel');
      }
      case '∣': {
        const w = h * 0.6;
        return box(w, h * 1.4, h * 0.3, [S([[w / 2, -h * 1.35], [w / 2, h * 0.3]])], 'rel');
      }
      case '∘': {
        const r = h * 0.2, w = h * 0.7, cx = w / 2;
        return box(w, ax + r, 0, [S([[cx, -ax - r], [cx + r, -ax], [cx, -ax + r], [cx - r, -ax], [cx, -ax - r]], true)], 'bin');
      }
      case '⋆':
      case '∗': {
        const w = h * 0.8, cx = w / 2, r = h * 0.3;
        const items = [0, 60, 120].map((deg) => {
          const a = (deg * Math.PI) / 180;
          return S([[cx - Math.cos(a) * r, -ax - Math.sin(a) * r], [cx + Math.cos(a) * r, -ax + Math.sin(a) * r]]);
        });
        return box(w, ax + r, 0, items, 'bin');
      }
      case '′':
      case '″': {
        const n = ch === '′' ? 1 : 2;
        const items: MItem[] = [];
        for (let i = 0; i < n; i++) items.push(S([[h * (0.32 + i * 0.25), -h * 1.45], [h * (0.18 + i * 0.25), -h * 0.95]]));
        return box(h * (0.35 + n * 0.25), h * 1.5, 0, items);
      }
      case '⟨':
      case '⟩': {
        const w = h * 0.55;
        const pts: [number, number][] = ch === '⟨' ? [[w * 0.85, -h * 1.3], [w * 0.2, -ax], [w * 0.85, h * 0.25]] : [[w * 0.15, -h * 1.3], [w * 0.8, -ax], [w * 0.15, h * 0.25]];
        return box(w, h * 1.35, h * 0.3, [S(pts)], ch === '⟨' ? 'open' : 'close');
      }
      case '⌊':
      case '⌋':
      case '⌈':
      case '⌉': {
        const w = h * 0.5, t = -h * 1.3, b = h * 0.3;
        const left = ch === '⌊' || ch === '⌈';
        const floor = ch === '⌊' || ch === '⌋';
        const x = left ? w * 0.3 : w * 0.7;
        const pts: [number, number][] = floor ? [[x, t], [x, b], [left ? w * 0.9 : w * 0.1, b]] : [[left ? w * 0.9 : w * 0.1, t], [x, t], [x, b]];
        return box(w, h * 1.35, h * 0.35, [S(pts)], left ? 'open' : 'close');
      }
      case '⋯':
      case '⋮':
      case '⋱': {
        const g = h * 0.38;
        const items: MItem[] = [];
        for (let i = 0; i < 3; i++) {
          if (ch === '⋯') items.push(this.dot(h * 0.25 + i * g, -ax, st));
          else if (ch === '⋮') items.push(this.dot(h * 0.3, -h * 1.15 + i * g * 1.2, st));
          else items.push(this.dot(h * 0.2 + i * g, -h * 1.1 + i * g, st));
        }
        return box(ch === '⋮' ? h * 0.6 : h * 0.4 + 3 * g, h * 1.2, 0, items);
      }
      case '√': {
        const w = h * 1.1;
        return box(w, h * 1.4, h * 0.1, [S([[0, -ax * 0.9], [w * 0.2, -ax * 1.05], [w * 0.48, h * 0.05], [w * 0.8, -h * 1.35], [w * 1.05, -h * 1.35]])]);
      }
      case 'ℝ':
      case 'ℕ':
      case 'ℤ':
      case 'ℚ':
      case 'ℂ':
      case 'ℙ': {
        const base = ({ ℝ: 'R', ℕ: 'N', ℤ: 'Z', ℚ: 'Q', ℂ: 'C', ℙ: 'P' } as Record<string, string>)[ch];
        const b = this.textBox(base, st);
        const g = b.items.find((it) => it.k === 'g') as MGlyph | undefined;
        if (!g) return b;
        const o = g.font.outline(g.id);
        const x = g.x + (o.bbox[0] + (o.bbox[2] - o.bbox[0]) * (ch === 'ℤ' ? 0.55 : 0.24)) * g.s;
        const yTop = -o.bbox[3] * g.s * 0.92, yBot = -o.bbox[1] * g.s * 0.5;
        return { ...b, items: [...b.items, S(ch === 'ℤ' ? [[x + h * 0.25, yTop], [x - h * 0.25, -yBot]] : [[x, yTop], [x, -yBot - h * 0.02]])] };
      }
      case '∫':
      case '∬':
      case '∭':
      case '∮':
        return this.integralSign(st, ch);
    }
    return null;
  }

  private opWidth(st: Style): number {
    const b = this.fontFor('+');
    if (b) {
      const r = b.font.shape('+');
      return r.advance * b.scale * st.size;
    }
    return this.xh(st) * 1.2;
  }

  private integralSign(st: Style, ch: string): MBox {
    const h = this.xh(st);
    const H = (st.display ? 3.2 : 2.3) * h;
    const ax = this.axis(st);
    const top = -ax - H / 2, bot = -ax + H / 2;
    const w = H * 0.38;
    const n = ch === '∬' ? 2 : ch === '∭' ? 3 : 1;
    const items: MItem[] = [];
    for (let i = 0; i < n; i++) {
      const dx = i * w * 0.55;
      items.push(this.stroke([[dx + w * 1.0, top + H * 0.06], [dx + w * 0.82, top], [dx + w * 0.62, top + H * 0.08], [dx + w * 0.5, -ax], [dx + w * 0.38, bot - H * 0.08], [dx + w * 0.18, bot], [dx + 0, bot - H * 0.06]], st, true));
    }
    if (ch === '∮') {
      const r = h * 0.35;
      items.push(this.stroke([[w * 0.5, -ax - r], [w * 0.5 + r, -ax], [w * 0.5, -ax + r], [w * 0.5 - r, -ax], [w * 0.5, -ax - r]], st, true));
    }
    return { w: w * (1 + 0.55 * (n - 1)) + h * 0.2, a: -top, d: Math.max(0, bot), items, cls: 'op' };
  }

  // ---------- Listen ----------

  hlist(nodes: MNode[], st: Style, cls: AtomClass = 'ord'): MBox {
    const atoms = this.atoms(nodes, st);
    return this.join(atoms, st, cls);
  }

  /** Setzt die Knoten einer Liste einzeln (für Zeilenumbrüche). */
  atoms(nodes: MNode[], st: Style): MBox[] {
    const boxes: MBox[] = [];
    for (const n of nodes) {
      const b = this.node(n, st);
      if (b) boxes.push(b);
    }
    // binär → gewöhnlich, wenn kein linker Operand (Vorzeichen)
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].cls !== 'bin') continue;
      const prev = boxes.slice(0, i).reverse().find((b) => b.w > 0 || b.items.length);
      if (!prev || ['bin', 'op', 'rel', 'open', 'punct'].includes(prev.cls)) boxes[i] = { ...boxes[i], cls: 'ord' };
    }
    for (let i = boxes.length - 1; i >= 0; i--) {
      if (boxes[i].cls !== 'bin') continue;
      const next = boxes.slice(i + 1).find((b) => b.w > 0 || b.items.length);
      if (!next || ['rel', 'close', 'punct'].includes(next.cls)) boxes[i] = { ...boxes[i], cls: 'ord' };
    }
    return boxes;
  }

  join(boxes: MBox[], st: Style, cls: AtomClass = 'ord'): MBox {
    const items: MItem[] = [];
    let x = 0, a = 0, d = 0;
    let prev: AtomClass | null = null;
    let result: MBox['result'];
    const mu = (this.em / 18) * st.size * 1.15;
    const h = this.xh(st);
    // Tinte des vorigen einfachen Zeichens (Handschriften schwingen oft über den Vorschub hinaus)
    let prevInk = -Infinity;
    for (const b of boxes) {
      if (prev && b.items.length + b.w > 0) {
        const sp = SPACE_TABLE[`${prev}-${b.cls}`] ?? 0;
        if (sp && (st.size >= 0.8 || sp === 3)) x += sp * mu;
      }
      const simple = isSimple(b, h);
      if (simple && Number.isFinite(prevInk)) {
        const need = prevInk + h * 0.05 - (x + inkLeft(b.items));
        if (need > 0) x += Math.min(need, h * 0.45);
      }
      items.push(...shiftItems(b.items, x, 0));
      prevInk = simple ? x + inkRight(b.items) : -Infinity;
      if (b.result) result = { x0: b.result.x0 + x, x1: b.result.x1 + x, y: b.result.y };
      a = Math.max(a, b.a);
      d = Math.max(d, b.d);
      x += b.w;
      if (b.items.length || b.w > 0) prev = b.cls;
    }
    return { w: x, a, d, items, cls, result };
  }

  // ---------- Knoten ----------

  private sub(st: Style, f = 0.7): Style {
    return { size: Math.max(0.45, st.size * f), display: false, top: false, bold: st.bold };
  }

  node(n: MNode, st: Style): MBox | null {
    switch (n.t) {
      case 'sym': {
        if ('∑∏∐⋃⋂'.includes(n.ch)) return this.bigop(n.ch, st);
        if ('∫∬∭∮'.includes(n.ch)) return this.integralSign(st, n.ch);
        return this.charBox(n.ch, st, n.cls);
      }
      case 'group': {
        const b = this.hlist(n.body, { ...st, top: false }, n.cls ?? 'ord');
        return b;
      }
      case 'space':
        return empty(n.em * this.em * st.size, 'ord');
      case 'text':
        return this.textBox(n.s, { ...st, bold: st.bold || !!n.bold });
      case 'func':
        return this.textBox(n.name, st, 'op');
      case 'bigop':
        return n.ch === '∫' || n.ch === '∬' || n.ch === '∭' || n.ch === '∮' ? this.integralSign(st, n.ch) : this.bigop(n.ch, st);
      case 'supsub':
        return this.supsub(n, st);
      case 'frac':
        return this.frac(n, st);
      case 'sqrt':
        return this.sqrt(n.body, n.index, st);
      case 'left': {
        const body = this.hlist(n.body, { ...st, top: false });
        return this.wrapDelims(body, n.l, n.r, st);
      }
      case 'accent':
        return this.accent(n.kind, n.body, st);
      case 'array':
        return this.array(n, st);
      case 'boxed':
        return this.boxed(n.body, st);
      case 'bold':
        return this.hlist(n.body, { ...st, bold: true, top: false });
      case 'stack': {
        const body = this.hlist(n.body, { ...st, top: false });
        const top = this.hlist(n.top, this.sub(st));
        const w = Math.max(body.w, top.w);
        const gap = this.xh(st) * 0.15;
        const items = shiftItems(body.items, (w - body.w) / 2, 0);
        if (n.under) {
          const y = body.d + gap + top.a;
          items.push(...shiftItems(top.items, (w - top.w) / 2, y));
          return { w, a: body.a, d: y + top.d, items, cls: body.cls === 'rel' || n.body.some((x) => x.t === 'sym' && x.cls === 'rel') ? 'rel' : 'ord' };
        }
        const y = -(body.a + gap + top.d);
        items.push(...shiftItems(top.items, (w - top.w) / 2, y));
        const isRel = n.body.length === 1 && n.body[0].t === 'sym' && n.body[0].cls === 'rel';
        return { w, a: -y + top.a, d: body.d, items, cls: isRel ? 'rel' : 'ord' };
      }
      case 'cancel': {
        const b = this.hlist(n.body, { ...st, top: false });
        const items = [...b.items, this.stroke([[0, b.d + this.xh(st) * 0.1], [b.w, -b.a - this.xh(st) * 0.1]], st)];
        return { ...b, items };
      }
      case 'tag': {
        const b = this.hlist(n.body, st);
        return { ...b, w: b.w + this.em * 1.2, items: shiftItems(b.items, this.em * 1.2, 0) };
      }
    }
  }

  private bigop(ch: string, st: Style): MBox {
    const f = st.display ? 1.55 : 1.2;
    const s2: Style = { ...st, size: st.size * f };
    const b = this.charBox(ch, s2, 'op');
    // auf der Mathe-Achse zentrieren
    const mid = (b.a - b.d) / 2;
    const dy = mid - this.axis(st);
    return { ...b, a: b.a - dy, d: b.d + dy, items: shiftItems(b.items, 0, dy), cls: 'op' };
  }

  private supsub(n: Extract<MNode, { t: 'supsub' }>, st: Style): MBox {
    const baseNode = n.base;
    const limitsAbove =
      baseNode &&
      ((baseNode.t === 'bigop' && baseNode.limits && st.display) ||
        (baseNode.t === 'sym' && '∑∏∐⋃⋂'.includes(baseNode.ch) && st.display) ||
        (baseNode.t === 'func' && baseNode.limits));
    const base = baseNode ? (this.node(baseNode, st) ?? empty()) : empty();
    const ss = this.sub(st);
    const h = this.xh(st);
    if (limitsAbove) {
      const sup = n.sup ? this.hlist(n.sup, ss) : null;
      const sub = n.sub ? this.hlist(n.sub, ss) : null;
      const w = Math.max(base.w, sup?.w ?? 0, sub?.w ?? 0);
      const items = shiftItems(base.items, (w - base.w) / 2, 0);
      let a = base.a, d = base.d;
      const gap = h * 0.22;
      if (sup) {
        const y = -(base.a + gap + sup.d);
        items.push(...shiftItems(sup.items, (w - sup.w) / 2, y));
        a = -y + sup.a;
      }
      if (sub) {
        const y = base.d + gap + sub.a;
        items.push(...shiftItems(sub.items, (w - sub.w) / 2, y));
        d = y + sub.d;
      }
      return { w, a, d, items, cls: 'op' };
    }
    const isIntegral = baseNode && ((baseNode.t === 'bigop' && !baseNode.limits) || (baseNode.t === 'sym' && '∫∬∭∮'.includes(baseNode.ch)));
    const items = [...base.items];
    let w = base.w, a = base.a, d = base.d;
    const sup = n.sup ? this.hlist(n.sup, ss) : null;
    const sub = n.sub ? this.hlist(n.sub, ss) : null;
    const primeOnly = n.sup && n.sup.length === 1 && n.sup[0].t === 'sym' && n.sup[0].ch === '′';
    if (isIntegral) {
      if (sup) {
        const y = -base.a + sup.a * 0.8;
        items.push(...shiftItems(sup.items, base.w * 0.92, y));
        a = Math.max(a, -y + sup.a);
        w = Math.max(w, base.w * 0.92 + sup.w);
      }
      if (sub) {
        const y = base.d + sub.a * 0.25;
        items.push(...shiftItems(sub.items, base.w * 0.42, y));
        d = Math.max(d, y + sub.d);
        w = Math.max(w, base.w * 0.42 + sub.w);
      }
      return { w: w + h * 0.15, a, d, items, cls: 'op' };
    }
    const baseIsChar = !!baseNode && (baseNode.t === 'sym' || baseNode.t === 'func' || baseNode.t === 'text');
    let u = sup ? Math.max(h * 0.82, baseIsChar ? 0 : base.a - sup.a * 0.45, sup.d + h * 0.3) : 0;
    if (primeOnly && sup) u = Math.max(0, base.a - sup.a * 0.95);
    let v = sub ? Math.max(h * 0.32, baseIsChar ? 0 : base.d + sub.a * 0.3, sub.a - h * 0.85) : 0;
    if (sup && sub) {
      const gap = u - sup.d - (sub.a - v);
      if (gap < h * 0.28) v += h * 0.28 - gap;
    }
    // Handschriften zeichnen oft über die Vorschubbreite hinaus (Schwung am x, y, f …):
    // Index und Exponent beginnen hinter der tatsächlichen Tinte, nicht nur hinter dem Vorschub.
    const ink = baseIsChar ? inkRight(base.items) : base.w;
    const xs = Math.max(base.w + h * 0.04, ink + h * 0.06);
    const xb = Math.max(base.w + h * 0.02, ink + h * 0.08);
    if (sup) {
      items.push(...shiftItems(sup.items, xs, -u));
      a = Math.max(a, u + sup.a);
    }
    if (sub) {
      items.push(...shiftItems(sub.items, xb, v));
      d = Math.max(d, v + sub.d);
    }
    w = Math.max(sup ? xs + sup.w : 0, sub ? xb + sub.w : 0, base.w) + h * 0.05;
    return { w, a, d, items, cls: base.cls === 'op' ? 'op' : base.cls === 'close' ? 'close' : 'ord', result: base.result };
  }

  private frac(n: Extract<MNode, { t: 'frac' }>, st: Style): MBox {
    const f = n.size === 'd' ? 0.95 : n.size === 't' ? 0.72 : st.display ? 0.92 : st.size > 0.8 ? 0.68 : 0.82;
    const inner: Style = { size: Math.max(0.45, st.size * f), display: false, top: false, bold: st.bold };
    const num = this.hlist(n.num, inner);
    const den = this.hlist(n.den, inner);
    const h = this.xh(st);
    const ax = this.axis(st);
    const ext = h * 0.16;
    const w = Math.max(num.w, den.w) + 2 * ext;
    const gap = h * (st.display ? 0.34 : 0.2);
    const items: MItem[] = [];
    const yNum = -ax - gap - num.d;
    const yDen = -ax + gap + den.a;
    items.push(...shiftItems(num.items, (w - num.w) / 2, yNum));
    items.push(...shiftItems(den.items, (w - den.w) / 2, yDen));
    if (n.bar) {
      const r = this.rng;
      const slope = r.gauss() * this.env.wobble * h * 0.05;
      items.push(this.stroke([[h * 0.04, -ax + slope], [w / 2, -ax + r.gauss() * this.env.wobble * h * 0.03], [w - h * 0.02, -ax - slope]], st, true));
    }
    let box: MBox = { w: w + h * 0.08, a: -yNum + num.a, d: yDen + den.d, items, cls: 'inner' };
    if (n.delims) box = this.wrapDelims(box, n.delims[0], n.delims[1], st);
    return box;
  }

  private sqrt(bodyNodes: MNode[], indexNodes: MNode[] | undefined, st: Style): MBox {
    const body = this.hlist(bodyNodes, { ...st, top: false, display: st.display });
    const h = this.xh(st);
    const gap = h * 0.22;
    const top = -(Math.max(body.a, h * 1.05) + gap);
    const bottom = Math.max(body.d, h * 0.05) + h * 0.12;
    const H = bottom - top;
    const rw = h * 0.62 + H * 0.1;
    let shift = 0;
    let idx: MBox | null = null;
    if (indexNodes && indexNodes.length) {
      idx = this.hlist(indexNodes, this.sub(st, 0.6));
      shift = Math.max(0, idx.w - rw * 0.5 + h * 0.05);
    }
    const x0 = shift;
    const tickY = top + H * 0.62;
    const pts: [number, number][] = [
      [x0, tickY + h * 0.05],
      [x0 + rw * 0.22, tickY - h * 0.12],
      [x0 + rw * 0.5, bottom],
      [x0 + rw, top],
      [x0 + rw + body.w + h * 0.22, top],
    ];
    const items: MItem[] = [this.stroke(pts, st)];
    items.push(...shiftItems(body.items, x0 + rw + h * 0.08, 0));
    let a = -top + this.rule(st);
    if (idx) {
      const iy = tickY - h * 0.28 - idx.d;
      items.push(...shiftItems(idx.items, x0 + rw * 0.42 - idx.w, iy));
      a = Math.max(a, -iy + idx.a);
    }
    return { w: x0 + rw + body.w + h * 0.32, a, d: Math.max(body.d, bottom), items, cls: 'ord' };
  }

  /** Klammer, die mit dem Inhalt wächst. */
  /** `exact`: Klammer umfasst genau die Höhe des Inhalts (Fallunterscheidung), statt symmetrisch zur Achse. */
  delim(ch: string, a: number, d: number, st: Style, side: 'open' | 'close', exact = false): MBox {
    if (ch === '.' || !ch) return empty(0, side);
    const h = this.xh(st);
    const ax = this.axis(st);
    const normal = this.fontFor(ch) && !ALWAYS_DRAWN.has(ch) ? this.textBox(ch, st, side) : null;
    if (normal && a + d <= (normal.a + normal.d) * 1.12 && a <= normal.a * 1.1 && d <= normal.d * 1.6 + h * 0.15) return normal;
    const half = Math.max(a - ax, d + ax, h * 0.75) + h * 0.12;
    let top = -ax - half, bot = -ax + half;
    if (exact && a + d > h * 1.5) {
      top = -a - h * 0.08;
      bot = d + h * 0.02;
    }
    const mid = (top + bot) / 2;
    const H = bot - top;
    const S = (pts: [number, number][], smooth = false) => this.stroke(pts, st, smooth);
    let w: number;
    let items: MItem[];
    switch (ch) {
      case '(':
      case ')': {
        w = Math.min(h * 0.95, Math.max(h * 0.42, H * 0.13));
        const L = ch === '(';
        const X = (x: number) => (L ? x : w - x);
        items = [S([[X(w * 0.85), top], [X(w * 0.32), top + H * 0.22], [X(w * 0.18), mid], [X(w * 0.32), bot - H * 0.22], [X(w * 0.85), bot]], true)];
        break;
      }
      case '[':
      case ']': {
        w = h * 0.5;
        const L = ch === '[';
        const X = (x: number) => (L ? x : w - x);
        items = [S([[X(w * 0.85), top], [X(w * 0.3), top], [X(w * 0.3), bot], [X(w * 0.85), bot]])];
        break;
      }
      case '{':
      case '}': {
        w = Math.min(h * 1.0, Math.max(h * 0.55, H * 0.12));
        const L = ch === '{';
        const X = (x: number) => (L ? x : w - x);
        const m = mid;
        items = [
          S([[X(w * 0.92), top], [X(w * 0.55), top + H * 0.06], [X(w * 0.5), top + H * 0.25], [X(w * 0.48), m - H * 0.08], [X(w * 0.1), m]], true),
          S([[X(w * 0.1), m], [X(w * 0.48), m + H * 0.08], [X(w * 0.5), bot - H * 0.25], [X(w * 0.55), bot - H * 0.06], [X(w * 0.92), bot]], true),
        ];
        break;
      }
      case '|':
        w = h * 0.4;
        items = [S([[w / 2, top], [w / 2, bot]])];
        break;
      case '‖':
        w = h * 0.6;
        items = [S([[w * 0.3, top], [w * 0.3, bot]]), S([[w * 0.7, top], [w * 0.7, bot]])];
        break;
      case '⟨':
      case '⟩': {
        w = Math.max(h * 0.5, H * 0.18);
        items = [S(ch === '⟨' ? [[w * 0.85, top], [w * 0.15, -ax], [w * 0.85, bot]] : [[w * 0.15, top], [w * 0.85, -ax], [w * 0.15, bot]])];
        break;
      }
      case '⌊':
      case '⌋':
      case '⌈':
      case '⌉': {
        w = h * 0.5;
        const left = ch === '⌊' || ch === '⌈';
        const x = left ? w * 0.3 : w * 0.7;
        const fl = ch === '⌊' || ch === '⌋';
        items = [S(fl ? [[x, top], [x, bot], [left ? w * 0.9 : w * 0.1, bot]] : [[left ? w * 0.9 : w * 0.1, top], [x, top], [x, bot]])];
        break;
      }
      default:
        return normal ?? this.textBox(ch, st, side);
    }
    return { w: w + h * 0.1, a: -top + this.rule(st), d: bot + this.rule(st), items: shiftItems(items, side === 'open' ? h * 0.06 : h * 0.04, 0), cls: side };
  }

  wrapDelims(body: MBox, l: string, r: string, st: Style, exact = false): MBox {
    const L = this.delim(l, body.a, body.d, st, 'open', exact);
    const R = this.delim(r, body.a, body.d, st, 'close', exact);
    const h = this.xh(st);
    const bars = l === '|' || l === '‖' || r === '|' || r === '‖';
    const pad = body.a + body.d > h * 2.2 ? h * 0.12 : bars ? h * 0.2 : 0;
    const items = [...L.items, ...shiftItems(body.items, L.w + pad, 0), ...shiftItems(R.items, L.w + body.w + 2 * pad, 0)];
    return { w: L.w + body.w + R.w + 2 * pad, a: Math.max(L.a, body.a, R.a), d: Math.max(L.d, body.d, R.d), items, cls: 'inner', result: body.result ? { ...body.result, x0: body.result.x0 + L.w + pad, x1: body.result.x1 + L.w + pad } : undefined };
  }

  private accent(kind: string, nodes: MNode[], st: Style): MBox {
    const body = this.hlist(nodes, { ...st, top: false });
    const h = this.xh(st);
    const items = [...body.items];
    let a = body.a, d = body.d;
    const y = -(Math.max(body.a, h) + h * (kind === 'vec' || kind === 'overarrow' ? 0.32 : 0.2));
    const x0 = h * 0.05, x1 = Math.max(body.w - h * 0.05, x0 + h * 0.5);
    switch (kind) {
      case 'vec':
      case 'overarrow': {
        const hl = h * 0.26;
        items.push(this.stroke([[x0 + h * 0.05, y], [x1, y]], st), this.stroke([[x1 - hl, y - hl * 0.75], [x1, y], [x1 - hl, y + hl * 0.75]], st));
        a = -y + hl;
        break;
      }
      case 'bar':
      case 'overline':
        items.push(this.stroke([[x0, y], [x1, y]], st));
        a = -y + this.rule(st);
        break;
      case 'hat': {
        const c = (x0 + x1) / 2, r = Math.min(h * 0.4, (x1 - x0) / 2);
        items.push(this.stroke([[c - r, y + h * 0.1], [c, y - h * 0.25], [c + r, y + h * 0.1]], st));
        a = -y + h * 0.3;
        break;
      }
      case 'tilde': {
        const c = (x0 + x1) / 2, r = Math.min(h * 0.45, (x1 - x0) / 2);
        items.push(this.stroke([[c - r, y + h * 0.05], [c - r * 0.4, y - h * 0.12], [c + r * 0.4, y + h * 0.08], [c + r, y - h * 0.1]], st, true));
        a = -y + h * 0.2;
        break;
      }
      case 'dot':
        items.push(this.dot((x0 + x1) / 2, y, st));
        a = -y + h * 0.15;
        break;
      case 'ddot':
        items.push(this.dot((x0 + x1) / 2 - h * 0.18, y, st), this.dot((x0 + x1) / 2 + h * 0.18, y, st));
        a = -y + h * 0.15;
        break;
      case 'underline': {
        const yy = Math.max(body.d, h * 0.25) + h * 0.15;
        items.push(this.stroke([[x0, yy], [x1, yy]], st));
        d = yy + this.rule(st);
        break;
      }
      case 'underbrace':
      case 'overbrace': {
        const under = kind === 'underbrace';
        const yy = under ? Math.max(body.d, h * 0.25) + h * 0.2 : y;
        const s = under ? 1 : -1;
        const m = (x0 + x1) / 2;
        items.push(this.stroke([[x0, yy], [x0 + h * 0.15, yy + s * h * 0.2], [m - h * 0.15, yy + s * h * 0.2], [m, yy + s * h * 0.4]], st, true));
        items.push(this.stroke([[m, yy + s * h * 0.4], [m + h * 0.15, yy + s * h * 0.2], [x1 - h * 0.15, yy + s * h * 0.2], [x1, yy]], st, true));
        if (under) d = yy + h * 0.45;
        else a = -yy + h * 0.45;
        break;
      }
    }
    return { w: body.w, a, d, items, cls: body.cls === 'op' ? 'op' : 'ord' };
  }

  private boxed(nodes: MNode[], st: Style): MBox {
    const body = this.hlist(nodes, { ...st, top: false });
    const h = this.xh(st);
    if (this.env.boxedAsUnderline) {
      const y = Math.max(body.d, h * 0.3) + h * 0.22;
      const items = [...body.items, this.stroke([[-h * 0.1, y], [body.w + h * 0.1, y]], st), this.stroke([[-h * 0.1, y + h * 0.28], [body.w + h * 0.1, y + h * 0.28]], st)];
      return { w: body.w, a: body.a, d: y + h * 0.28 + this.rule(st), items, cls: 'ord', result: { x0: 0, x1: body.w, y } };
    }
    const p = h * 0.25;
    const t = -body.a - p, b = body.d + p;
    const items = [...shiftItems(body.items, p, 0), this.stroke([[0, t], [body.w + 2 * p, t], [body.w + 2 * p, b], [0, b], [0, t]], st)];
    return { w: body.w + 2 * p, a: -t + this.rule(st), d: b + this.rule(st), items, cls: 'ord' };
  }

  private array(n: Extract<MNode, { t: 'array' }>, st: Style): MBox {
    const h = this.xh(st);
    const kind = n.kind;
    const cellStyle: Style =
      kind === 'aligned' || kind === 'gathered'
        ? { ...st, top: false }
        : { size: st.size * (kind === 'cases' || kind === 'rcases' ? 1 : 0.95), display: false, top: false, bold: st.bold };
    const rows = n.rows.filter((r) => r.some((c) => c.length));
    if (!rows.length) return empty();
    const ncol = Math.max(...rows.map((r) => r.length));
    const cells: MBox[][] = rows.map((r) =>
      Array.from({ length: ncol }, (_, ci) => {
        const nodes = r[ci] ?? [];
        // rechte Spalten in aligned beginnen mit einem Relationszeichen: Abstand wie nach einem Operanden
        if (kind === 'aligned' && ci % 2 === 1 && nodes.length) {
          const box = this.join([empty(0.001, 'ord'), ...this.atoms(nodes, cellStyle)], cellStyle);
          return box;
        }
        return this.hlist(nodes, cellStyle);
      }),
    );
    const colW = Array.from({ length: ncol }, (_, ci) => Math.max(...cells.map((r) => r[ci].w)));
    const align = (ci: number): 'l' | 'c' | 'r' => {
      if (kind === 'aligned') return ci % 2 === 0 ? 'r' : 'l';
      if (kind === 'cases' || kind === 'rcases') return 'l';
      if (kind === 'array' && n.cols) return (n.cols[ci] as 'l' | 'c' | 'r') ?? 'c';
      return 'c';
    };
    const colGap = (ci: number) => {
      if (kind === 'aligned') return ci % 2 === 0 ? 0 : this.em * 1.4 * st.size;
      if (kind === 'cases' || kind === 'rcases') return this.em * 1.0 * st.size;
      return this.em * 0.85 * st.size;
    };
    // Zeilenabstände: Vielfache des Papier-Linienabstands, damit jede Zeile auf einer Linie steht
    const rowA = cells.map((r) => Math.max(h * 0.9, ...r.map((c) => c.a)));
    const rowD = cells.map((r) => Math.max(h * 0.2, ...r.map((c) => c.d)));
    const ys: number[] = [0];
    for (let i = 1; i < cells.length; i++) {
      // Wie auf Linienpapier: Unterlängen der oberen Zeile dürfen in den Oberlängenbereich der
      // nächsten ragen (sie treffen sich praktisch nie); erst hohe Inhalte (Brüche) brauchen eine Linie mehr.
      const need = Math.max(rowD[i - 1] * 0.55, h * 0.2) + rowA[i] * 0.85 + h * 0.3;
      const step = this.env.pitch > 0 ? Math.max(1, Math.ceil(need / this.env.pitch - 0.02)) * this.env.pitch : need;
      ys.push(ys[i - 1] + step);
    }
    // Lage der Grundlinie
    let base: number;
    if (st.top && (kind === 'aligned' || kind === 'gathered' || kind === 'cases')) base = 0;
    else {
      const k = Math.floor((cells.length - 1) / 2);
      base = ys[k];
      if (cells.length % 2 === 0 && this.env.pitch <= 0) base = (ys[0] + ys[ys.length - 1]) / 2;
    }
    const items: MItem[] = [];
    let a = 0, d = 0;
    let x = 0;
    const colX: number[] = [];
    for (let ci = 0; ci < ncol; ci++) {
      colX.push(x);
      x += colW[ci] + (ci < ncol - 1 ? colGap(ci) : 0);
    }
    const totalW = x;
    let result: MBox['result'];
    cells.forEach((r, ri) => {
      const y = ys[ri] - base;
      r.forEach((c, ci) => {
        const al = align(ci);
        const cx = colX[ci] + (al === 'l' ? 0 : al === 'r' ? colW[ci] - c.w : (colW[ci] - c.w) / 2);
        items.push(...shiftItems(c.items, cx, y));
        if (c.result) result = { x0: c.result.x0 + cx, x1: c.result.x1 + cx, y: c.result.y + y };
      });
      a = Math.max(a, -(y - rowA[ri]));
      d = Math.max(d, y + rowD[ri]);
    });
    let box: MBox = { w: totalW, a, d, items, cls: 'inner', result };
    const pad = h * 0.15;
    switch (kind) {
      case 'pmatrix':
        box = this.wrapDelims(padBox(box, pad), '(', ')', st);
        break;
      case 'bmatrix':
        box = this.wrapDelims(padBox(box, pad), '[', ']', st);
        break;
      case 'Bmatrix':
        box = this.wrapDelims(padBox(box, pad), '{', '}', st);
        break;
      case 'vmatrix':
        box = this.wrapDelims(padBox(box, pad), '|', '|', st);
        break;
      case 'Vmatrix':
        box = this.wrapDelims(padBox(box, pad), '‖', '‖', st);
        break;
      case 'cases':
        box = this.wrapDelims(padBox(box, h * 0.2), '{', '.', st, true);
        break;
      case 'rcases':
        box = this.wrapDelims(padBox(box, h * 0.2), '.', '}', st, true);
        break;
    }
    return box;
  }
}

function padBox(b: MBox, p: number): MBox {
  return { ...b, w: b.w + 2 * p, items: shiftItems(b.items, p, 0), result: b.result ? { ...b.result, x0: b.result.x0 + p, x1: b.result.x1 + p } : undefined };
}

export interface MathResult {
  /** Eine oder mehrere Zeilen (bei Umbruch langer Formeln). */
  lines: MBox[];
  error?: string;
}

/**
 * Setzt eine Formel. `maxWidth` > 0 erlaubt Umbrüche vor Relationszeichen
 * bzw. nach binären Operatoren der obersten Ebene.
 */
export function layoutFormula(tex: string, env: MathEnv, display: boolean, maxWidth = 0, sizeFactor = 1): MathResult {
  const L = new MathLayouter(env);
  let nodes: MNode[];
  try {
    nodes = parseTex(tex);
  } catch (e) {
    return { lines: [L.join([], { size: 1, display, top: true, bold: false })], error: (e as Error).message };
  }
  const st: Style = { size: sizeFactor, display, top: true, bold: false };
  const atoms = L.atoms(nodes, st);
  const whole = L.join(atoms, st);
  if (!maxWidth || whole.w <= maxWidth || atoms.length < 3) return { lines: [whole] };
  // Zeilenumbruch
  const lines: MBox[] = [];
  let cur: MBox[] = [];
  let curW = 0;
  let lastBreak = -1;
  for (let i = 0; i < atoms.length; i++) {
    const at = atoms[i];
    const wouldBe = L.join([...cur, at], st).w;
    if (wouldBe > maxWidth && cur.length) {
      if (lastBreak > 0) {
        const head = cur.slice(0, lastBreak);
        const tail = cur.slice(lastBreak);
        lines.push(L.join(head, st));
        cur = [...tail, at];
      } else {
        lines.push(L.join(cur, st));
        cur = [at];
      }
      lastBreak = -1;
      curW = L.join(cur, st).w;
      if (at.cls === 'rel') lastBreak = cur.length - 1;
      continue;
    }
    cur.push(at);
    curW = wouldBe;
    if (at.cls === 'rel' && cur.length > 1) lastBreak = cur.length - 1;
    else if (at.cls === 'bin' && i + 1 < atoms.length && lastBreak < 0) lastBreak = cur.length;
  }
  void curW;
  if (cur.length) lines.push(L.join(cur, st));
  return { lines };
}
