import { hexToRgb } from './settings';
import type { PaperCircle, PaperGeometry, PaperRule, Settings } from './types';

export const MM = 72 / 25.4;
export const A4_W = 210 * MM;
export const A4_H = 297 * MM;

export function pageSize(s: Pick<Settings, 'format' | 'orientation'>): { w: number; h: number } {
  const [w, h] = s.format === 'A5' ? [148, 210] : [210, 297];
  return s.orientation === 'landscape' ? { w: h * MM, h: w * MM } : { w: w * MM, h: h * MM };
}

export interface LineSpacingOption {
  value: number;
  label: string;
}

/** Sinnvolle Zeilenabstände für das gewählte Muster. */
export function lineSpacingOptions(pattern: Settings['pattern'], grid: number): LineSpacingOption[] {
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
  const small = s.format === 'A5';
  const scale = small ? 0.8 : 1;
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
  if (s.pattern === 'grid' || s.pattern === 'dots') {
    const g = s.gridSize * MM;
    const gridTop = 10 * MM * scale;
    // Schreiblinien liegen auf Kästchenlinien
    let y = gridTop + Math.ceil((top - gridTop) / g - 1e-6) * g;
    for (; y <= bottom + 1e-6; y += pitch) baselines.push(y);
    const gx0 = 10 * MM * scale;
    const nx = Math.floor((W - 2 * gx0) / g + 1e-6);
    const x0 = (W - nx * g) / 2;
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
  const mTop = s.pattern === 'grid' || s.pattern === 'dots' ? 10 * MM * scale : 0;
  const mBottom = s.pattern === 'grid' || s.pattern === 'dots' ? H - 7 * MM * scale : H;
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
  return { width: W, height: H, background, rules, circles, baselines, textLeft, textRight, pitch };
}
