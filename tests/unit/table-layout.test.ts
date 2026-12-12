// Tabellensatz mit echter Schrift: jede Zelle bleibt in ihrer Spalte, Schrift wie im Fließtext,
// Hervorhebungen ohne Sternchen, Seitenumbruch zwischen Tabellenzeilen, stabiles Schriftbild.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HandFont, loadHarfBuzz } from '../../src/engine/hb';
import { layoutDocument } from '../../src/engine/layout';
import { DEFAULT_SETTINGS } from '../../src/engine/settings';
import type { DocumentLayout, Settings } from '../../src/engine/types';
import { BUILTIN_FONTS } from '../../src/fonts/registry';

const TABLE = `**1a)** Öl und Wasser ergeben beim Schütteln eine **Emulsion**.

| **Molekül** | **Strukturformel** | **Räumliche Form** |
| --- | --- | --- |
| H₂S | H–S–H, am Schwefel bleiben zwei freie Elektronenpaare. | **gewinkelt**, wie ein V |
| CO₂ | O=C=O, an jedem Sauerstoff bleiben zwei freie Elektronenpaare. | **linear**, alle drei Atome auf einer Linie |
| CCl₄ | Kohlenstoff steht in der Mitte und bildet vier Einfachbindungen zu Chlor. Jedes Chloratom hat drei freie Elektronenpaare. | **tetraedrisch** |
| NH₃ | Stickstoff steht in der Mitte und bildet drei Einfachbindungen zu Wasserstoff. Am Stickstoff bleibt ein freies Elektronenpaar. | **trigonal-pyramidal**, mit Stickstoff an der Spitze |

**Zeichentipp:** Achte auf die freien Elektronenpaare.`;

const fonts: Record<string, HandFont> = {};
const load = async (id: string) => {
  const hb = await loadHarfBuzz();
  const info = BUILTIN_FONTS.find((f) => f.id === id)!;
  const buf = readFileSync(new URL(`../../public/fonts/${info.file}`, import.meta.url));
  fonts[id] = new HandFont(hb, id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), info.variations);
};
beforeAll(async () => {
  await load('mynerve');
  await load('gross-locker');
});

const layout = (id: string, text = TABLE, patch: Partial<Settings> = {}): DocumentLayout => {
  const profile = BUILTIN_FONTS.find((f) => f.id === id)!.profile;
  return layoutDocument(text, { ...DEFAULT_SETTINGS, fontId: id, ...patch }, { main: fonts[id], profile, fallback: fonts.mynerve });
};

/** Senkrechte Tabellenlinien einer Seite (x-Positionen) aus den gezeichneten Strichen. */
const verticals = (l: DocumentLayout, page = 0) =>
  l.pages[page].lines
    .flatMap((ln) => ln.strokes)
    .filter((s) => {
      const a = s.cmds[0];
      const b = s.cmds[s.cmds.length - 1];
      return Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) > 20;
    })
    .map((s) => ({ x: s.cmds[0].x, y0: Math.min(s.cmds[0].y, s.cmds[s.cmds.length - 1].y), y1: Math.max(s.cmds[0].y, s.cmds[s.cmds.length - 1].y) }))
    .sort((a, b) => a.x - b.x);

for (const id of ['mynerve', 'gross-locker']) {
  describe(`Tabellen (${id})`, () => {
    it('kein Wort ragt über eine Spaltenlinie oder überlappt ein anderes', () => {
      const l = layout(id);
      const vs = verticals(l);
      expect(vs.length).toBeGreaterThanOrEqual(4);
      // nur Zeilen innerhalb der zweiten (großen) Tabelle prüfen
      const big = vs.filter((v) => v.y1 - v.y0 === Math.max(...vs.map((u) => u.y1 - u.y0)));
      const top = big[0].y0;
      const bottom = big[0].y1;
      const xs = big.map((v) => v.x);
      for (const ln of l.pages[0].lines.filter((x) => x.baseline > top && x.baseline < bottom)) {
        const ws = [...ln.words].sort((a, b) => a.x0 - b.x0);
        for (let i = 1; i < ws.length; i++) expect(ws[i].x0).toBeGreaterThanOrEqual(ws[i - 1].x1 - 0.3);
        for (const w of ws) {
          // ein Wort liegt vollständig zwischen zwei benachbarten Spaltenlinien
          if (w.x0 < xs[0] || w.x0 > xs[xs.length - 1]) continue;
          const left = Math.max(...xs.filter((x) => x <= w.x0 + 0.5));
          const right = Math.min(...xs.filter((x) => x > w.x0 + 0.5));
          expect(w.x1, `„${w.text}“ ragt über die Spaltenlinie`).toBeLessThanOrEqual(right + 0.5);
          expect(w.x0).toBeGreaterThanOrEqual(left - 0.5);
        }
      }
    });

    it('kurze Zellen werden nicht umgebrochen oder getrennt', () => {
      const l = layout(id, `| **Atom** | **Was passiert?** | **Ion** |\n| --- | --- | --- |\n| Na (2, 8, 1) | gibt 1 Elektron ab | Na⁺ (2, 8) |\n| Cl (2, 8, 7) | nimmt 1 Elektron auf | Cl⁻ (2, 8, 8) |\n\n${TABLE}`);
      const lines = l.pages[0].lines.map((ln) => ln.words.map((w) => w.text).join(' '));
      expect(lines.some((t) => /Na \(2, 8, 1\) gibt 1 Elektron ab/.test(t))).toBe(true);
      expect(lines.some((t) => /nimmt 1 Elektron auf/.test(t))).toBe(true);
      expect(lines.some((t) => t.includes('Molekül'))).toBe(true);
      expect(lines.join('\n')).not.toMatch(/\w-$/m);
    });

    it('Tabellenschrift so groß wie der Fließtext, Kopf ohne Sternchen', () => {
      const l = layout(id);
      const all = l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words));
      expect(all.some((w) => w.text.includes('*'))).toBe(false);
      const scaleOf = (t: string) => {
        const w = all.find((x) => x.text === t)!;
        return Math.hypot(w.glyphs[0].m[0], w.glyphs[0].m[1]);
      };
      // „Kohlenstoff“ (Zelle) vs. „Schütteln“ (Fließtext): gleiche Schriftgröße (± Handschrift-Schwankung)
      expect(scaleOf('Kohlenstoff') / scaleOf('Schütteln')).toBeGreaterThan(0.93);
      const zt = l.pages[0].lines.find((ln) => ln.words.some((w) => w.text === 'Zeichentipp:'))!;
      const lastRow = Math.max(...l.pages[0].lines.filter((ln) => ln.words.some((w) => /Elektronenpaar\.|Spitze/.test(w.text))).map((ln) => ln.baseline));
      // Zeichentipp beginnt mit mindestens einer freien Zeile Abstand unter der Tabelle
      expect(zt.baseline - lastRow).toBeGreaterThan(1.9 * (l.paper.pitch ?? 0));
    });
  });
}

describe('Tabelle über mehrere Seiten', () => {
  it('bricht zwischen Tabellenzeilen um, nie innerhalb einer Zeile', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `| X${i} | Zeile ${i}: Kohlenstoff steht in der Mitte und bildet vier Einfachbindungen zu Chlor. | **form ${i}** |`).join('\n');
    const l = layout('mynerve', `| **A** | **B** | **C** |\n| --- | --- | --- |\n${rows}`);
    expect(l.pages.length).toBeGreaterThan(1);
    // Anfang („Zeile i:“), Ende („Chlor.“) und rechte Zelle („form i“) einer Tabellenzeile stehen auf derselben Seite
    const seq = l.pages.flatMap((p, pi) => p.lines.flatMap((ln) => ln.words.map((w) => ({ t: w.text, pi }))));
    for (let i = 0; i < 40; i++) {
      const start = seq.findIndex((w, k) => w.t === `${i}:` && seq[k - 1]?.t === 'Zeile');
      // Wörter stehen zeilenweise: die Zahl der rechten Zelle folgt nach „form“, ggf. in der nächsten umbrochenen Zeile
      const form = seq.findIndex((w, k) => k > start && w.t === `${i}`);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(form).toBeGreaterThanOrEqual(0);
      expect(seq[form].pi).toBe(seq[start].pi);
      const end = seq.findIndex((w, k) => k > start && w.t === 'Chlor.');
      expect(seq[end].pi).toBe(seq[start].pi);
    }
    // jede Seite mit Tabelleninhalt hat einen eigenen Rahmen (senkrechte Linien)
    l.pages.forEach((_, pi) => expect(verticals(l, pi).length).toBeGreaterThanOrEqual(4));
  });

  it('wiederholt die Kopfzeile oben auf jeder Folgeseite (Testfall Chemie-Tabelle)', () => {
    const rows = Array.from({ length: 60 }, (_, i) => `| Natrium ${i} | Natriumion ${i} |`).join('\n');
    const l = layout('mynerve', `# Versuch Chemie: Salz und Wasser\n\n| **Atom** | **Ion** |\n| --- | --- |\n${rows}`);
    expect(l.pages.length).toBeGreaterThan(1);
    for (const p of l.pages) {
      const first = p.lines.find((ln) => ln.words.length && !ln.decor)!;
      expect(first.words.map((w) => w.text).join(' ')).toBe(p.index === 0 ? 'Versuch Chemie: Salz und Wasser' : 'Atom Ion');
    }
    // kein Datensatz geht verloren oder wird doppelt geschrieben
    const all = l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words.map((w) => w.text)));
    for (let i = 0; i < 60; i++) expect(all.filter((t) => t === `${i}`).length).toBe(2);
    expect(all.filter((t) => t === 'Atom').length).toBe(l.pages.length);
    // wiederholter Kopf ist eigene Handschrift, keine Kopie derselben Striche
    const heads = l.pages.map((p) => p.lines.find((ln) => ln.words[0]?.text === 'Atom')!.words[0]);
    expect(JSON.stringify(heads[1].glyphs)).not.toBe(JSON.stringify(heads[0].glyphs));
  });

  it('wiederholt keine Kopfzeile, wenn die Tabelle auf eine Seite passt', () => {
    const l = layout('mynerve', '| **Atom** | **Ion** |\n| --- | --- |\n| Natrium | Natriumion |');
    const all = l.pages.flatMap((p) => p.lines.flatMap((ln) => ln.words.map((w) => w.text)));
    expect(all.filter((t) => t === 'Atom').length).toBe(1);
  });
});

describe('Schülerhandschrift', () => {
  it('ist stabil: gleiches Dokument → identische Glyphen und Positionen', () => {
    const a = layout('mynerve');
    const b = layout('mynerve');
    expect(JSON.stringify(a.pages)).toBe(JSON.stringify(b.pages));
  });

  it('nutzt Buchstabenvarianten: wiederkehrende Wörter sehen nicht identisch aus', () => {
    const l = layout('mynerve', 'Wasser und Wasser und Wasser. Ionen, Ionen und Ionen. Elektronen, Elektronen und Elektronen.');
    const forms = (t: string) => l.pages[0].lines.flatMap((ln) => ln.words.filter((w) => w.text.replace(/[.,]/g, '') === t).map((w) => w.glyphs.map((g) => g.glyphId).join(',')));
    for (const t of ['Wasser', 'Ionen', 'Elektronen']) {
      const f = forms(t);
      expect(f.length).toBe(3);
      expect(new Set(f).size, `${t} dreimal gleich`).toBeGreaterThan(1);
    }
  });
});
