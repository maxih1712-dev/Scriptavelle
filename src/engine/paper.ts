import type { MarginKind, PaperGeometry, PaperKind, PaperRule } from './types';

export const MM = 72 / 25.4;
export const A4_W = 210 * MM;
export const A4_H = 297 * MM;

const RULE_COLOR: [number, number, number] = [0.62, 0.68, 0.76];
const GRID_COLOR: [number, number, number] = [0.66, 0.74, 0.82];
const MARGIN_COLOR: [number, number, number] = [0.86, 0.33, 0.33];

/** Erste Grundlinie und letzte erlaubte Grundlinie (mm). Unterlängen der
 *  letzten Zeile haben darunter noch mindestens 15 mm Platz. */
const FIRST_BASELINE_MM = 25;
const LAST_BASELINE_MM = 282;
const GRID_MM = 5;
const GRID_TOP_MM = 10;
const GRID_BOTTOM_MM = 290;
const GRID_LEFT_MM = 10;
const GRID_RIGHT_MM = 200;
const MARGIN_LEFT_MM = 25;
const MARGIN_RIGHT_MM = 185;

export interface LineSpacingOption {
  value: number;
  label: string;
}

export function lineSpacingOptions(paper: PaperKind): LineSpacingOption[] {
  if (paper === 'grid') {
    return [
      { value: 5, label: 'Jede Kästchenreihe (5 mm)' },
      { value: 10, label: 'Jede zweite Reihe (10 mm)' },
    ];
  }
  return [
    { value: 7, label: 'Eng (7 mm)' },
    { value: 8, label: 'Normal (8 mm)' },
    { value: 9, label: 'Weit (9 mm)' },
    { value: 10, label: 'Sehr weit (10 mm)' },
  ];
}

export function normalizeLineSpacing(paper: PaperKind, value: number): number {
  const opts = lineSpacingOptions(paper);
  if (opts.some((o) => o.value === value)) return value;
  return paper === 'grid' ? 10 : 8;
}

export function buildPaper(paper: PaperKind, spacingMm: number, margin: MarginKind): PaperGeometry {
  const pitchMm = normalizeLineSpacing(paper, spacingMm);
  const rules: PaperRule[] = [];
  const baselines: number[] = [];
  const hair = 0.45; // pt
  for (let y = FIRST_BASELINE_MM; y <= LAST_BASELINE_MM + 1e-6; y += pitchMm) {
    baselines.push(y * MM);
  }

  if (paper === 'lined') {
    for (const b of baselines) {
      rules.push({ x1: 0, y1: b, x2: A4_W, y2: b, width: hair, color: RULE_COLOR });
    }
  } else if (paper === 'grid') {
    for (let y = GRID_TOP_MM; y <= GRID_BOTTOM_MM + 1e-6; y += GRID_MM) {
      rules.push({ x1: GRID_LEFT_MM * MM, y1: y * MM, x2: GRID_RIGHT_MM * MM, y2: y * MM, width: 0.4, color: GRID_COLOR });
    }
    for (let x = GRID_LEFT_MM; x <= GRID_RIGHT_MM + 1e-6; x += GRID_MM) {
      rules.push({ x1: x * MM, y1: GRID_TOP_MM * MM, x2: x * MM, y2: GRID_BOTTOM_MM * MM, width: 0.4, color: GRID_COLOR });
    }
  }

  const top = paper === 'grid' ? GRID_TOP_MM * MM : 0;
  const bottom = paper === 'grid' ? GRID_BOTTOM_MM * MM : A4_H;
  let textLeft = 20 * MM;
  let textRight = 192 * MM;
  if (margin === 'left' || margin === 'both') {
    rules.push({ x1: MARGIN_LEFT_MM * MM, y1: top, x2: MARGIN_LEFT_MM * MM, y2: bottom, width: 0.7, color: MARGIN_COLOR });
    textLeft = (MARGIN_LEFT_MM + 3.5) * MM;
  }
  if (margin === 'right' || margin === 'both') {
    rules.push({ x1: MARGIN_RIGHT_MM * MM, y1: top, x2: MARGIN_RIGHT_MM * MM, y2: bottom, width: 0.7, color: MARGIN_COLOR });
    textRight = (MARGIN_RIGHT_MM - 3) * MM;
  }
  return { width: A4_W, height: A4_H, rules, baselines, textLeft, textRight, pitch: pitchMm * MM };
}
