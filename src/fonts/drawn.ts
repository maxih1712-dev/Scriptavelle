// Selbst geschriebene Handschrift: Zeichen, die mit Apple Pencil, Finger oder
// Maus in Felder geschrieben wurden. Gespeichert werden Vektordaten
// (Punkte mit Druck); die Umrisse entstehen daraus mit perfect-freehand.

import { getStroke } from 'perfect-freehand';
import type { ClusterFeature, FontMetrics, GlyphFont, ShapedRun } from '../engine/hb';
import type { GlyphOutline, PathCmd } from '../engine/types';

/** Koordinaten in Schrifteinheiten (1000 je Geviert): Grundlinie y = 0, x-Höhe 500, Oberlänge 720, Unterlänge -280; y nach oben. */
export interface DrawnStroke {
  /** x, y, Druck (0–1) im Wechsel */
  pts: number[];
}

export interface DrawnGlyph {
  ch: string;
  variant: number;
  strokes: DrawnStroke[];
  /** Umrisse aus einer eingescannten Vorlage (Schrifteinheiten, je [x0, y0, x1, y1, …]). */
  contours?: number[][];
}

/** Geglättete Umrisse aus Polygonen (Ecken werden zu Kurven). */
export function contourOutline(contours: number[][]): PathCmd[] {
  const cmds: PathCmd[] = [];
  for (const c of contours) {
    const n = c.length / 2;
    if (n < 3) continue;
    const pt = (i: number): [number, number] => [c[((i + n) % n) * 2], c[((i + n) % n) * 2 + 1]];
    const mid = (i: number): [number, number] => {
      const a = pt(i), b = pt(i + 1);
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };
    cmds.push({ t: 'M', v: mid(0) });
    for (let i = 1; i <= n; i++) {
      const p = pt(i);
      const m = mid(i);
      cmds.push({ t: 'Q', v: [p[0], p[1], m[0], m[1]] });
    }
    cmds.push({ t: 'Z' });
  }
  return cmds;
}

export interface HandwritingSet {
  id: string;
  name: string;
  glyphs: DrawnGlyph[];
  /** Strichbreite in Schrifteinheiten */
  thickness: number;
  /** Herkunft: am Gerät gezeichnet oder aus einer Vorlage eingescannt */
  source?: 'drawn' | 'scan';
  createdAt: number;
  updatedAt: number;
  /** Bestätigung „eigene Handschrift bzw. mit Einwilligung, keine Unterschrift“ (ms) */
  consentAt?: number;
  // Synchronisierung
  ownerId?: string | null;
  remoteVersion?: number | null;
  dirty?: boolean;
}

export const DRAWN_METRICS = { upem: 1000, xHeight: 500, ascender: 720, capHeight: 720, descender: -280 };
const SIDE = 55;

/** Umriss eines Pinselstrichs als Pfad. */
export function strokeOutline(s: DrawnStroke, thickness: number): PathCmd[] {
  const input: [number, number, number][] = [];
  for (let i = 0; i + 2 < s.pts.length; i += 3) input.push([s.pts[i], s.pts[i + 1], s.pts[i + 2]]);
  if (!input.length) return [];
  if (input.length === 1) input.push([input[0][0] + 1, input[0][1], input[0][2]]);
  const hasPressure = input.some((p) => p[2] > 0 && p[2] !== 0.5);
  const poly = getStroke(input, {
    size: thickness,
    thinning: hasPressure ? 0.45 : 0.25,
    smoothing: 0.55,
    streamline: 0.4,
    simulatePressure: !hasPressure,
    last: true,
  });
  if (poly.length < 3) return [];
  const cmds: PathCmd[] = [{ t: 'M', v: [poly[0][0], poly[0][1]] }];
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    cmds.push({ t: 'Q', v: [x0, y0, (x0 + x1) / 2, (y0 + y1) / 2] });
  }
  cmds.push({ t: 'Z' });
  return cmds;
}

function bboxOf(cmds: PathCmd[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cmds) {
    if (c.t === 'Z') continue;
    for (let i = 0; i + 1 < c.v.length; i += 2) {
      x0 = Math.min(x0, c.v[i]);
      x1 = Math.max(x1, c.v[i]);
      y0 = Math.min(y0, c.v[i + 1]);
      y1 = Math.max(y1, c.v[i + 1]);
    }
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

interface Built {
  ch: string;
  outline: GlyphOutline;
  advance: number;
  /** Stiftpfade (x, y im Wechsel), auf die Vorbreite verschoben; nur bei gezeichneten Glyphen. */
  pen?: number[][];
}

export class DrawnFont implements GlyphFont {
  readonly key: string;
  readonly metrics: FontMetrics;
  readonly weightAxis = null;
  readonly altFeatures: string[] = [];
  private glyphs: Built[] = [];
  private byChar = new Map<string, number[]>();

  private readonly thickness: number;

  constructor(set: HandwritingSet) {
    this.thickness = set.thickness;
    this.key = `${set.id}#${set.updatedAt}`;
    this.metrics = { ...DRAWN_METRICS, space: 330 };
    this.glyphs.push({ ch: '', outline: { cmds: [], bbox: [0, 0, 0, 0] }, advance: 0 });
    for (const g of set.glyphs) {
      if (!g.strokes.length && !g.contours?.length) continue;
      const cmds = g.contours?.length ? contourOutline(g.contours) : g.strokes.flatMap((s) => strokeOutline(s, set.thickness));
      if (!cmds.length) continue;
      const bb = bboxOf(cmds);
      // Linken Rand auf einheitliche Vorbreite setzen
      const side = set.source === 'scan' ? 38 : SIDE;
      const dx = side - bb[0];
      const moved = cmds.map((c) => (c.t === 'Z' ? c : ({ t: c.t, v: c.v.map((v, i) => (i % 2 === 0 ? v + dx : v)) } as PathCmd)));
      const outline = { cmds: moved, bbox: [bb[0] + dx, bb[1], bb[2] + dx, bb[3]] as [number, number, number, number] };
      const id = this.glyphs.length;
      const pen = g.contours?.length
        ? undefined
        : g.strokes.map((st) => {
            const pts: number[] = [];
            for (let i = 0; i + 2 < st.pts.length; i += 3) pts.push(st.pts[i] + dx, st.pts[i + 1]);
            return pts;
          });
      this.glyphs.push({ ch: g.ch, outline, advance: bb[2] - bb[0] + 2 * side, pen });
      if (!this.byChar.has(g.ch)) this.byChar.set(g.ch, []);
      this.byChar.get(g.ch)!.push(id);
    }
    // Ohne gezeichnetes x: Maße aus den gezeichneten Hilfslinien (Standard)
  }

  get chars(): string[] {
    return [...this.byChar.keys()];
  }

  has(ch: string): boolean {
    return ch === ' ' || this.byChar.has(ch);
  }

  missingChars(text: string): string[] {
    const out = new Set<string>();
    for (const ch of text) if (!/\s/.test(ch) && !this.has(ch)) out.add(ch);
    return [...out];
  }

  shape(text: string, _features?: ClusterFeature[]): ShapedRun {
    void _features;
    const glyphs: ShapedRun['glyphs'] = [];
    let x = 0;
    let missing = false;
    let cluster = 0;
    for (const ch of text) {
      if (ch === ' ') {
        x += this.metrics.space;
        cluster += ch.length;
        continue;
      }
      const ids = this.byChar.get(ch);
      if (!ids) {
        missing = true;
        glyphs.push({ id: 0, x, y: 0, cluster });
        x += 400;
      } else {
        glyphs.push({ id: ids[0], x, y: 0, cluster });
        x += this.glyphs[ids[0]].advance;
      }
      cluster += ch.length;
    }
    return { glyphs, advance: x, missing };
  }

  outline(id: number): GlyphOutline {
    return this.glyphs[id]?.outline ?? this.glyphs[0].outline;
  }

  pen(id: number): { pts: number[]; width: number }[] | null {
    const g = this.glyphs[id];
    if (!g?.pen?.length) return null;
    return g.pen.map((pts) => ({ pts, width: this.thickness }));
  }

  alternates(id: number): number[] {
    const g = this.glyphs[id];
    if (!g) return [];
    return this.byChar.get(g.ch) ?? [];
  }
}
