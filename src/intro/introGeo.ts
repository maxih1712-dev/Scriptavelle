// Geometrie-Helfer für die Eröffnungsanimation.

export type Pt = [number, number];

export function toPts(flat: number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
}

export function polyLen(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

export function pathD(pts: Pt[]): string {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + pts[i][0].toFixed(1) + ' ' + pts[i][1].toFixed(1);
  return d;
}

/** MHL-Monogramm (Studio-Zeichen von MHL Interactive) im Bühnenraum 1200 × 600. */
export const MONOGRAM_D = 'M420 380L420 140L490 268L560 140L560 380M560 262L680 262M680 140L680 380L780 380';
