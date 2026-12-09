// @vitest-environment jsdom
// Einfügen aus ChatGPT: Hervorhebungen in Tabellen, echte Sternchen, Codebeispiele.
import { describe, expect, it } from 'vitest';
import { parseText, type Block, type Inline } from '../../src/engine/parse';
import { convertClipboard } from '../../src/engine/paste';

const tables = (b: Block[]) => b.filter((x): x is Extract<Block, { kind: 'table' }> => x.kind === 'table');
const words = (cell: Inline[]) => cell.map((w, i) => (i > 0 && w.space ? ' ' : '') + (w.t === 'word' ? w.text : w.src)).join('');
const bold = (cell: Inline[]) => cell.filter((w) => w.style.bold).map((w) => (w.t === 'word' ? w.text : w.src));
const allText = (b: Block[]) =>
  b
    .map((x) => (x.kind === 'para' ? words(x.inlines) : x.kind === 'table' ? x.rows.map((r) => r.map(words).join(' | ')).join('\n') : ''))
    .join('\n');

const MD = `**1a)** Öl und Wasser ergeben beim Schütteln eine **Emulsion**.

| **Atom** | **Was passiert?** | **Ion** |
| --- | --- | --- |
| Na (2, 8, 1) | gibt 1 Elektron ab | Na⁺ (2, 8) |
| Cl (2, 8, 7) | nimmt 1 Elektron auf | Cl⁻ (2, 8, 8) |

| **Molekül** | **Strukturformel** | **Räumliche Form** |
| --- | --- | --- |
| H₂S | H–S–H, am Schwefel bleiben zwei freie Elektronenpaare. | **gewinkelt**, wie ein V |

**Zeichentipp:** Achte auf die freien Elektronenpaare.`;

const HTML = `<div class="markdown"><p><strong>1a)</strong> Öl und Wasser ergeben beim Schütteln eine <strong>Emulsion</strong>.</p>
<table><thead><tr><th><strong>Atom</strong></th><th><strong>Was passiert?</strong></th><th>Ion</th></tr></thead>
<tbody><tr><td>Na (2, 8, 1)</td><td>gibt 1 Elektron ab</td><td>Na⁺ (2, 8)</td></tr>
<tr><td>H₂S</td><td>3 * 4 = 12</td><td><strong>gewinkelt</strong>, wie ein V</td></tr></tbody></table>
<pre><code>x = a ** 2  # Potenz in Python</code></pre></div>`;

describe('Tabellen aus ChatGPT', () => {
  it('Markdown: Kopfzellen fett, ohne übrig gebliebene Sternchen', () => {
    const { blocks } = parseText(MD);
    const [t1, t2] = tables(blocks);
    expect(t1.rows[0].map(words)).toEqual(['Atom', 'Was passiert?', 'Ion']);
    expect(t1.rows[0].every((c) => c.every((w) => w.style.bold))).toBe(true);
    expect(t2.rows[0].map(words)).toEqual(['Molekül', 'Strukturformel', 'Räumliche Form']);
    expect(bold(t2.rows[1][2])).toEqual(['gewinkelt']);
    expect(allText(blocks)).not.toContain('**');
  });

  it('Fließtext bleibt wie bisher', () => {
    const { blocks } = parseText(MD);
    const p = blocks.find((b) => b.kind === 'para')!;
    expect(p.kind === 'para' && bold(p.inlines)).toEqual(['1a)', 'Emulsion']);
  });

  it('HTML-Tabelle mit fetten Zellen: dieselbe Verarbeitung', () => {
    const md = convertClipboard('', HTML);
    const { blocks } = parseText(md);
    const [t] = tables(blocks);
    expect(t.rows[0].map(words)).toEqual(['Atom', 'Was passiert?', 'Ion']);
    expect(t.rows[0].every((c) => c.every((w) => w.style.bold))).toBe(true);
    expect(bold(t.rows[2][2])).toEqual(['gewinkelt']);
    expect(t.rows.map((r) => r.map(words).join("|")).join("\n")).not.toMatch(/\*\*|\\\*/);
  });

  it('echte Sternchen bleiben erhalten (3 * 4, maskiert, Code, Python-Potenz)', () => {
    const md = convertClipboard('', HTML);
    const all = allText(parseText(md, { mathAuto: false, mathIgnore: [] }).blocks);
    expect(all).toContain('3 * 4 = 12');
    expect(all).toContain('a ** 2');
    const { blocks } = parseText('Maskiert: \\*kein kursiv\\* und \\*\\*nicht fett\\*\\*. Rechnung 3 * 4 und `a**b`.', { mathAuto: false, mathIgnore: [] });
    const p = blocks[0];
    if (p.kind !== 'para') throw new Error('kein Absatz');
    expect(words(p.inlines)).toBe('Maskiert: *kein kursiv* und **nicht fett**. Rechnung 3 * 4 und a**b.');
    expect(p.inlines.some((w) => w.style.bold || w.style.italic)).toBe(false);
  });

  it('Codeblock: ** bleibt wörtlich', () => {
    const { blocks } = parseText('```python\nprint(2 ** 8)  # **fett**?\n```', { mathAuto: true, mathIgnore: [] });
    const p = blocks[0];
    expect(p.kind).toBe('para');
    if (p.kind === 'para') {
      expect(words(p.inlines)).toBe('print(2 ** 8) # **fett**?');
      expect(p.inlines.every((w) => w.t === 'word' && w.style.code && !w.style.bold)).toBe(true);
    }
  });

  it('Pipe in HTML-Zelle bleibt in derselben Zelle', () => {
    const md = convertClipboard('', '<table><tr><th>a</th><th>b</th></tr><tr><td>x | y</td><td>z</td></tr></table>');
    const [t] = tables(parseText(md).blocks);
    expect(t.rows[1].map(words)).toEqual(['x | y', 'z']);
  });
});
