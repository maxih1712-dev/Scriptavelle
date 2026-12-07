// Mathe 2.0: alle im Pflichtenheft genannten Formeln werden ohne Fehler, ohne
// Ersatzglyphe und ohne sich überlappende Zeichen gesetzt – in mehreren Schriften.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS, PAPER_PRESETS } from '../../src/engine/settings';
import type { DocumentLayout, Matrix, PlacedGlyph, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';

type HB = Awaited<ReturnType<typeof loadHarfBuzz>>;
let hb: HB;
let fallback: HandFont;
const loaded = new Map<string, HandFont>();
const fontById = (id: string) => {
  let f = loaded.get(id);
  if (!f) {
    const def = BUILTIN_FONTS.find((x) => x.id === id)!;
    const buf = readFileSync(new URL(`../../public/fonts/${def.file}`, import.meta.url));
    f = new HandFont(hb, id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    loaded.set(id, f);
  }
  return f;
};

beforeAll(async () => {
  hb = await loadHarfBuzz();
  fallback = fontById('mynerve');
});

export const FORMULAS: [string, string][] = [
  ['Plusminus', '\\(a \\pm b\\)'],
  ['Malpunkt', '\\(3 \\cdot 4 = 12\\)'],
  ['Malkreuz', '\\(3 \\times 4\\)'],
  ['kleiner gleich', '\\(x \\leq 5\\)'],
  ['größer gleich', '\\(y \\geq 2\\)'],
  ['Pi', '\\(\\pi \\approx 3{,}14\\)'],
  ['Griechisch', '\\(\\alpha + \\beta = 90^\\circ\\)'],
  ['Delta', '\\(\\Delta x = x_2 - x_1\\)'],
  ['Index mit Komma', '\\(x_{1,2}\\)'],
  ['Mitternachtsformel', '\\[x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\\]'],
  ['pq-Formel', '\\[x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}\\]'],
  ['Gleichungssystem', '\\[\\begin{cases} 2x + y = 7 \\\\ x - y = 2 \\end{cases}\\]'],
  ['Gleichungssystem ausgerichtet', '\\[\\begin{aligned} 2x + 3y &= 12 \\\\ x - y &= 1 \\end{aligned}\\]'],
  ['Logarithmus', '\\(\\log_2 8 = 3\\)'],
  ['ln und lg', '\\(\\ln(e^x) = x, \\quad \\lg 100 = 2\\)'],
  ['Vektor', '\\(\\vec{a} = \\begin{pmatrix} 1 \\\\ -2 \\\\ 3 \\end{pmatrix}\\)'],
  ['Vektorpfeil AB', '\\(\\overrightarrow{AB} = \\vec{b} - \\vec{a}\\)'],
  ['Betrag', '\\(|\\vec{v}| = \\sqrt{v_1^2 + v_2^2}\\)'],
  ['Integral', '\\[\\int_0^1 x^2 \\, dx = \\frac{1}{3}\\]'],
  ['Summe', '\\[\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\\]'],
  ['Grenzwert', '\\[\\lim_{n \\to \\infty} \\left(1 + \\frac{1}{n}\\right)^n = e\\]'],
];

const layout = (text: string, fontId: string, patch: Partial<Settings> = {}): DocumentLayout => {
  const def = BUILTIN_FONTS.find((x) => x.id === fontId)!;
  return layoutDocument(text, { ...DEFAULT_SETTINGS, fontId, ...patch }, { main: fontById(fontId), profile: def.profile, fallback });
};

const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const CELL = 0.12; // Rasterweite in pt

/** Glyphe als Polygonzüge auf der Seite (Kurven in kleine Strecken zerlegt). */
function polys(l: DocumentLayout, g: PlacedGlyph): [number, number][][] {
  const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  let px = 0;
  let py = 0;
  const push = (x: number, y: number) => {
    cur.push(apply(g.m, x, y));
    px = x;
    py = y;
  };
  for (const c of l.glyphs.outline(g).cmds) {
    if (c.t === 'M') {
      if (cur.length > 2) out.push(cur);
      cur = [];
      push(c.v[0], c.v[1]);
    } else if (c.t === 'L') push(c.v[0], c.v[1]);
    else if (c.t === 'Q') {
      const [x1, y1, x, y] = c.v;
      const x0 = px;
      const y0 = py;
      for (let i = 1; i <= 8; i++) {
        const s = i / 8;
        push((1 - s) ** 2 * x0 + 2 * (1 - s) * s * x1 + s * s * x, (1 - s) ** 2 * y0 + 2 * (1 - s) * s * y1 + s * s * y);
      }
    } else if (c.t === 'C') {
      const [x1, y1, x2, y2, x, y] = c.v;
      const x0 = px;
      const y0 = py;
      for (let i = 1; i <= 10; i++) {
        const s = i / 10;
        const a = (1 - s) ** 3;
        const b = 3 * (1 - s) ** 2 * s;
        const d = 3 * (1 - s) * s * s;
        const e = s ** 3;
        push(a * x0 + b * x1 + d * x2 + e * x, a * y0 + b * y1 + d * y2 + e * y);
      }
    } else if (c.t === 'Z') {
      if (cur.length > 2) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 2) out.push(cur);
  return out;
}

/** Gefüllte Rasterzellen einer Glyphe (Nonzero-Regel, Zellmitten). */
function cells(l: DocumentLayout, g: PlacedGlyph): Set<number> {
  const ps = polys(l, g);
  const set = new Set<number>();
  if (!ps.length) return set;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of ps) for (const [, y] of p) (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  for (let row = Math.floor(y0 / CELL); row <= Math.ceil(y1 / CELL); row++) {
    const yc = (row + 0.5) * CELL;
    const xs: [number, number][] = [];
    for (const p of ps)
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i];
        const [bx, by] = p[(i + 1) % p.length];
        if (ay <= yc !== by <= yc) xs.push([ax + ((yc - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
      }
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      wind += xs[i][1];
      if (wind === 0) continue;
      for (let col = Math.ceil(xs[i][0] / CELL - 0.5); (col + 0.5) * CELL < xs[i + 1][0]; col++) set.add(row * 100000 + col);
    }
  }
  return set;
}

/** Größter Anteil gemeinsamer Tinte zweier Zeichen (bezogen auf das kleinere) innerhalb einer Formel. */
function worstOverlap(l: DocumentLayout, connected: boolean): { share: number; at: string } {
  let worst = { share: 0, at: '' };
  for (const p of l.pages)
    for (const ln of p.lines)
      for (const w of ln.words) {
        const cs = w.glyphs.map((g) => cells(l, g));
        for (let i = 0; i < cs.length; i++)
          for (let j = i + 1; j < cs.length; j++) {
            // verbundene Schreibschrift: benachbarte Buchstaben (z. B. „log“) gehen absichtlich ineinander über
            if (connected && j === i + 1) continue;
            const [a, b] = cs[i].size < cs[j].size ? [cs[i], cs[j]] : [cs[j], cs[i]];
            if (!a.size) continue;
            let n = 0;
            for (const c of a) if (b.has(c)) n++;
            const share = n / a.size;
            if (share > worst.share) worst = { share, at: `${w.text} #${i}/#${j}` };
          }
      }
  return worst;
}

const glyphs = (l: DocumentLayout) => l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words.flatMap((w) => w.glyphs)));

const FONTS = BUILTIN_FONTS.filter((f) => !f.hidden).map((f) => f.id);
const isConnected = (id: string) => BUILTIN_FONTS.find((f) => f.id === id)!.profile.connected;

describe('Mathe-Formeln (Pflichtenheft 10)', () => {
  for (const fontId of FONTS)
    it(`setzt alle Formeln fehlerfrei und ohne Ersatzglyphe – ${fontId}`, () => {
      const problems: string[] = [];
      for (const [name, tex] of FORMULAS) {
        const l = layout(tex, fontId);
        if (l.mathErrors.length) problems.push(`${name}: ${l.mathErrors.join('; ')}`);
        const gs = glyphs(l);
        if (gs.length < 2) problems.push(`${name}: zu wenige Zeichen (${gs.length})`);
        if (gs.some((g) => g.glyphId === 0)) problems.push(`${name}: Ersatzglyphe`);
      }
      expect(problems).toEqual([]);
    });

  for (const fontId of FONTS)
    it(`Zeichen einer Formel überlappen nicht – ${fontId}`, () => {
      const problems: string[] = [];
      for (const [name, tex] of FORMULAS)
        for (const seed of [1, 2, 3]) {
          const w = worstOverlap(layout(tex, fontId, { seed }), isConnected(fontId));
          if (w.share > 0.08) problems.push(`${name} (seed ${seed}): ${(w.share * 100).toFixed(0)} % bei ${w.at}`);
        }
      expect(problems).toEqual([]);
    });
});

describe('Formelerkennung', () => {
  const PLAIN = 'Wir rechnen x^2 + 1 = 5 und dann a_1 + a_2.';
  it('erkennt Formeln im Fließtext, wenn die Erkennung an ist', () => {
    const l = layout(PLAIN, 'mynerve', { mathAuto: true });
    expect(l.detected.length).toBeGreaterThan(0);
  });
  it('lässt Fließtext unverändert, wenn die Erkennung aus ist', () => {
    const l = layout(PLAIN, 'mynerve', { mathAuto: false });
    expect(l.detected.length).toBe(0);
    const text = l.pages.flatMap((p) => p.lines.map((x) => x.text)).join(' ');
    expect(text).toContain('x^2');
  });
  it('setzt markierte Formeln auch bei ausgeschalteter Erkennung', () => {
    const l = layout('Formel: \\(x^2 + 1 = 5\\)', 'mynerve', { mathAuto: false });
    expect(l.mathErrors).toEqual([]);
    expect(glyphs(l).length).toBeGreaterThan(8);
  });
});

describe('Formeln auf Linien- und Karopapier', () => {
  const DOC = [
    'Aufgabe 1: Löse die Gleichung.',
    '\\[x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\\]',
    'Gleichungssystem:',
    '\\[\\begin{cases} 2x + y = 7 \\\\ x - y = 2 \\end{cases}\\]',
    'Vektor \\(\\vec{a} = \\begin{pmatrix} 1 \\\\ -2 \\\\ 3 \\end{pmatrix}\\) und Summe',
    '\\[\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\\]',
    '\\[\\int_0^1 x^2 \\, dx = \\frac{1}{3}\\]',
    'Ergebnis: \\(x = 3\\)',
  ].join('\n\n');

  for (const paperId of ['liniert8', 'kariert5', 'liniert7']) {
    it(`Zeilen überschneiden sich nicht – ${paperId}`, () => {
      const paper = PAPER_PRESETS.find((p) => p.id === paperId)!.values;
      for (const fontId of ['mynerve', 'schulschrift', 'hastig']) {
        if (!BUILTIN_FONTS.some((f) => f.id === fontId)) continue;
        const l = layout(DOC, fontId, { ...paper, paperPreset: paperId });
        expect(l.mathErrors).toEqual([]);
        const lines = l.pages[0].lines.filter((ln) => ln.words.length);
        const ink = lines.map((ln) => {
          const s = new Set<number>();
          for (const w of ln.words) for (const g of w.glyphs) for (const c of cells(l, g)) s.add(c);
          return s;
        });
        for (let i = 1; i < ink.length; i++) {
          let n = 0;
          for (const c of ink[i]) if (ink[i - 1].has(c)) n++;
          expect(n / Math.max(1, Math.min(ink[i].size, ink[i - 1].size)), `${fontId}: Zeile ${i} „${lines[i].text.slice(0, 30)}“`).toBeLessThan(0.01);
        }
      }
    });
  }

  it('fehlerhafte Formeln zerstören den Text nicht', () => {
    const l = layout('Vorher \\(\\frac{1}{\\) Mitte \\[x^{2\\] Nachher', 'mynerve');
    const text = l.pages.flatMap((p) => p.lines.map((x) => x.text)).join(' ');
    expect(text).toContain('Vorher');
    expect(text).toContain('Mitte');
    expect(text).toContain('Nachher');
    expect(glyphs(l).every((g) => g.glyphId !== 0)).toBe(true);
  });
});
