// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertClipboard } from '../../src/engine/paste';
import { inlineText, parseText, type Block } from '../../src/engine/parse';

// Chemie-Testfall, wie Safari/ChatGPT ihn als HTML in die Zwischenablage legen
const HTML = `<p><strong>4a und b)</strong> So lassen sich die Moleküle darstellen.</p>
<table><thead><tr><th><strong>Molekül</strong></th><th><strong>Strukturformel</strong></th><th><strong>Räumliche Form</strong></th></tr></thead>
<tbody><tr><td>H<sub>2</sub>S</td><td>H–S–H, am Schwefel bleiben zwei freie Elektronenpaare.</td><td>gewinkelt</td></tr>
<tr><td>NH₃</td><td>Drei Einfachbindungen zu Wasserstoff und ein freies Elektronenpaar am Stickstoff.</td><td>trigonal-pyramidal</td></tr></tbody></table>
<img src="https://example.invalid/tracker.png" alt=""><script>window.__pwned = 1</script><style>p{color:red}</style>`;

describe('Smart Paste aus HTML', () => {
  it('übernimmt Tabelle mit fetten Köpfen ohne Sternchen, ohne Bilder und Skripte', () => {
    const md = convertClipboard('plain', HTML);
    expect(md).not.toMatch(/example\.invalid|__pwned|color:red/);
    const { blocks } = parseText(md);
    const table = blocks.find((b) => b.kind === 'table') as Extract<Block, { kind: 'table' }>;
    expect(table.rows[0].map((c) => inlineText(c))).toEqual(['Molekül', 'Strukturformel', 'Räumliche Form']);
    expect(JSON.stringify(table.rows[0])).not.toContain('*');
    expect(table.rows.length).toBe(3);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });
});
