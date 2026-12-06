// SVG-Ausgabe einer Seite: reine Vektoren aus demselben Layout wie Vorschau und
// PDF. Jede Glyphenform steht einmal in <defs> und wird mit <use> platziert.

import { nibSteps } from './canvas';
import type { DocumentLayout, GlyphOutline, RGB } from '../engine/types';

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
const n4 = (v: number) => (Math.round(v * 10000) / 10000).toString();
const hex = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function pathData(o: GlyphOutline): string {
  let d = '';
  for (const c of o.cmds) {
    if (c.t === 'Z') d += 'Z';
    else d += c.t + c.v.map(n2).join(' ');
  }
  return d;
}

export interface SvgOptions {
  background?: 'paper' | 'white' | 'transparent';
  title?: string;
}

export function buildSvg(layout: DocumentLayout, pageIndex: number, opts: SvgOptions = {}): string {
  const { paper } = layout;
  const W = paper.width;
  const H = paper.height;
  const bg = opts.background ?? 'paper';
  const defs = new Map<string, string>();
  const body: string[] = [];

  if (bg === 'white') body.push(`<rect width="${n2(W)}" height="${n2(H)}" fill="#ffffff"/>`);
  if (bg === 'paper') {
    if (paper.background) body.push(`<rect width="${n2(W)}" height="${n2(H)}" fill="${hex(paper.background)}"/>`);
    const rules: string[] = [];
    for (const c of paper.circles) rules.push(`<circle cx="${n2(c.cx)}" cy="${n2(c.cy)}" r="${n2(c.r)}" fill="${hex(c.color)}"/>`);
    for (const r of paper.rules) {
      rules.push(
        `<line x1="${n2(r.x1)}" y1="${n2(r.y1)}" x2="${n2(r.round ? r.x2 + 0.001 : r.x2)}" y2="${n2(r.y2)}" stroke="${hex(r.color)}" stroke-width="${n4(r.width)}"${r.round ? ' stroke-linecap="round"' : ''}/>`,
      );
    }
    body.push(`<g id="papier">${rules.join('')}</g>`);
  }

  const page = layout.pages[pageIndex];
  const ink: string[] = [];
  if (page) {
    for (const line of page.lines) {
      for (const w of line.words)
        for (const g of w.glyphs) {
          const key = layout.glyphs.key(g);
          let id = defs.get(key);
          if (!id) {
            id = `g${defs.size}`;
            defs.set(key, id);
          }
          const m = g.m;
          const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
          const col = hex(g.color);
          const strokeAttr = g.sw > 0 ? ` stroke="${col}" stroke-width="${n2(g.sw / sc)}" stroke-linejoin="round"` : '';
          for (const t of nibSteps(g.nib)) {
            const ex = t ? g.nib![0] * t : 0;
            const ey = t ? g.nib![1] * t : 0;
            ink.push(`<use href="#${id}" transform="matrix(${n4(m[0])} ${n4(m[1])} ${n4(m[2])} ${n4(m[3])} ${n2(m[4] + ex)} ${n2(m[5] + ey)})" fill="${col}"${strokeAttr}/>`);
          }
        }
      for (const s of line.strokes) {
        let d = '';
        for (const c of s.cmds) {
          if (c.t === 'M' || c.t === 'L') d += `${c.t}${n2(c.x)} ${n2(c.y)}`;
          else d += `C${n2(c.x1)} ${n2(c.y1)} ${n2(c.x2)} ${n2(c.y2)} ${n2(c.x)} ${n2(c.y)}`;
        }
        ink.push(
          s.fill
            ? `<path d="${d}" fill="${hex(s.color)}"/>`
            : `<path d="${d}" fill="none" stroke="${hex(s.color)}" stroke-width="${n4(s.width)}" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
      }
    }
  }

  // Glyphen-Definitionen (aus dem Layout, jeweils nur einmal)
  const defList: string[] = [];
  const outlines = new Map<string, GlyphOutline>();
  if (page)
    for (const line of page.lines)
      for (const w of line.words)
        for (const g of w.glyphs) {
          const key = layout.glyphs.key(g);
          if (!outlines.has(key)) outlines.set(key, layout.glyphs.outline(g));
        }
  for (const [key, id] of defs) defList.push(`<path id="${id}" d="${pathData(outlines.get(key)!)}"/>`);

  const wMm = n2((W / 72) * 25.4);
  const hMm = n2((H / 72) * 25.4);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${wMm}mm" height="${hMm}mm" viewBox="0 0 ${n2(W)} ${n2(H)}">` +
    (opts.title ? `<title>${esc(opts.title)}</title>` : '') +
    `<defs>${defList.join('')}</defs>` +
    body.join('') +
    `<g id="handschrift">${ink.join('')}</g>` +
    `</svg>`
  );
}
