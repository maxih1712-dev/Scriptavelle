// Handschrift-Engine mit echtem HarfBuzz und echter Schriftdatei:
// gleicher Seed → identisches Schriftbild, anderer Seed → anderes; Text bleibt vollständig.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS } from '../../src/engine/settings';
import type { DocumentLayout, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';
import { buildPdf } from '../../src/render/pdf';

let font: HandFont;
const profile = BUILTIN_FONTS.find((f) => f.id === 'mynerve')!.profile;
const TEXT = '# Überschrift\n\nDer schnelle braune Fuchs springt über den faulen Hund.\n\nFormel: \\(x^2 + 1 = 5\\)';

beforeAll(async () => {
  const hb = await loadHarfBuzz();
  const buf = readFileSync(new URL('../../public/fonts/Mynerve.ttf', import.meta.url));
  font = new HandFont(hb, 'mynerve', buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
});

const layout = (patch: Partial<Settings> = {}, text = TEXT): DocumentLayout =>
  layoutDocument(text, { ...DEFAULT_SETTINGS, ...patch }, { main: font, profile, fallback: font });

const glyphs = (l: DocumentLayout) => l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words.flatMap((w) => w.glyphs)));

describe('Handschrift-Engine', () => {
  it('ist mit gleichem Seed exakt reproduzierbar', () => {
    const a = glyphs(layout({ seed: 42 }));
    const b = glyphs(layout({ seed: 42 }));
    expect(a.length).toBeGreaterThan(40);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('variiert mit anderem Seed', () => {
    const a = glyphs(layout({ seed: 1 }));
    const b = glyphs(layout({ seed: 2 }));
    expect(a.length).toBe(b.length);
    expect(JSON.stringify(a.map((g) => g.m))).not.toBe(JSON.stringify(b.map((g) => g.m)));
  });

  it('setzt jeden sichtbaren Buchstaben (Lesbarkeit: nichts geht verloren)', () => {
    const plain = 'Lesbarkeit zuerst und kein Zeichen fehlt';
    const l = layout({ seed: 7 }, plain);
    const words = l.pages.flatMap((p) => p.lines.flatMap((x) => x.words));
    // verbundene Schriften fassen Buchstabenpaare zu Ligaturen zusammen – aber kein Wort fehlt
    expect(words.map((w) => w.text)).toEqual(plain.split(' '));
    for (const w of words) expect(w.glyphs.length).toBeGreaterThanOrEqual(Math.ceil(w.text.length / 2));
    // keine Ersatzglyphe („Tofu“)
    expect(glyphs(l).every((g) => g.glyphId !== 0)).toBe(true);
    expect(l.pages.flatMap((p) => p.lines.map((x) => x.text)).join(' ').replace(/\s+/g, ' ').trim()).toBe(plain);
  });

  it('hält Glyphen innerhalb der Seite', () => {
    const l = layout({ seed: 3 }, 'Wort '.repeat(400));
    expect(l.pages.length).toBeGreaterThan(1);
    for (const p of l.pages)
      for (const ln of p.lines) {
        expect(ln.baseline).toBeGreaterThan(0);
        expect(ln.baseline).toBeLessThan(l.paper.height);
      }
  });

  it('Unregelmäßigkeit 0 ergibt gleichmäßigere Zeilen als hohe Unregelmäßigkeit', () => {
    const spread = (l: DocumentLayout) => {
      const ys = glyphs(l).map((g) => g.m[5]);
      const first = l.pages[0].lines[0].baseline;
      return Math.max(...ys.slice(0, 20).map((y) => Math.abs(y - first)));
    };
    const calm = spread(layout({ seed: 5, irregularity: 0 }, 'gleichmäßig geschriebene Zeile hier'));
    const wild = spread(layout({ seed: 5, irregularity: 100 }, 'gleichmäßig geschriebene Zeile hier'));
    expect(wild).toBeGreaterThanOrEqual(calm);
  });

  it('unterstützt A3, A4, A5, A6 und US Letter (hoch und quer)', async () => {
    const { PAGE_FORMATS } = await import('../../src/engine/paper');
    for (const [fmt, { mm }] of Object.entries(PAGE_FORMATS)) {
      const l = layout({ format: fmt as Settings['format'], seed: 1 }, 'Formattest');
      expect(l.paper.width / (72 / 25.4)).toBeCloseTo(mm[0], 0);
      expect(l.paper.height / (72 / 25.4)).toBeCloseTo(mm[1], 0);
      expect(glyphs(l).length).toBeGreaterThan(5);
      const q = layout({ format: fmt as Settings['format'], orientation: 'landscape' }, 'quer');
      expect(q.paper.width).toBeGreaterThan(q.paper.height);
    }
  });

  it('erzeugt ein gültiges Vektor-PDF mit einer Seite je Blatt', async () => {
    const l = layout({ seed: 9 }, 'Seite '.repeat(500));
    const bytes = await buildPdf(l);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(l.pages.length);
  });
});
