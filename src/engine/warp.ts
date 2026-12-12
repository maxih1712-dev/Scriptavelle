// Leichte, glatte Verformung von Glyphenumrissen. Jede Glyphe bekommt mehrere
// reproduzierbare Formvarianten, damit wiederkehrende Buchstaben (a, e, s …)
// nicht identisch aussehen. Die Verformung ist niederfrequent und klein –
// Buchstaben bleiben lesbar, Verbindungen verbundener Schriften bleiben an
// den Anschlussstellen unverändert.

import { mix, Rng } from './rng';
import type { GlyphOutline, PathCmd } from './types';

export const VARIANTS = 6;

interface WarpParams {
  shear: number;
  sx: number;
  sy: number;
  ax: number;
  fx: number;
  px: number;
  ay: number;
  fy: number;
  py: number;
  top: number;
}

const cache = new Map<string, GlyphOutline>();

function params(seed: number, amount: number): WarpParams {
  const r = new Rng(seed);
  return {
    shear: r.gauss() * 0.075 * amount,
    sx: 1 + r.gauss() * 0.05 * amount,
    sy: 1 + r.gauss() * 0.06 * amount,
    ax: r.gauss() * 0.022 * amount,
    fx: 0.7 + r.next() * 1.2,
    px: r.next(),
    ay: r.gauss() * 0.022 * amount,
    fy: 0.7 + r.next() * 1.2,
    py: r.next(),
    top: r.gauss() * 0.1 * amount,
  };
}

/**
 * @param key      eindeutiger Schlüssel (Schrift|Glyphe|Variante|Stärke)
 * @param base     Originalumriss (Schrifteinheiten, y nach oben)
 * @param upem     Einheiten pro Geviert
 * @param xHeight  x-Höhe in Schrifteinheiten
 * @param advance  Vorschubbreite (für das Ausblenden an den Anschlussstellen)
 * @param connected verbundene Schreibschrift
 */
export function warpedOutline(
  key: string,
  base: GlyphOutline,
  variant: number,
  amount: number,
  upem: number,
  xHeight: number,
  advance: number,
  connected: boolean,
  glyphSeed: number,
): GlyphOutline {
  if (!variant || amount <= 0 || !base.cmds.length) return base;
  const hit = cache.get(key);
  if (hit) return hit;
  const T = warpTransform(base, variant, amount, upem, xHeight, advance, connected, glyphSeed);
  const cmds: PathCmd[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const acc = (x: number, y: number) => {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const c of base.cmds) {
    if (c.t === 'Z') {
      cmds.push(c);
      continue;
    }
    const v = c.v.slice() as number[];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [nx, ny] = T(v[i], v[i + 1]);
      v[i] = nx;
      v[i + 1] = ny;
      acc(nx, ny);
    }
    cmds.push({ t: c.t, v } as PathCmd);
  }
  const out: GlyphOutline = { cmds, bbox: [x0, y0, x1, y1] };
  if (cache.size > 30000) cache.clear();
  cache.set(key, out);
  return out;
}

/** Punktabbildung der Formvariante – dieselbe für Umrisse und Stiftpfade. */
export function warpTransform(
  base: GlyphOutline,
  variant: number,
  amount: number,
  upem: number,
  xHeight: number,
  advance: number,
  connected: boolean,
  glyphSeed: number,
): (x: number, y: number) => [number, number] {
  const p = params(mix(glyphSeed * 31 + variant * 7919), amount);
  const [bx0, , bx1] = base.bbox;
  const cx = (bx0 + bx1) / 2;
  const span = Math.max(1, advance || bx1 - bx0);
  const fade = (x: number): number => {
    if (!connected) return 1;
    const t = (x - Math.min(0, bx0)) / Math.max(span, 1);
    const e = 0.2;
    if (t <= 0 || t >= 1) return 0;
    if (t < e) return Math.sin(((t / e) * Math.PI) / 2) ** 2;
    if (t > 1 - e) return Math.sin((((1 - t) / e) * Math.PI) / 2) ** 2;
    return 1;
  };
  const T = (x: number, y: number): [number, number] => {
    const w = fade(x);
    let nx = cx + (x - cx) * p.sx + p.shear * y;
    let ny = y * p.sy;
    if (y > xHeight) ny += (y - xHeight) * p.top;
    nx += p.ax * upem * Math.sin(2 * Math.PI * ((y / upem) * p.fx + p.px));
    ny += p.ay * upem * Math.sin(2 * Math.PI * ((x / upem) * p.fy + p.py));
    return [x + (nx - x) * w, y + (ny - y) * w];
  };
  return T;
}
