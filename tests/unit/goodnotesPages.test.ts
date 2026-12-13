// @vitest-environment jsdom
// 2.3: Seitenauswahl, Papieroptionen, Dateinamen, Fortschritt und Abbruch der radierbaren .goodnotes-Datei.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS } from '../../src/engine/settings';
import type { DocumentLayout, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';
import { layoutInk } from '../../src/export/gnInk';
import { GN_UNITS_PER_PT } from '../../src/export/gnNative';
import { decodeArchive, decodeNotes, strokePoints } from '../support/gnDecode';

let font: HandFont;
beforeAll(async () => {
  const hb = await loadHarfBuzz();
  const buf = readFileSync(`${process.cwd()}/public/fonts/Mynerve.ttf`);
  font = new HandFont(hb, 'mynerve', buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
});
const layoutFor = (text: string, patch: Partial<Settings> = {}): DocumentLayout =>
  layoutDocument(text, { ...DEFAULT_SETTINGS, ...patch, fontId: 'mynerve' }, { main: font, profile: BUILTIN_FONTS.find((b) => b.id === 'mynerve')!.profile, fallback: font });

describe('2.3: Seitenauswahl, Papier, Dateiname', async () => {
  const { checkPageList, parsePageList } = await import('../../src/export/exporters');
  const { gnFileBase, compactPages } = await import('../../src/export/goodnotes');
  it('versteht „1–3, 5, 8“ und „1-3, 5, 8“ gleich und wie der bestehende Parser', () => {
    for (const t of ['1–3, 5, 8', '1-3, 5, 8', '1 - 3,5;8', '1 – 3 5 8']) {
      expect(checkPageList(t, 10)).toEqual({ pages: [0, 1, 2, 4, 7] });
      expect(parsePageList(t, 10)).toEqual([0, 1, 2, 4, 7]);
    }
  });
  it('meldet leere, ungültige, doppelte und fehlende Seiten', () => {
    expect(checkPageList('  ', 5).error).toMatch(/mindestens eine Seite/);
    expect(checkPageList('2, x', 5).error).toMatch(/„x“ ist keine Seitenangabe/);
    expect(checkPageList('2, 7', 5).error).toMatch(/hat 5 Seiten – Seite 7 gibt es nicht/);
    expect(checkPageList('0', 5).error).toMatch(/Seite 0 gibt es nicht/);
    const d = checkPageList('4, 2, 4', 5);
    expect(d.pages).toEqual([1, 3]);
    expect(d.note).toMatch(/Seite 4 doppelt/);
  });
  it('benennt Dateien nachvollziehbar, der Seitenzusatz bleibt erhalten', () => {
    expect(gnFileBase('Biologie – Zellatmung', [0, 1, 2], 3)).toBe('Biologie – Zellatmung');
    expect(gnFileBase('Mathematik – Logarithmen', [2], 5)).toBe('Mathematik – Logarithmen – Seite 3');
    expect(gnFileBase('Test', [1, 3], 5)).toBe('Test – Seiten 2, 4');
    expect(compactPages([0, 1, 2, 4, 7, 8])).toBe('1–3, 5, 8, 9');
    const long = gnFileBase('A'.repeat(80), [2], 5);
    expect(long.endsWith(' – Seite 3')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(56);
  });
});

describe('2.3: Auswahl von Seiten in der nativen Datei', () => {
  it('enthält genau die gewählten Seiten in Reihenfolge, mit Papier, Maßstab und Fortschritt', async () => {
    const { buildGnNative } = await import('../../src/export/goodnotes');
    const filler = Array.from({ length: 120 }, (_, i) => `Zeile ${i + 1} mit etwas Text.`).join('\n');
    const full = layoutFor(filler, { pattern: 'grid' });
    expect(full.pages.length).toBeGreaterThanOrEqual(5);
    const l = { ...full, pages: full.pages.slice(0, 5) };
    const prog: string[] = [];
    const file = await buildGnNative(l, 'Mehrseitig-Test', [1, 3], { onProgress: (d, t) => prog.push(`${d}/${t}`) });
    expect(prog).toEqual(['0/2', '1/2', '2/2']);
    expect(file.name).toBe('Mehrseitig-Test - Seiten 2, 4.goodnotes');
    const a = decodeArchive(new Uint8Array(await file.arrayBuffer()));
    expect(a.notes.length).toBe(2);
    expect(a.attachments.length).toBe(2);
    // Strichdaten je Seite entsprechen genau den Seiten 2 und 4
    const ink = layoutInk(l, [1, 3]);
    a.notes.forEach((n, k) => {
      const got = decodeNotes(a.files[n.path]);
      expect(got.length).toBe(ink[k].strokes.filter((s) => s.pts.length >= 2).length);
      const [x, y] = strokePoints(got[0])[0];
      expect(x).toBeCloseTo(ink[k].strokes[0].pts[0] * GN_UNITS_PER_PT, 2);
      expect(y).toBeCloseTo(ink[k].strokes[0].pts[1] * GN_UNITS_PER_PT, 2);
    });
  });
  it('bricht ohne Datei ab', async () => {
    const { buildGnNative } = await import('../../src/export/goodnotes');
    const l = layoutFor('Hallo');
    const ac = new AbortController();
    ac.abort();
    await expect(buildGnNative(l, 'x', undefined, { signal: ac.signal })).rejects.toThrow(/Abgebrochen/);
  });
  it('Papier: weiß und ohne Lineatur ändern nur den Hintergrund, nicht das Dokument', async () => {
    const { gnPaperVariant } = await import('../../src/export/goodnotes');
    const l = layoutFor('Hallo', { paperColor: '#fdf6e3', pattern: 'lined' });
    const white = gnPaperVariant(l, 'white');
    const plain = gnPaperVariant(l, 'plain');
    expect(white.paper.background).toEqual([1, 1, 1]);
    expect(white.paper.rules).toBe(l.paper.rules);
    expect(plain.paper.rules).toEqual([]);
    expect(plain.paper.background).toEqual(l.paper.background);
    expect(l.paper.rules.length).toBeGreaterThan(0);
    expect(gnPaperVariant(l, 'original')).toBe(l);
  });
});
