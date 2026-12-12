// Schrift-Engine auf Basis von HarfBuzz (WebAssembly).
// Liefert echtes Shaping (Kerning, kontextuelle Alternativen für verbundene
// Schreibschrift) und die Glyphenumrisse, die Vorschau und PDF gemeinsam nutzen.

type HB = typeof import('harfbuzzjs');

let hbPromise: Promise<HB> | null = null;
export function loadHarfBuzz(): Promise<HB> {
  if (!hbPromise) hbPromise = import('harfbuzzjs');
  return hbPromise;
}

import type { GlyphOutline, PathCmd } from './types';
export type { GlyphOutline, PathCmd };

export interface ShapedGlyph {
  id: number;
  /** Position relativ zum Wortanfang in Schrifteinheiten (y nach oben). */
  x: number;
  y: number;
  /** Index des ersten Zeichens (UTF-16) dieser Glyphe im Wort. */
  cluster: number;
}

export interface ShapedRun {
  glyphs: ShapedGlyph[];
  advance: number;
  missing: boolean;
}

export interface FontMetrics {
  upem: number;
  xHeight: number;
  ascender: number;
  descender: number;
  capHeight: number;
  space: number;
}

/** Ein Stilset (z. B. ss01) für einen Zeichenbereich eines Wortes. */
export interface ClusterFeature {
  tag: string;
  start: number;
  end: number;
}

/** Gemeinsame Schnittstelle für OpenType-Schriften und selbst gezeichnete Handschriften. */
export interface GlyphFont {
  readonly key: string;
  readonly metrics: FontMetrics;
  /** Variable Strichstärke (wght-Achse), falls vorhanden. */
  readonly weightAxis: { min: number; def: number; max: number } | null;
  /** Vorhandene Stilsets mit Buchstabenalternativen. */
  readonly altFeatures: string[];
  has(ch: string): boolean;
  missingChars(text: string): string[];
  shape(text: string, features?: ClusterFeature[]): ShapedRun;
  outline(id: number): GlyphOutline;
  /** Weitere Formen derselben Glyphe (z. B. mehrere gezeichnete Varianten). */
  alternates?(id: number): number[];
  /** Vorschub einer Glyphe (Schrifteinheiten), falls bekannt. */
  advance?(id: number): number;
  /** Originale Stiftpfade (x, y im Wechsel) mit Breite, falls die Glyphe gezeichnet wurde. */
  pen?(id: number): { pts: number[]; width: number }[] | null;
}

/** Alternativglyphen, die beim Lesen wie ein anderer Buchstabe wirken (Schrift → Glyphname → Ersatz). */
const GLYPH_SWAPS: Record<string, Record<string, string>> = {
  // Mynerves n.alt2 hat einen langen Abstrich und liest sich wie „m“ („lautem“ statt „lauten“)
  mynerve: { 'n.alt2': 'n.alt3' },
};

export class HandFont implements GlyphFont {
  readonly weightAxis: { min: number; def: number; max: number } | null;
  readonly altFeatures: string[];
  readonly key: string;
  readonly metrics: FontMetrics;
  private hb: HB;
  private font: InstanceType<HB['Font']>;
  private shapeCache = new Map<string, ShapedRun>();
  private outlineCache = new Map<number, GlyphOutline>();
  private unicodes: Set<number>;
  private swaps = new Map<number, number>();

  constructor(hb: HB, key: string, data: ArrayBuffer, variations: Record<string, number> = {}) {
    this.hb = hb;
    this.key = key;
    const blob = new hb.Blob(data);
    const face = new hb.Face(blob, 0);
    const unicodes = face.collectUnicodes();
    if (!unicodes || unicodes.length === 0) {
      throw new Error('Die Datei enthält keine lesbaren Schriftzeichen.');
    }
    this.unicodes = new Set(unicodes);
    this.font = new hb.Font(face);
    for (const [from, to] of Object.entries(GLYPH_SWAPS[key.split('~')[0]] ?? {})) {
      const a = this.font.glyphFromName(from);
      const b = this.font.glyphFromName(to);
      if (a && b) this.swaps.set(a, b);
    }
    const axesAll = face.getAxisInfos() as Record<string, { min: number; default: number; max: number }> | undefined;
    const w = axesAll?.wght;
    this.weightAxis = w ? { min: w.min, def: variations.wght ?? w.default, max: w.max } : null;
    let gsub: string[] = [];
    try {
      gsub = face.getTableFeatureTags('GSUB') ?? [];
    } catch {
      gsub = [];
    }
    this.altFeatures = gsub.filter((t) => /^(ss0[1-3]|salt)$/.test(t));
    const vars = Object.entries(variations);
    if (vars.length) {
      const axes = axesAll;
      const list = vars
        .filter(([tag]) => axes && axes[tag])
        .map(([tag, v]) => new hb.Variation(tag, v));
      if (list.length) this.font.setVariations(list);
    }
    const upem = face.upem || 1000;
    this.font.setScale(upem, upem);
    const box = (ch: string) => {
      const g = this.font.nominalGlyph(ch.codePointAt(0)!);
      if (!g) return undefined;
      return this.font.glyphExtents(g);
    };
    const xb = box('x');
    const lb = box('l') ?? box('h') ?? box('d');
    const hb2 = box('H');
    const gb = box('g') ?? box('p');
    const xHeight = xb ? xb.yBearing : upem * 0.5;
    const ascender = lb ? lb.yBearing : xHeight * 1.8;
    const capHeight = hb2 ? hb2.yBearing : ascender;
    const descender = gb ? gb.yBearing + gb.height : -upem * 0.3;
    const sp = this.font.nominalGlyph(32);
    const space = sp ? this.font.glyphHAdvance(sp) : upem * 0.3;
    this.metrics = { upem, xHeight, ascender, descender, capHeight, space: space || upem * 0.3 };
    if (!(xHeight > 0) || !(ascender > 0)) {
      throw new Error('Die Schrift enthält keine lateinischen Buchstaben.');
    }
  }

  has(ch: string): boolean {
    const cp = ch.codePointAt(0);
    return cp !== undefined && this.unicodes.has(cp);
  }

  missingChars(text: string): string[] {
    const out = new Set<string>();
    for (const ch of text) {
      if (/\s/.test(ch)) continue;
      if (!this.has(ch)) out.add(ch);
    }
    return [...out];
  }

  shape(text: string, features?: ClusterFeature[]): ShapedRun {
    const ck = features?.length ? `${text}\u0000${features.map((f) => `${f.tag}${f.start}-${f.end}`).join(',')}` : text;
    const hit = this.shapeCache.get(ck);
    if (hit) return hit;
    const hb = this.hb;
    const buf = new hb.Buffer();
    buf.addText(text);
    buf.guessSegmentProperties();
    buf.setLanguage('de');
    if (features?.length) {
      hb.shape(this.font, buf, features.map((f) => new hb.Feature(f.tag, 1, f.start, f.end)));
    } else hb.shape(this.font, buf);
    const infos = buf.getGlyphInfos();
    const pos = buf.getGlyphPositions();
    let x = 0;
    let missing = false;
    const glyphs: ShapedGlyph[] = [];
    for (let i = 0; i < infos.length; i++) {
      const raw = infos[i].codepoint;
      const id = this.swaps.get(raw) ?? raw;
      if (id === 0) missing = true;
      glyphs.push({ id, x: x + pos[i].xOffset, y: pos[i].yOffset, cluster: infos[i].cluster });
      // ausgetauschte Glyphe: Vorschub der Ersatzform verwenden
      x += id === raw ? pos[i].xAdvance : pos[i].xAdvance - this.font.glyphHAdvance(raw) + this.font.glyphHAdvance(id);
    }
    const run = { glyphs, advance: x, missing };
    if (this.shapeCache.size > 20000) this.shapeCache.clear();
    this.shapeCache.set(ck, run);
    return run;
  }

  private altCache = new Map<number, number[]>();
  /**
   * Gezeichnete Alternativformen derselben Glyphe (z. B. Mynerves „e.alt1“ … „e.alt4“),
   * einschließlich der Glyphe selbst. Nur Formen mit ähnlicher Breite, damit Wortbild
   * und Abstände ruhig bleiben; Formen, die wie ein anderer Buchstabe wirken, entfallen.
   */
  alternates(id: number): number[] {
    const hit = this.altCache.get(id);
    if (hit) return hit;
    let out = [id];
    try {
      const name = this.font.glyphName(id);
      const base = name.replace(/\.alt\d+(\.\d+)?$/, '');
      if (base && /^[A-Za-z]$/.test(base)) {
        const ids = new Set<number>();
        const b = this.font.glyphFromName(base);
        if (b) ids.add(b);
        for (let k = 1; k <= 6; k++) {
          const g = this.font.glyphFromName(`${base}.alt${k}`);
          if (g) ids.add(this.swaps.get(g) ?? g);
        }
        const ref = this.font.glyphHAdvance(b ?? id) || 1;
        const ok = [...ids].filter((g) => Math.abs(this.font.glyphHAdvance(g) / ref - 1) <= 0.22);
        if (ok.length > 1) out = ok.includes(id) ? ok : [id, ...ok];
      }
    } catch {
      out = [id];
    }
    for (const g of out) if (!this.altCache.has(g)) this.altCache.set(g, out);
    this.altCache.set(id, out);
    return out;
  }

  /** Vorschub einer Glyphe in Schrifteinheiten. */
  advance(id: number): number {
    return this.font.glyphHAdvance(id);
  }

  outline(id: number): GlyphOutline {
    const hit = this.outlineCache.get(id);
    if (hit) return hit;
    const raw = this.font.glyphToJson(id);
    const cmds: PathCmd[] = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of raw) {
      const v = c.values;
      for (let i = 0; i + 1 < v.length; i += 2) {
        if (v[i] < x0) x0 = v[i];
        if (v[i] > x1) x1 = v[i];
        if (v[i + 1] < y0) y0 = v[i + 1];
        if (v[i + 1] > y1) y1 = v[i + 1];
      }
      switch (c.type) {
        case 'M': cmds.push({ t: 'M', v: [v[0], v[1]] }); break;
        case 'L': cmds.push({ t: 'L', v: [v[0], v[1]] }); break;
        case 'Q': cmds.push({ t: 'Q', v: [v[0], v[1], v[2], v[3]] }); break;
        case 'C': cmds.push({ t: 'C', v: [v[0], v[1], v[2], v[3], v[4], v[5]] }); break;
        case 'Z': cmds.push({ t: 'Z' }); break;
      }
    }
    const out: GlyphOutline = {
      cmds,
      bbox: cmds.length ? [x0, y0, x1, y1] : [0, 0, 0, 0],
    };
    this.outlineCache.set(id, out);
    return out;
  }
}
