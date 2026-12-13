import { describe, expect, it } from 'vitest';
import { inlineText, parseText, type Block, type Inline } from '../../src/engine/parse';
import { findChatter, optimizeFormatting, removeLines } from '../../src/engine/tidy';

// Testfall aus dem Schulalltag (Masterprompt 2.3, Abschnitt 11)
const CHEM = `**4a und b)** So lassen sich die Moleküle darstellen.

| **Molekül** | **Strukturformel** | **Räumliche Form** |
| --- | --- | --- |
| H₂S | H–S–H, am Schwefel bleiben zwei freie Elektronenpaare. | gewinkelt |
| CO₂ | O=C=O, an jedem Sauerstoff liegen zwei freie Elektronenpaare. | linear |
| NH₃ | Drei Einfachbindungen zu Wasserstoff und ein freies Elektronenpaar am Stickstoff. | trigonal-pyramidal |`;

const words = (inl: Inline[]) => inl.filter((x) => x.t === 'word').map((x) => (x as { text: string }).text);
const paras = (blocks: Block[]) => blocks.filter((b): b is Extract<Block, { kind: 'para' }> => b.kind === 'para');

describe('Smart Paste: Chemie-Tabelle', () => {
  const { blocks } = parseText(CHEM);
  const table = blocks.find((b) => b.kind === 'table') as Extract<Block, { kind: 'table' }>;
  it('setzt alle drei Überschriften fett und ohne Sternchen', () => {
    const head = table.rows[0];
    expect(head.map((c) => inlineText(c))).toEqual(['Molekül', 'Strukturformel', 'Räumliche Form']);
    for (const cell of head) for (const w of cell) expect(w.style?.bold).toBe(true);
    expect(JSON.stringify(head)).not.toContain('*');
  });
  it('erkennt Summenformeln in der ersten Spalte, lässt Fließtext unverändert', () => {
    expect(table.rows.length).toBe(4);
    const tex = table.rows.slice(1).map((r) => (r[0][0] as { tex?: string }).tex);
    expect(tex).toEqual(['H_{2}S', 'CO_{2}', 'NH_{3}']);
    expect(words(table.rows[3][1]).join(' ')).toBe('Drei Einfachbindungen zu Wasserstoff und ein freies Elektronenpaar am Stickstoff.');
  });
  it('Unteraufgabe „4a und b)“ ist fett, ohne übrig gebliebene Sternchen', () => {
    const p = paras(blocks)[0];
    expect(words(p.inlines).slice(0, 3)).toEqual(['4a', 'und', 'b)']);
    expect(p.inlines.slice(0, 3).every((w) => w.style?.bold)).toBe(true);
    expect(JSON.stringify(p.inlines)).not.toContain('*');
  });
});

describe('Smart Paste: Sternchen und Formeln bleiben fachlich vollständig', () => {
  it('2 * 3 behält den Operator', () => {
    expect(words(paras(parseText('Rechne 2 * 3 aus.').blocks)[0].inlines)).toEqual(['Rechne', '2', '*', '3', 'aus.']);
  });
  it('Fußnote mit Sternchen bleibt Fußnote (kein Aufzählungspunkt)', () => {
    const p = paras(parseText('Ein Hinweis mit Fußnote*\n\n* Quelle: Schulbuch S. 12').blocks);
    expect(words(p[0].inlines).at(-1)).toBe('Fußnote*');
    expect(p[1].marker).toBeNull();
    expect(words(p[1].inlines)[0]).toBe('*');
  });
  it('echte Sternchen-Listen bleiben Listen', () => {
    const p = paras(parseText('Ein Satz.\n\n* eins\n* zwei').blocks);
    expect(p.slice(1).map((x) => x.marker)).toEqual(['•', '•']);
  });
  it('Code mit zwei Sternchen bleibt wörtlich', () => {
    const p = paras(parseText('`a ** b` ist Potenz.\n\n```\nx = 2 ** 3\n```').blocks);
    expect(words(p[0].inlines).slice(0, 3)).toEqual(['a', '**', 'b']);
    expect(words(p[1].inlines)).toEqual(['x', '=', '2', '**', '3']);
  });
  it('Formeln, Hochzahlen, Ionen: Komma nach einer Formel gehört nicht zur Formel', () => {
    const p = paras(parseText('Die Eingaben \\(\\sqrt{25}=5\\), \\(\\frac{1}{2}\\), x², Na⁺, Cl⁻ und H₂O.').blocks)[0];
    const math = p.inlines.filter((x) => x.t === 'math').map((x) => (x as { tex: string }).tex);
    expect(math).toEqual(['\\sqrt{25}=5', '\\frac{1}{2}', 'x^{2}', 'Na^{+}', 'Cl^{-}', 'H_{2}O']);
  });
  it('kursiv und fett-kursiv', () => {
    const p = paras(parseText('*kursiv* und ***beides***').blocks)[0];
    expect(p.inlines.map((x) => x.style)).toEqual([{ italic: true }, {}, { bold: true, italic: true }]);
  });
});

describe('Text bereinigen', () => {
  const answer = 'Natürlich, hier ist deine Antwort:\n\n# Zellatmung\n\nGlucose wird abgebaut.\n\n---\n\nWenn du möchtest, erstelle ich dir noch Karteikarten dazu.';
  it('schlägt Einleitung und Hilfsangebot vor, ohne etwas zu ändern', () => {
    const c = findChatter(answer);
    expect(c.map((x) => [x.where, x.text])).toEqual([
      ['start', 'Natürlich, hier ist deine Antwort:'],
      ['end', 'Wenn du möchtest, erstelle ich dir noch Karteikarten dazu.'],
    ]);
  });
  it('entfernt nur gewählte Zeilen und die Trennlinie am Rand', () => {
    const c = findChatter(answer);
    expect(removeLines(answer, c.map((x) => x.line))).toBe('# Zellatmung\n\nGlucose wird abgebaut.');
    expect(removeLines(answer, [c[0].line])).toBe('# Zellatmung\n\nGlucose wird abgebaut.\n\n---\n\nWenn du möchtest, erstelle ich dir noch Karteikarten dazu.');
    expect(removeLines(answer, [])).toBe(answer);
  });
  it('fasst Inhalte nicht an', () => {
    expect(findChatter('Klare Regeln im Labor:\n\n- Schutzbrille tragen')).toEqual([]);
    expect(findChatter('# Gerne gelesen\n\nText')).toEqual([]);
    expect(findChatter(CHEM)).toEqual([]);
    expect(findChatter('Gerne!')).toEqual([]);
    expect(findChatter('Sicherheitsregeln:\n\n1. Kittel')).toEqual([]);
  });
  it('Formatierung nach dem Entfernen bleibt kombinierbar', () => {
    const t = 'Klar! Hier ist die Liste:\n• Salz\n• Wasser\nIch hoffe, das hilft dir weiter!';
    const c = findChatter(t);
    expect(c.length).toBe(2);
    expect(optimizeFormatting(removeLines(t, c.map((x) => x.line))).text).toBe('- Salz\n- Wasser');
  });
});
