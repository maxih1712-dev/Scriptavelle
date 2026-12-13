// Radierbare Handschrift (.goodnotes): Striche je Glyphe, Papier als Hintergrund,
// Archiv mit einem unabhängigen Leser geprüft.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS } from '../../src/engine/settings';
import type { DocumentLayout, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';
import { DrawnFont, type HandwritingSet } from '../../src/fonts/drawn';
import { glyphInk, layoutInk, type InkPage } from '../../src/export/gnInk';
import { appleLz4, GN_SCHEMA, GN_UNITS_PER_PT, pageAndNoteId, writeGoodnotes } from '../../src/export/gnNative';
import { buildPdf } from '../../src/render/pdf';
import { appleLz4 as readLz4, decodeArchive, decodeNotes, fields, get, records, str, strokePoints } from '../support/gnDecode';

const fonts = new Map<string, HandFont>();
let hb: Awaited<ReturnType<typeof loadHarfBuzz>>;

beforeAll(async () => {
  hb = await loadHarfBuzz();
});

function font(id: string): HandFont {
  let f = fonts.get(id);
  if (!f) {
    const file = { mynerve: 'Mynerve.ttf', schulschrift: 'PlaywriteDEVA.ttf', alltag: 'Caveat.ttf', druckschrift: 'PatrickHand.ttf' }[id]!;
    const buf = readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url));
    f = new HandFont(hb, id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    fonts.set(id, f);
  }
  return f;
}

const layoutFor = (text: string, patch: Partial<Settings> = {}): DocumentLayout => {
  const id = patch.fontId ?? DEFAULT_SETTINGS.fontId;
  const f = font(id);
  const profile = BUILTIN_FONTS.find((b) => b.id === id)!.profile;
  return layoutDocument(text, { ...DEFAULT_SETTINGS, ...patch }, { main: f, profile, fallback: f });
};

let counter = 0;
const fixedId = () => `00000000-0000-4000-8000-${(++counter).toString(16).toUpperCase().padStart(12, '0')}`;

const DEBUG = process.env.GN_DEBUG_DIR;
function debugSvg(name: string, layout: DocumentLayout, ink: InkPage) {
  if (!DEBUG) return;
  if (!existsSync(DEBUG)) mkdirSync(DEBUG, { recursive: true });
  const glyphPaths: string[] = [];
  for (const line of layout.pages[0].lines)
    for (const w of line.words)
      for (const g of w.glyphs) {
        const o = layout.glyphs.outline(g);
        const d = o.cmds.map((c) => (c.t === 'Z' ? 'Z' : `${c.t}${c.v.map((v) => v.toFixed(1)).join(' ')}`)).join('');
        glyphPaths.push(`<path transform="matrix(${g.m.join(' ')})" d="${d}" fill="#f2b8b8"/>`);
      }
  const strokes = ink.strokes.map((s, i) => {
    const pts = [];
    for (let k = 0; k + 1 < s.pts.length; k += 2) pts.push(`${s.pts[k].toFixed(2)},${s.pts[k + 1].toFixed(2)}`);
    const hue = (i * 67) % 360;
    return `<polyline points="${pts.join(' ')}" fill="none" stroke="hsla(${hue},70%,35%,0.75)" stroke-width="${s.width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  writeFileSync(`${DEBUG}/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ink.width} ${ink.height}" width="${ink.width * 2}" height="${ink.height * 2}"><rect width="100%" height="100%" fill="#fff"/>${glyphPaths.join('')}${strokes.join('')}</svg>`);
}

const glyphsOf = (l: DocumentLayout) => l.pages[0].lines.flatMap((ln) => ln.words.flatMap((w) => w.glyphs));

describe('Radierbare Handschrift – Striche', () => {
  it('„Hallo“: jede Glyphe hat eigene Striche, beide l getrennt', () => {
    const l = layoutFor('Hallo');
    const gs = glyphsOf(l);
    expect(gs.length).toBe(5);
    const per = gs.map((g) => glyphInk(l, g));
    for (const strokes of per) {
      expect(strokes.length).toBeGreaterThan(0);
      for (const s of strokes) {
        expect(s.pts.length).toBeGreaterThanOrEqual(4);
        expect(s.width).toBeGreaterThan(0.2);
        expect(s.width).toBeLessThan(4);
      }
    }
    // Jeder Strich liegt innerhalb (bzw. am Rand) seiner eigenen Glyphe
    const box = (g: (typeof gs)[number]) => {
      const [x0, y0, x1, y1] = l.glyphs.outline(g).bbox;
      const xs: number[] = [], ys: number[] = [];
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
        xs.push(g.m[0] * x + g.m[2] * y + g.m[4]);
        ys.push(g.m[1] * x + g.m[3] * y + g.m[5]);
      }
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    per.forEach((strokes, i) => {
      const [x0, y0, x1, y1] = box(gs[i]);
      for (const s of strokes)
        for (let k = 0; k + 1 < s.pts.length; k += 2) {
          expect(s.pts[k]).toBeGreaterThanOrEqual(x0 - 0.5);
          expect(s.pts[k]).toBeLessThanOrEqual(x1 + 0.5);
          expect(s.pts[k + 1]).toBeGreaterThanOrEqual(y0 - 0.5);
          expect(s.pts[k + 1]).toBeLessThanOrEqual(y1 + 0.5);
        }
    });
    // Die beiden l teilen keinen Strich (unterschiedliche Positionen)
    const [l1, l2] = [per[2], per[3]];
    const xsOf = (ss: typeof l1) => ss.flatMap((s) => s.pts.filter((_, k) => k % 2 === 0));
    expect(Math.max(...xsOf(l1))).toBeLessThan(Math.min(...xsOf(l2)) + 0.5);
    debugSvg('hallo-mynerve', l, layoutInk(l)[0]);
  });

  it('deckt die Schrift ab: Striche treffen die Glyphenumrisse (mehrere Schriften)', () => {
    for (const fontId of ['mynerve', 'schulschrift', 'alltag', 'druckschrift']) {
      const l = layoutFor('Hallo Welt, 1 + 2 = 3. Äpfel & Birnen!', { fontId });
      const ink = layoutInk(l)[0];
      debugSvg(`mix-${fontId}`, l, ink);
      const total = ink.strokes.reduce((s, x) => s + x.pts.length / 2, 0);
      expect(total).toBeGreaterThan(50);
      expect(ink.strokes.length).toBeGreaterThan(glyphsOf(l).length * 0.8);
    }
  });

  it('nutzt vorhandene Stiftpfade selbst gezeichneter Handschrift', () => {
    const set: HandwritingSet = {
      id: 'test-hand',
      name: 'Test',
      thickness: 60,
      createdAt: 1,
      updatedAt: 1,
      glyphs: [
        { ch: 'l', variant: 0, strokes: [{ pts: [100, 0, 0.5, 110, 360, 0.5, 120, 720, 0.5] }] },
        { ch: 'o', variant: 0, strokes: [{ pts: [250, 0, 0.5, 400, 0, 0.5, 400, 400, 0.5, 250, 400, 0.5, 250, 0, 0.5] }] },
      ],
    };
    const drawn = new DrawnFont(set);
    const profile = BUILTIN_FONTS[0].profile;
    const l = layoutDocument('lol', { ...DEFAULT_SETTINGS, fontId: 'test-hand' }, { main: drawn as never, profile, fallback: font('mynerve') });
    const gs = glyphsOf(l);
    expect(gs.length).toBe(3);
    for (const g of gs) {
      const pen = l.glyphs.pen?.(g);
      expect(pen?.length).toBe(1);
      const ink = glyphInk(l, g);
      expect(ink.length).toBe(1);
      // genau die gezeichneten Punkte (3 beim l, 5 beim o), nicht nachgezeichnet
      expect(ink[0].pts.length / 2).toBe(g === gs[1] ? 5 : 3);
    }
  });
});

describe('Radierbare Handschrift – .goodnotes-Archiv', () => {
  const build = (text: string, patch: Partial<Settings> = {}) => {
    const l = layoutFor(text, patch);
    counter = 0;
    return { l, ink: layoutInk(l), bytes: (paper: Uint8Array) => writeGoodnotes({ title: 'Radierer-Test', pages: layoutInk(l).map((ink) => ({ ink, paperPdf: paper })), newId: fixedId }) };
  };

  it('hat den beobachteten Aufbau (Schema 24, Indizes, Ereignisse)', async () => {
    const { l, ink, bytes } = build('Hallo');
    const paperOnly = { ...l, pages: l.pages.map((p) => ({ ...p, lines: [] })) };
    const pdf = await buildPdf(paperOnly, { pages: [0] });
    const zip = bytes(pdf);
    const a = decodeArchive(zip);
    expect(a.schema).toBe(GN_SCHEMA);
    expect(Object.keys(a.files).sort()).toEqual(
      ['attachments/' + a.attachments[0].id, 'document.info.pb', 'index.attachments.pb', 'index.events.pb', 'index.notes.pb', 'index.search.pb', 'notes/' + a.notes[0].id, 'schema.pb'].sort(),
    );
    // Papier als PDF-Anhang, nicht als Strich
    expect(str(a.files[a.attachments[0].path].subarray(0, 5))).toBe('%PDF-');
    // Ereignisse: Dokument (30), Anhang (6), Vorlage (2), Seite (54)
    const tags = a.events.map((fs) => fs.find((f) => f.n !== 1)!.n);
    expect(tags).toEqual([30, 6, 2, 54]);
    const template = fields(get(a.events[2], 2) as Uint8Array);
    const size = fields(get(template, 8) as Uint8Array);
    // Seite in Goodnotes-Einheiten (132/Zoll), Papier-PDF in pt (72/Zoll): wie in echten Dateien 11/6
    expect(GN_UNITS_PER_PT).toBe(11 / 6);
    expect(size.map((f) => f.v)).toEqual([Math.fround(l.paper.width * GN_UNITS_PER_PT), Math.fround(l.paper.height * GN_UNITS_PER_PT)]);
    expect(str(get(template, 4))).toBe(a.attachments[0].id);
    // Seite ↔ Notizstrom: gerade/ungerade Kennung
    const page = fields(get(a.events[3], 54) as Uint8Array);
    const pageId = str(get(page, 2));
    expect(pageAndNoteId(pageId)[1]).toBe(a.notes[0].id);
    expect(parseInt(pageId.slice(-1), 16) % 2).toBe(0);
    // Striche: so viele wie gewonnen, Koordinaten exakt (float32)
    const strokes = decodeNotes(a.files[a.notes[0].path]);
    expect(strokes.length).toBe(ink[0].strokes.length);
    strokes.forEach((s, i) => {
      expect(s.format).toBe('vuA(v)A(S(uu))A(S(uuuu))vA(f)');
      expect(s.type).toBe(2);
      expect(s.width).toBeCloseTo(ink[0].strokes[i].width * GN_UNITS_PER_PT, 4);
      const src = ink[0].strokes[i].pts;
      const got = strokePoints(s);
      expect(got.length).toBe(src.length / 2);
      got.forEach(([x, y], k) => {
        expect(x).toBeCloseTo(src[2 * k] * GN_UNITS_PER_PT, 3);
        expect(y).toBeCloseTo(src[2 * k + 1] * GN_UNITS_PER_PT, 3);
      });
      expect(s.rgba[3]).toBe(1);
    });
    // jede Strich-ID nur einmal
    expect(new Set(strokes.map((s) => s.id)).size).toBe(strokes.length);
  });

  it('ist mit festen Kennungen reproduzierbar, mit Zufallskennungen ein neues Dokument', async () => {
    const { l } = build('Hallo');
    const pdf = await buildPdf({ ...l, pages: l.pages.map((p) => ({ ...p, lines: [] })) }, { pages: [0] });
    const pages = layoutInk(l).map((ink) => ({ ink, paperPdf: pdf }));
    counter = 0;
    const a = writeGoodnotes({ title: 'x', pages, newId: fixedId });
    counter = 0;
    const b = writeGoodnotes({ title: 'x', pages, newId: fixedId });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const r1 = decodeArchive(writeGoodnotes({ title: 'x', pages }));
    const r2 = decodeArchive(writeGoodnotes({ title: 'x', pages }));
    expect(r1.notes[0].id).not.toBe(r2.notes[0].id);
  });

  it('mehrseitig: je Seite ein Notizstrom und ein Papieranhang', async () => {
    const { l } = build('Wort '.repeat(500));
    expect(l.pages.length).toBeGreaterThan(1);
    const pdf = await buildPdf({ ...l, pages: l.pages.map((p) => ({ ...p, lines: [] })) }, { pages: [0] });
    counter = 0;
    const zip = writeGoodnotes({ title: 'mehr', pages: layoutInk(l).map((ink) => ({ ink, paperPdf: pdf })), newId: fixedId });
    const a = decodeArchive(zip);
    expect(a.notes.length).toBe(l.pages.length);
    expect(a.attachments.length).toBe(l.pages.length);
    expect(a.events.filter((fs) => fs.some((f) => f.n === 54)).length).toBe(l.pages.length);
    for (const n of a.notes) expect(decodeNotes(a.files[n.path]).length).toBeGreaterThan(10);
  });

  it('LZ4-Rahmen ist für einen vollständigen Decoder lesbar (auch > 64 KiB)', () => {
    for (const n of [0, 1, 14, 15, 16, 269, 270, 271, 70000]) {
      const data = Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 255);
      expect(Buffer.from(readLz4(appleLz4(data))).equals(Buffer.from(data))).toBe(true);
    }
  });

  it('der Leser versteht eine echte Goodnotes-Datei (Gegenprobe, falls vorhanden)', async () => {
    const sample = process.env.GN_SAMPLE;
    if (!sample || !existsSync(sample)) return;
    const a = decodeArchive(new Uint8Array(readFileSync(sample)));
    const strokes = a.notes.flatMap((n) => decodeNotes(a.files[n.path], true));
    expect(strokes.some((s) => s.format === 'vuA(v)A(S(uu))A(S(uuuu))vA(f)' && s.segs.length > 5)).toBe(true);
    expect(records(a.files['index.notes.pb']).length).toBeGreaterThan(0);
    // Seitengröße der Vorlage zu PDF-Größe des Papiers: 11/6 (Goodnotes-Einheiten je pt)
    const { PDFDocument } = await import('pdf-lib');
    let checked = 0;
    for (const ev of a.events) {
      const t = get(ev, 2);
      if (!(t instanceof Uint8Array)) continue;
      let tf: ReturnType<typeof fields>;
      try {
        tf = fields(t);
      } catch {
        continue; // Feld 2 ist hier keine Vorlage
      }
      const att = get(tf, 4), size = get(tf, 8);
      if (!(att instanceof Uint8Array) || !(size instanceof Uint8Array)) continue;
      const path = a.attachments.find((x) => x.id === str(att))?.path;
      if (!path) continue;
      if (str(a.files[path].subarray(0, 5)) !== '%PDF-') continue;
      checked++;
      const pdf = await PDFDocument.load(a.files[path]);
      const { width, height } = pdf.getPage(0).getSize();
      const [w, h] = fields(size).map((f) => f.v as number);
      expect(w / width).toBeCloseTo(GN_UNITS_PER_PT, 3);
      expect(h / height).toBeCloseTo(GN_UNITS_PER_PT, 3);
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('„Für Goodnotes teilen“ – Standardformat', async () => {
  const { effectiveGnFormat, getLastGnFormat, gnFormatLabel } = await import('../../src/export/goodnotes');
  it('ist ohne gespeicherte Wahl die radierbare .goodnotes-Datei', () => {
    expect(getLastGnFormat()).toBe('native');
    expect(gnFormatLabel('native')).toBe('Radierbar');
  });
  it('wendet Einzelseiten-Formate nie auf mehrseitige Dokumente an', () => {
    expect(effectiveGnFormat('native', 14)).toBe('native');
    expect(effectiveGnFormat('page-img', 3)).toBe('native');
    expect(effectiveGnFormat('transparent', 2)).toBe('native');
    expect(effectiveGnFormat('doc', 3)).toBe('doc');
    expect(effectiveGnFormat('page-pdf', 1)).toBe('page-pdf');
  });
});
