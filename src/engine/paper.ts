import { hexToRgb } from './settings';
import type { PaperCircle, PaperGeometry, PaperRule, Settings } from './types';

export const MM = 72 / 25.4;
export const A4_W = 210 * MM;
export const A4_H = 297 * MM;

/** Papierformate in mm (Breite × Höhe, hochkant). */
export const PAGE_FORMATS: Record<Settings['format'], { mm: [number, number]; label: string; scale: number }> = {
  A3: { mm: [297, 420], label: 'A3', scale: 1.1 },
  A4: { mm: [210, 297], label: 'A4', scale: 1 },
  A5: { mm: [148, 210], label: 'A5', scale: 0.8 },
  A6: { mm: [105, 148], label: 'A6', scale: 0.6 },
  Letter: { mm: [215.9, 279.4], label: 'Letter', scale: 1 },
};
export const FORMAT_OPTIONS = (Object.keys(PAGE_FORMATS) as Settings['format'][]).map((value) => ({ value, label: PAGE_FORMATS[value].label }));

export function pageSize(s: Pick<Settings, 'format' | 'orientation'>): { w: number; h: number } {
  const [w, h] = (PAGE_FORMATS[s.format] ?? PAGE_FORMATS.A4).mm;
  return s.orientation === 'landscape' ? { w: h * MM, h: w * MM } : { w: w * MM, h: h * MM };
}

export interface LineSpacingOption {
  value: number;
  label: string;
}

/** Sinnvolle Zeilenabstände für das gewählte Muster. */
export function lineSpacingOptions(pattern: Settings['pattern'], grid: number): LineSpacingOption[] {
  if (pattern === 'mm') return [6, 7, 8, 10].map((v) => ({ value: v, label: `${v} mm` }));
  if (pattern === 'grid' || pattern === 'dots') {
    return [1, 2, 3].map((n) => ({ value: grid * n, label: `${n === 1 ? 'Jede Kästchenreihe' : n === 2 ? 'Jede zweite Reihe' : 'Jede dritte Reihe'} (${+(grid * n).toFixed(1)} mm)` }));
  }
  return [6, 7, 8, 9, 10, 12].map((v) => ({ value: v, label: `${v} mm` }));
}

export function normalizeLineSpacing(pattern: Settings['pattern'], value: number, grid: number): number {
  if (pattern === 'grid' || pattern === 'dots') {
    const n = Math.max(1, Math.round(value / grid));
    return grid * Math.min(3, n);
  }
  return Math.max(5, Math.min(14, value));
}

const LIGHT = (c: [number, number, number], k: number): [number, number, number] => c.map((v) => v + (1 - v) * k) as [number, number, number];

export function buildPaper(s: Settings): PaperGeometry {
  const { w: W, h: H } = pageSize(s);
  const scale = (PAGE_FORMATS[s.format] ?? PAGE_FORMATS.A4).scale;
  const small = scale < 1;
  const pitchMm = normalizeLineSpacing(s.pattern, s.lineSpacing, s.gridSize);
  const pitch = pitchMm * MM;
  const rules: PaperRule[] = [];
  const circles: PaperCircle[] = [];
  const lineColor = hexToRgb(s.lineColor);
  const marginColor = hexToRgb(s.marginColor);
  const background = s.paperColor === 'transparent' ? null : hexToRgb(s.paperColor);
  const lw = s.lineWidth;
  const top = Math.max(6, s.pageMargins.top * scale) * MM + (s.header ? 8 * MM : 0);
  const bottom = H - Math.max(6, s.pageMargins.bottom * scale) * MM;

  const baselines: number[] = [];
  let textBottom = bottom;
  let grid: PaperGeometry['grid'];
  // Cornell: Stichwortspalte links, Zusammenfassung unten
  const cueW = Math.min(W * 0.3, 62 * MM * scale);
  const summaryH = Math.min(H * 0.2, 50 * MM * scale);
  if (s.pattern === 'mm') {
    const gTop = 10 * MM * scale;
    const gx0 = 10 * MM * scale;
    const nx = Math.floor((W - 2 * gx0) / MM + 1e-6);
    const ny = Math.floor((H - gTop - 8 * MM * scale) / MM + 1e-6);
    const nx10 = nx - (nx % 10);
    const ny10 = ny - (ny % 10);
    const x0 = (W - nx10 * MM) / 2;
    const y0 = gTop;
    grid = { x0, y0, step: MM };
    const fine = LIGHT(lineColor, 0.45);
    const mid = LIGHT(lineColor, 0.15);
    const widthFor = (i: number) => (i % 10 === 0 ? [lw * 1.6, lineColor] : i % 5 === 0 ? [lw * 1.1, mid] : [lw * 0.55, fine]) as [number, [number, number, number]];
    // feine Linien zuerst, damit kräftige obenauf liegen
    for (const pass of [1, 5, 10]) {
      for (let i = 0; i <= ny10; i++) {
        const k = i % 10 === 0 ? 10 : i % 5 === 0 ? 5 : 1;
        if (k !== pass) continue;
        const [w, c] = widthFor(i);
        rules.push({ x1: x0, y1: y0 + i * MM, x2: x0 + nx10 * MM, y2: y0 + i * MM, width: w, color: c });
      }
      for (let i = 0; i <= nx10; i++) {
        const k = i % 10 === 0 ? 10 : i % 5 === 0 ? 5 : 1;
        if (k !== pass) continue;
        const [w, c] = widthFor(i);
        rules.push({ x1: x0 + i * MM, y1: y0, x2: x0 + i * MM, y2: y0 + ny10 * MM, width: w, color: c });
      }
    }
    const step = Math.max(1, Math.round(pitchMm)) * MM;
    let y = y0 + Math.ceil((top - y0) / MM - 1e-6) * MM;
    for (; y <= Math.min(bottom, y0 + ny10 * MM) + 1e-6; y += step) baselines.push(y);
  } else if (s.pattern === 'cornell') {
    const sumTop = H - Math.max(6, s.pageMargins.bottom * scale) * MM - summaryH;
    textBottom = sumTop - pitch * 0.6;
    for (let y = top; y <= textBottom + 1e-6; y += pitch) baselines.push(y);
    for (const b of baselines) rules.push({ x1: 0, y1: b, x2: W, y2: b, width: lw, color: lineColor });
    const titleY = top - pitch * 1.25;
    rules.push({ x1: 0, y1: titleY, x2: W, y2: titleY, width: lw * 1.8, color: lineColor });
    rules.push({ x1: cueW, y1: titleY, x2: cueW, y2: sumTop, width: Math.max(0.6, lw * 1.5), color: marginColor });
    rules.push({ x1: 0, y1: sumTop, x2: W, y2: sumTop, width: Math.max(0.6, lw * 1.5), color: marginColor });
    for (let y = sumTop + pitch; y < H - 6 * MM; y += pitch) rules.push({ x1: 0, y1: y, x2: W, y2: y, width: lw * 0.8, color: LIGHT(lineColor, 0.25) });
  } else if (s.pattern === 'grid' || s.pattern === 'dots') {
    const g = s.gridSize * MM;
    const gridTop = 10 * MM * scale;
    // Schreiblinien liegen auf Kästchenlinien
    let y = gridTop + Math.ceil((top - gridTop) / g - 1e-6) * g;
    for (; y <= bottom + 1e-6; y += pitch) baselines.push(y);
    const gx0 = 10 * MM * scale;
    const nx = Math.floor((W - 2 * gx0) / g + 1e-6);
    const x0 = (W - nx * g) / 2;
    grid = { x0, y0: gridTop, step: g };
    const ny = Math.floor((H - gridTop - 7 * MM * scale) / g + 1e-6);
    if (s.pattern === 'grid') {
      for (let i = 0; i <= ny; i++) rules.push({ x1: x0, y1: gridTop + i * g, x2: x0 + nx * g, y2: gridTop + i * g, width: lw, color: lineColor });
      for (let i = 0; i <= nx; i++) rules.push({ x1: x0 + i * g, y1: gridTop, x2: x0 + i * g, y2: gridTop + ny * g, width: lw, color: lineColor });
    } else {
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const x = x0 + i * g, y2 = gridTop + j * g;
          rules.push({ x1: x, y1: y2, x2: x, y2: y2, width: Math.max(0.6, lw), color: lineColor, round: true });
        }
    }
  } else {
    for (let y = top; y <= bottom + 1e-6; y += pitch) baselines.push(y);
    if (s.pattern === 'lined') {
      for (const b of baselines) rules.push({ x1: 0, y1: b, x2: W, y2: b, width: lw, color: lineColor });
    }
  }

  // Ränder
  let textLeft = Math.max(6, s.pageMargins.left * scale) * MM;
  let textRight = W - Math.max(6, s.pageMargins.right * scale) * MM;
  const mw = Math.min(s.marginWidth * scale, W / MM / 3) * MM;
  const gridLike = s.pattern === 'grid' || s.pattern === 'dots' || s.pattern === 'mm';
  const mTop = gridLike ? 10 * MM * scale : 0;
  const mBottom = gridLike ? H - 7 * MM * scale : H;
  if (s.pattern === 'cornell') textLeft = Math.max(textLeft, cueW + 4 * MM);
  if (s.margin === 'left' || s.margin === 'both') {
    rules.push({ x1: mw, y1: mTop, x2: mw, y2: mBottom, width: Math.max(0.6, lw * 1.5), color: marginColor });
    textLeft = Math.max(textLeft, mw + 3.5 * MM);
  }
  if (s.margin === 'right' || s.margin === 'both') {
    rules.push({ x1: W - mw, y1: mTop, x2: W - mw, y2: mBottom, width: Math.max(0.6, lw * 1.5), color: marginColor });
    textRight = Math.min(textRight, W - mw - 3 * MM);
  }
  if (s.header) {
    const hy = top - 8 * MM - 2 * MM;
    rules.push({ x1: 0, y1: hy, x2: W, y2: hy, width: lw * 1.6, color: lineColor });
    rules.push({ x1: W * 0.62, y1: hy - 7 * MM, x2: W * 0.62, y2: hy, width: lw, color: LIGHT(lineColor, 0.2) });
  }
  if (s.holes) {
    const hx = (s.orientation === 'landscape' ? 0 : 0) + 7.5 * MM * scale;
    const n = small ? 2 : 4;
    const spacing = small ? 80 * MM : 80 * MM;
    const mid = H / 2;
    const ys = n === 4 ? [-1.5, -0.5, 0.5, 1.5].map((k) => mid + k * spacing) : [-0.5, 0.5].map((k) => mid + k * spacing);
    for (const cy of ys) if (cy > 8 * MM && cy < H - 8 * MM) circles.push({ cx: hx, cy, r: 2.75 * MM, color: [0.86, 0.86, 0.86] });
    textLeft = Math.max(textLeft, 16 * MM * scale);
  }
  if (textRight - textLeft < 40 * MM) textRight = textLeft + 40 * MM;
  if (!baselines.length) baselines.push(top);
  return { width: W, height: H, background, rules, circles, baselines, textLeft, textRight, pitch, textBottom, grid };
}
