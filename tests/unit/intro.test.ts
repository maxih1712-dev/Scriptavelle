import { describe, expect, it } from 'vitest';
import { MONOGRAM_D, pathD, polyLen, toPts } from '../../src/intro/introGeo';
import { WORD } from '../../src/intro/introWord';
import { PEN_STROKES } from '../../src/intro/introPen';
import { FULL_TIMING, SHORT_TIMING } from '../../src/intro/CineIntro';

describe('Eröffnungsanimation', () => {
  it('Dauer: vollständig ≈ 7,9 s, Kurzfassung ≈ 3,5 s (je 35–45 % länger als 5,55 s / 2,55 s)', () => {
    expect(FULL_TIMING.end / 5.55).toBeGreaterThanOrEqual(1.35);
    expect(FULL_TIMING.end / 5.55).toBeLessThanOrEqual(1.45);
    expect(SHORT_TIMING.end / 2.55).toBeGreaterThanOrEqual(1.35);
    expect(SHORT_TIMING.end / 2.55).toBeLessThanOrEqual(1.45);
  });

  it('Genug Zeit: Monogramm ≥ 2 s, Schriftzug + Slogan stehen ≥ 1,5 s vor dem Übergang (vollständig)', () => {
    const t = FULL_TIMING;
    expect(t.monoOut - t.monoIn).toBeGreaterThanOrEqual(2);
    expect(t.out - (t.word + t.write)).toBeGreaterThanOrEqual(1.5);
    expect(t.out - (t.claim + t.claimGap + 0.8)).toBeGreaterThanOrEqual(0.8);
  });

  it('Reihenfolge: Monogramm → Schreiben → Slogan → Übergang', () => {
    for (const t of [FULL_TIMING, SHORT_TIMING]) {
      expect(t.monoIn).toBeLessThan(t.monoOut);
      expect(t.monoOut).toBeLessThan(t.word);
      expect(t.word + t.write).toBeLessThanOrEqual(t.claim + 0.1);
      expect(t.claim + t.claimGap).toBeLessThan(t.out);
      expect(t.out).toBeLessThan(t.end);
    }
  });

  it('Wortmarke und Schreibpfade passen zusammen', () => {
    expect(WORD.glyphs).toHaveLength('Scriptavelle'.length);
    expect(PEN_STROKES).toHaveLength(WORD.glyphs.length);
    for (const g of PEN_STROKES) for (const s of g) expect(polyLen(toPts(s.p))).toBeGreaterThan(0);
  });

  it('Pfad-Helfer', () => {
    expect(pathD([[0, 0], [10.04, 5]])).toBe('M0.0 0.0L10.0 5.0');
    expect(MONOGRAM_D.startsWith('M')).toBe(true);
  });
});
