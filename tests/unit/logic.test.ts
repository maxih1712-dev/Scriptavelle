// @vitest-environment jsdom
// Reine Logik ohne Browser: Zufall, Funktionsterme, Grafikbeschreibung, Formel-Parser,
// Entzerrung, Seitenauswahl, Titel, Einstellungen und Sync-Entscheidungen.
import { describe, expect, it } from 'vitest';
import { hashString, Rng } from '../../src/engine/rng';
import { normalizeTerm, parseNumber, parseTerm } from '../../src/figures/expr';
import { parseFigure } from '../../src/figures/spec';
import { chemToTex, parseTex } from '../../src/math/tex';
import { parseText, plainToTex } from '../../src/engine/parse';
import { homography } from '../../src/handwriting/scan';
import { parsePageList } from '../../src/export/exporters';
import { titleFromText } from '../../src/data/docs';
import { DEFAULT_PREFS, sanitizePrefs, type Prefs } from '../../src/data/prefs';
import { decideRemote, mergePrefs } from '../../src/backend/sync';

describe('Zufall (Seed)', () => {
  it('liefert für denselben Seed dieselbe Folge', () => {
    const a = new Rng(123), b = new Rng(123);
    const sa = Array.from({ length: 50 }, () => a.next());
    expect(sa).toEqual(Array.from({ length: 50 }, () => b.next()));
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it('gauss bleibt in ±2.5 und ist grob zentriert', () => {
    const r = new Rng(9);
    const xs = Array.from({ length: 4000 }, () => r.gauss());
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(2.5);
    expect(Math.abs(xs.reduce((s, x) => s + x, 0) / xs.length)).toBeLessThan(0.1);
  });
  it('hashString ist stabil und streut', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
  });
});

describe('Funktionsterme', () => {
  const f = (s: string, x: number) => parseTerm(s)(x);
  it('rechnet Grundformen', () => {
    expect(f('x^2', 3)).toBe(9);
    expect(f('2x+1', 4)).toBe(9);
    expect(f('0,5x - 1', 4)).toBeCloseTo(1);
    expect(f('sin(x)', Math.PI / 2)).toBeCloseTo(1);
    expect(f('sqrt(x)', 16)).toBe(4);
    expect(f('\\frac{1}{2}x^2', 2)).toBeCloseTo(2);
    expect(f('2^x', 3)).toBe(8);
    expect(f('-x^2', 3)).toBe(-9);
  });
  it('versteht Schreibweisen aus Schule und ChatGPT', () => {
    expect(normalizeTerm('x² · 3')).toBe('x^2 * 3');
    expect(f('x²', 5)).toBe(25);
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('2π')).toBeCloseTo(2 * Math.PI);
    expect(parseNumber('abc')).toBeNull();
  });
  it('meldet unsinnige Terme verständlich', () => {
    expect(() => parseTerm('')).toThrow('Leerer Term');
    expect(() => parseTerm('x^^2')).toThrow();
    expect(() => parseTerm('x'.repeat(400))).toThrow('Term zu lang');
  });
});

describe('Grafikbeschreibung', () => {
  it('liest Funktionsgraph mit Bereich, Punkten und Raster', () => {
    const { spec, errors } = parseFigure('graph', 'x: -2 bis 4\nf(x) = x^2 - 2x\nP(1|-1)\nraster');
    expect(errors).toEqual([]);
    if (spec.kind !== 'graph') throw new Error('falscher Typ');
    expect(spec.x).toEqual([-2, 4]);
    expect(spec.fns[0].fn(3)).toBe(3);
    expect(spec.points[0]).toMatchObject({ name: 'P', x: 1, y: -1 });
    expect(spec.grid).toBe(true);
  });
  it('meldet unverständliche Zeilen statt still zu scheitern', () => {
    const { errors } = parseFigure('graph', 'x: 5 bis 1\nquatsch');
    expect(errors.length).toBe(2);
  });
  it('liest Geometrie mit Punkten', () => {
    const { spec, errors } = parseFigure('geo', 'A(0|0) B(6|0) C(2|4)\nDreieck ABC');
    expect(errors).toEqual([]);
    if (spec.kind !== 'geo') throw new Error('falscher Typ');
    expect([...spec.points.keys()]).toEqual(['A', 'B', 'C']);
    expect(spec.items.length).toBeGreaterThan(0);
  });
});

describe('Formel-Parser (LaTeX-Teilmenge)', () => {
  it('baut Brüche, Wurzeln und Exponenten', () => {
    const n = parseTex('\\frac{a}{b} + \\sqrt{x^2}');
    expect(n[0].t).toBe('frac');
    expect(n.some((x) => x.t === 'sqrt')).toBe(true);
  });
  it('kennt Matrizen und Fallunterscheidungen', () => {
    const m = parseTex('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}');
    expect(m[0]).toMatchObject({ t: 'array', kind: 'pmatrix' });
    if (m[0].t === 'array') expect(m[0].rows.length).toBe(2);
  });
  it('ist fehlertolerant: unvollständige Eingaben (z. B. abgeschnittene ChatGPT-Antworten) stürzen nicht ab', () => {
    for (const bad of ['\\frac{a}{', '\\sqrt{', 'x^', '\\left( x', '}{'])
      expect(() => parseTex(bad)).not.toThrow();
  });
  it('setzt Chemie-Formeln um', () => {
    const t = chemToTex('H2O');
    expect(t).toContain('_');
    expect(() => parseTex(t)).not.toThrow();
  });
  it('wandelt einfache Schreibweisen in TeX', () => {
    expect(plainToTex('x^2 + 1')).toContain('x^');
  });
});

describe('Texterkennung', () => {
  it('erkennt Überschrift, Absatz und Formel', () => {
    const { blocks } = parseText('# Titel\n\nText mit \\(a^2\\).');
    expect(blocks[0]).toMatchObject({ kind: 'para', heading: 1 });
    const para = blocks.find((b) => b.kind === 'para' && b.heading === 0);
    expect(para).toBeTruthy();
    if (para?.kind === 'para') expect(para.inlines.some((i) => JSON.stringify(i).includes('a^2'))).toBe(true);
  });
});

describe('Entzerrung (Homographie)', () => {
  it('bildet die vier Ecken exakt ab', () => {
    const src: [number, number][] = [[10, 12], [210, 5], [220, 300], [0, 290]];
    const dst: [number, number][] = [[0, 0], [100, 0], [100, 140], [0, 140]];
    const H = homography(src, dst);
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i];
      const w = H[6] * x + H[7] * y + H[8];
      expect((H[0] * x + H[1] * y + H[2]) / w).toBeCloseTo(dst[i][0], 6);
      expect((H[3] * x + H[4] * y + H[5]) / w).toBeCloseTo(dst[i][1], 6);
    }
  });
  it('lehnt entartete Punkte ab', () => {
    expect(() => homography([[0, 0], [0, 0], [0, 0], [0, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]])).toThrow();
  });
});

describe('Kleinigkeiten', () => {
  it('Seitenauswahl', () => {
    expect(parsePageList('1-3, 5', 10)).toEqual([0, 1, 2, 4]);
    expect(parsePageList('3–1;99', 4)).toEqual([0, 1, 2]);
    expect(parsePageList('x', 4)).toEqual([]);
  });
  it('Titel aus Text', () => {
    expect(titleFromText('\n# **Mathe** Hausaufgabe\nmehr')).toBe('Mathe Hausaufgabe');
    expect(titleFromText('')).toBe('Ohne Titel');
  });
});

describe('Einstellungen', () => {
  it('fällt bei Müll auf Standardwerte zurück; Fehlerberichte standardmäßig aus', () => {
    const p = sanitizePrefs({ theme: 'lila', favoriteFonts: [1, 'a', null], errorReports: 'ja', intro: 0, fontTweaks: { x: { size: 999, wordSpacing: 1 } } });
    expect(p.theme).toBe('system');
    expect(p.favoriteFonts).toEqual(['a']);
    expect(p.errorReports).toBe(false);
    expect(p.introMode).toBe('auto');
    expect(sanitizePrefs({ intro: false }).introMode).toBe('off');
    expect(sanitizePrefs({ introMode: 'first' }).introMode).toBe('first');
    expect(sanitizePrefs({ introMode: 'laut' }).introMode).toBe('auto');
    // alte Einstellung „Vollständig“ (vor der Kurzfassung) wird zu „Automatisch“
    expect(sanitizePrefs({ introMode: 'full' }).introMode).toBe('auto');
    expect(sanitizePrefs({ introMode: 'full', introV: 2 }).introMode).toBe('full');
    expect(p.fontTweaks.x).toEqual({ size: 160, wordSpacing: 50 });
    expect(sanitizePrefs(null)).toEqual({ ...DEFAULT_PREFS, updatedAt: 0 });
  });
});

describe('Sync-Entscheidungen', () => {
  it('decideRemote', () => {
    expect(decideRemote(undefined, { version: 1 })).toBe('insert');
    expect(decideRemote(undefined, { version: 3, purged: true })).toBe('skip');
    expect(decideRemote({ remoteVersion: 2, dirty: false }, { version: 3, purged: true })).toBe('purge');
    expect(decideRemote({ remoteVersion: 3, dirty: true }, { version: 3 })).toBe('skip');
    expect(decideRemote({ remoteVersion: 2, dirty: false }, { version: 3 })).toBe('apply');
    expect(decideRemote({ remoteVersion: 2, dirty: true }, { version: 3 })).toBe('conflict');
    expect(decideRemote({ remoteVersion: null, dirty: true }, { version: 1 })).toBe('conflict');
  });
  it('mergePrefs verliert nichts', () => {
    const a: Prefs = { ...DEFAULT_PREFS, favoriteFonts: ['x'], handPresets: [{ id: '1', name: 'A' } as Prefs['handPresets'][0]], updatedAt: 5 };
    const b: Prefs = { ...DEFAULT_PREFS, favoriteFonts: ['y', 'x'], handPresets: [{ id: '2', name: 'B' } as Prefs['handPresets'][0]], updatedAt: 9 };
    const m = mergePrefs(a, b);
    expect(m.favoriteFonts.sort()).toEqual(['x', 'y']);
    expect(m.handPresets.map((p) => p.id).sort()).toEqual(['1', '2']);
    expect(m.updatedAt).toBe(9);
  });
  it('mergePrefs mit Ausgangsstand: entfernte Favoriten kehren nicht zurück, neue bleiben', () => {
    const base: Prefs = { ...DEFAULT_PREFS, favoriteFonts: ['a', 'b', 'c'], paperTemplates: [{ id: 't1' } as Prefs['paperTemplates'][0]], updatedAt: 1 };
    // Gerät A entfernt „b“ und fügt „d“ hinzu; Gerät B entfernt „c“, fügt „e“ hinzu und löscht Vorlage t1
    const local: Prefs = { ...base, favoriteFonts: ['a', 'c', 'd'], updatedAt: 5 };
    const remote: Prefs = { ...base, favoriteFonts: ['a', 'b', 'e'], paperTemplates: [], updatedAt: 7 };
    const m = mergePrefs(local, remote, base);
    expect(m.favoriteFonts.sort()).toEqual(['a', 'd', 'e']);
    expect(m.paperTemplates).toEqual([]);
  });
});
