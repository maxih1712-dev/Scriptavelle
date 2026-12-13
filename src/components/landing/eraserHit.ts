// Trefferprüfung des Radierers der Startseiten-Demo (Seitenkoordinaten in pt).
import type { InkStroke } from '../../export/gnInk';

/** Abstand Punkt–Strecke (alles in pt). */
function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Trifft ein Radierer (Kreis um x,y mit Radius r, in pt) den Strich? */
export function strokeHit(s: InkStroke, x: number, y: number, r: number): boolean {
  const p = s.pts;
  const reach = r + s.width / 2;
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 0; i + 3 < p.length; i += 2) if (distSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
  return false;
}
