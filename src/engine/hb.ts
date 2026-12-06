// Schrift-Engine auf Basis von HarfBuzz (WebAssembly).
// Liefert echtes Shaping (Kerning, kontextuelle Alternativen für verbundene
// Schreibschrift) und die Glyphenumrisse, die Vorschau und PDF gemeinsam nutzen.

type HB = typeof import('harfbuzzjs');

let hbPromise: Promise<HB> | null = null;
export function loadHarfBuzz(): Promise<HB> {
  if (!hbPromise) hbPromise = import('harfbuzzjs');
  return hbPromise;
}

export type PathCmd =
  | { t: 'M'; v: [number, number] }
  | { t: 'L'; v: [number, number] }
  | { t: 'Q'; v: [number, number, number, number] }
  | { t: 'C'; v: [number, number, number, number, number, number] }
  | { t: 'Z' };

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

export interface GlyphOutline {
  cmds: PathCmd[];
  bbox: [number, number, number, number];
}

export interface FontMetrics {
  upem: number;
  xHeight: number;
  ascender: number;
  descender: number;
  capHeight: number;
  space: number;
}

export class HandFont {
  readonly key: string;
  readonly metrics: FontMetrics;
  private hb: HB;
  private font: InstanceType<HB['Font']>;
  private shapeCache = new Map<string, ShapedRun>();
  private outlineCache = new Map<number, GlyphOutline>();
  private unicodes: Set<number>;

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
    const vars = Object.entries(variations);
    if (vars.length) {
      const axes = face.getAxisInfos();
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

  shape(text: string): ShapedRun {
    const hit = this.shapeCache.get(text);
    if (hit) return hit;
    const hb = this.hb;
    const buf = new hb.Buffer();
    buf.addText(text);
    buf.guessSegmentProperties();
    buf.setLanguage('de');
    hb.shape(this.font, buf);
    const infos = buf.getGlyphInfos();
    const pos = buf.getGlyphPositions();
    let x = 0;
    let missing = false;
    const glyphs: ShapedGlyph[] = [];
    for (let i = 0; i < infos.length; i++) {
      const id = infos[i].codepoint;
      if (id === 0) missing = true;
      glyphs.push({ id, x: x + pos[i].xOffset, y: pos[i].yOffset, cluster: infos[i].cluster });
      x += pos[i].xAdvance;
    }
    const run = { glyphs, advance: x, missing };
    if (this.shapeCache.size > 20000) this.shapeCache.clear();
    this.shapeCache.set(text, run);
    return run;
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
