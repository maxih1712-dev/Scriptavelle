// Handschrift 2.0: Schreibtempo, Druck, benannte Voreinstellungen, Seed und
// Glyphenprüfung aller mitgelieferten Schriften (echtes HarfBuzz, echte Schriftdateien).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS, HAND_PRESETS, migrateSettings } from '../../src/engine/settings';
import type { DocumentLayout, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';

type HB = Awaited<ReturnType<typeof loadHarfBuzz>>;
let hb: HB;
let font: HandFont;
const profile = BUILTIN_FONTS.find((f) => f.id === 'mynerve')!.profile;
const TEXT = 'Heute im Unterricht: Die Photosynthese wandelt Licht in chemische Energie um. Wir notieren Ergebnisse und Fragen.';

const load = (file: string, id: string) => {
  const buf = readFileSync(new URL(`../../public/fonts/${file}`, import.meta.url));
  return new HandFont(hb, id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};

beforeAll(async () => {
  hb = await loadHarfBuzz();
  font = load('Mynerve.ttf', 'mynerve');
});

const layout = (patch: Partial<Settings> = {}, text = TEXT): DocumentLayout =>
  layoutDocument(text, { ...DEFAULT_SETTINGS, ...patch }, { main: font, profile, fallback: font });
const glyphs = (l: DocumentLayout) => l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words.flatMap((w) => w.glyphs)));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
/** mittlere Helligkeit der Tinte (0 = schwarz, 1 = weiß) */
const lightness = (l: DocumentLayout) => mean(glyphs(l).map((g) => (g.color[0] + g.color[1] + g.color[2]) / 3));
/** mittlere Scherung (Neigung) der Glyphen */
const shearOf = (l: DocumentLayout) => mean(glyphs(l).map((g) => g.m[2] / Math.max(1e-6, Math.abs(g.m[3]))));

describe('Schreibtempo und Druck', () => {
  it('mehr Druck → kräftigere und dunklere Striche', () => {
    const light = layout({ seed: 4, pressure: 0 });
    const firm = layout({ seed: 4, pressure: 100 });
    expect(mean(glyphs(firm).map((g) => g.sw))).toBeGreaterThan(mean(glyphs(light).map((g) => g.sw)));
    expect(lightness(firm)).toBeLessThan(lightness(light));
  });

  it('schneller geschrieben → heller und stärker geneigt, Text bleibt vollständig', () => {
    const slow = layout({ seed: 4, speed: 0 });
    const fast = layout({ seed: 4, speed: 100 });
    expect(lightness(fast)).toBeGreaterThan(lightness(slow));
    // Glyphen-Matrix: y wird gespiegelt, daher Vorzeichen über |d| normiert; schneller = andere Richtung als langsam
    expect(Math.abs(shearOf(fast) - shearOf(slow))).toBeGreaterThan(0.02);
    const words = (l: DocumentLayout) => l.pages.flatMap((p) => p.lines.flatMap((x) => x.words.map((w) => w.text)));
    expect(words(fast)).toEqual(words(slow));
  });

  it('Tempo 50 und Druck 50 ändern das bisherige Schriftbild nicht', () => {
    const base = layout({ seed: 9 });
    const explicit = layout({ seed: 9, speed: 50, pressure: 50 });
    expect(JSON.stringify(glyphs(explicit))).toBe(JSON.stringify(glyphs(base)));
  });

  it('alte Dokumente ohne Tempo/Druck erhalten 50/50; Werte werden begrenzt', () => {
    const old = migrateSettings({ naturalness: 30, handPreset: 'mitschrift' });
    expect(old.speed).toBe(50);
    expect(old.pressure).toBe(50);
    expect(old.handPreset).toBe('eigen');
    const wild = migrateSettings({ speed: 999, pressure: -5, seed: 1e12 });
    expect(wild.speed).toBe(100);
    expect(wild.pressure).toBe(0);
    expect(wild.seed).toBe(999999);
  });
});

describe('Benannte Voreinstellungen', () => {
  const NAMES = [
    'Saubere iPad-Mitschrift',
    'Normaler Schultag',
    'Schnelle Unterrichtsnotizen',
    'Hektische Mitschrift',
    'Kleine kompakte Handschrift',
    'Lockere Schülerhandschrift',
    'Ordentliche Mathematik',
    'Persönliche Notizen',
  ];

  it('enthält genau die acht geforderten Presets', () => {
    expect(HAND_PRESETS.map((p) => p.label)).toEqual(NAMES);
    expect(new Set(HAND_PRESETS.map((p) => p.id)).size).toBe(8);
  });

  it('„Normaler Schultag“ entspricht den Standardwerten', () => {
    const p = HAND_PRESETS.find((x) => x.id === DEFAULT_SETTINGS.handPreset)!;
    expect(p.label).toBe('Normaler Schultag');
    for (const [k, v] of Object.entries(p.values)) expect(DEFAULT_SETTINGS[k as keyof Settings]).toBe(v);
  });

  it('jedes Preset setzt den ganzen Text lesbar innerhalb des Blatts und bleibt reproduzierbar', () => {
    for (const p of HAND_PRESETS) {
      const l = layout({ ...p.values, seed: 11 });
      const words = l.pages.flatMap((pg) => pg.lines.flatMap((x) => x.words));
      expect(words.map((w) => w.text).join(' ')).toBe(TEXT);
      const gs = glyphs(l);
      expect(gs.every((g) => g.glyphId !== 0)).toBe(true);
      for (const w of words) {
        expect(w.x0).toBeGreaterThanOrEqual(l.paper.textLeft - 1);
        expect(w.x1).toBeLessThanOrEqual(l.paper.textRight + 6);
      }
      expect(JSON.stringify(glyphs(layout({ ...p.values, seed: 11 })))).toBe(JSON.stringify(gs));
    }
  });

  it('in keinem Preset und bei keinem Tempo berühren sich Wörter einer Zeile', () => {
    const long = `${TEXT} Licht, Wasser, CO2 – die nächste Stunde.`;
    // Presets: deutliche Lücke (pt); Extremwerte der Regler: niemals überlappend
    const variants: [Partial<Settings>, number][] = [
      ...HAND_PRESETS.map((p): [Partial<Settings>, number] => [p.values, 1.8]),
      [{ speed: 100, wordSpacing: 50, letterSpacing: -60 }, 0.5],
      [{ speed: 100, naturalness: 100 }, 1.8],
    ];
    for (const [v, min] of variants)
      for (const seed of [1, 2, 3, 4, 5]) {
        const l = layout({ ...v, seed }, long);
        for (const pg of l.pages)
          for (const ln of pg.lines)
            for (let i = 1; i < ln.words.length; i++) {
              const gap = ln.words[i].x0 - ln.words[i - 1].x1;
              expect(gap, `${JSON.stringify(v)} seed ${seed}: „${ln.words[i - 1].text} ${ln.words[i].text}“`).toBeGreaterThan(min);
            }
      }
  });

  it('Presets unterscheiden sich sichtbar (Hektisch heller und unruhiger als Sauber)', () => {
    const clean = layout({ ...HAND_PRESETS[0].values, seed: 3 });
    const hectic = layout({ ...HAND_PRESETS[3].values, seed: 3 });
    expect(lightness(hectic)).toBeGreaterThan(lightness(clean));
    const spread = (l: DocumentLayout) => {
      const ln = l.pages[0].lines[0];
      return Math.max(...ln.words.flatMap((w) => w.glyphs.map((g) => Math.abs(g.m[5] - ln.baseline))));
    };
    expect(spread(hectic)).toBeGreaterThan(spread(clean));
  });

  it('kompakte Handschrift braucht weniger Zeilen als die lockere', () => {
    const long = `${TEXT} `.repeat(4).trim();
    const lines = (l: DocumentLayout) => l.pages.reduce((n, p) => n + p.lines.length, 0);
    const compact = layout({ ...HAND_PRESETS.find((p) => p.id === 'kompakt')!.values, seed: 2 }, long);
    const loose = layout({ ...HAND_PRESETS.find((p) => p.id === 'locker')!.values, seed: 2 }, long);
    expect(lines(compact)).toBeLessThan(lines(loose));
  });
});

describe('Glyphenprüfung aller mitgelieferten Schriften', () => {
  const REQUIRED = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;!?()-+=/';
  const GERMAN = 'äöüÄÖÜß';
  const fonts = BUILTIN_FONTS.filter((f) => !f.hidden);

  it('jede sichtbare Schrift hat Buchstaben, Ziffern und Satzzeichen', () => {
    const problems: string[] = [];
    for (const def of fonts) {
      const f = load(def.file, def.id);
      const missing = Array.from(REQUIRED).filter((c) => !f.has(c));
      if (missing.length) problems.push(`${def.id}: ${missing.join('')}`);
    }
    expect(problems).toEqual([]);
  });

  it('deutsche Sonderzeichen werden in jeder Schrift ohne Ersatzglyphe gesetzt', () => {
    const problems: string[] = [];
    for (const def of fonts) {
      const f = load(def.file, def.id);
      const l = layoutDocument(`Grüße aus Köln: Äpfel, Öl, Übung, Maß ${GERMAN}`, { ...DEFAULT_SETTINGS, fontId: def.id }, { main: f, profile: def.profile, fallback: font });
      const gs = glyphs(l);
      if (!gs.length || gs.some((g) => g.glyphId === 0)) problems.push(def.id);
      // Wörter vollständig
      const text = l.pages.flatMap((p) => p.lines.map((x) => x.text)).join(' ');
      if (!text.includes('Grüße') || !text.includes('Maß')) problems.push(`${def.id} (Text)`);
    }
    expect(problems).toEqual([]);
  });
});
