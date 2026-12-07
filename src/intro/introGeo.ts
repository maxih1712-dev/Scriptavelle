// Geometrie und vorberechnete Physik für die Eröffnungsanimation.
// Alles ist deterministisch (fester Zufallsstartwert), damit die Animation bei
// jedem Abspielen gleich aussieht und sich pausieren/fortsetzen lässt.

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

/** Verteilt `k` Punkte gleichmäßig (nach Bogenlänge) auf einer Polylinie. */
export function resample(pts: Pt[], k: number): Pt[] {
  if (pts.length === 1) return Array.from({ length: k }, () => [pts[0][0], pts[0][1]] as Pt);
  const total = polyLen(pts);
  const out: Pt[] = [];
  let seg = 1;
  let acc = 0;
  for (let i = 0; i < k; i++) {
    const want = (total * i) / (k - 1);
    while (seg < pts.length - 1 && acc + segLen(pts, seg) < want) {
      acc += segLen(pts, seg);
      seg++;
    }
    const sl = segLen(pts, seg) || 1;
    const t = Math.min(1, Math.max(0, (want - acc) / sl));
    const a = pts[seg - 1];
    const b = pts[seg];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function segLen(pts: Pt[], i: number) {
  return Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
}

export function pathD(pts: Pt[]): string {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += (i ? 'L' : 'M') + pts[i][0].toFixed(1) + ' ' + pts[i][1].toFixed(1);
  return d;
}

export function centroid(pts: Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

/** Kleiner, schneller Zufallsgenerator mit Startwert (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// MHL-Monogramm (im Koordinatenraum des Logos, 1200 × 572)

/** Striche des Monogramms in Zeichenreihenfolge: M, H (teilt sich den Stamm), L. */
export const MONOGRAM: [Pt, Pt][] = [
  [[420, 380], [420, 140]],
  [[420, 140], [490, 268]],
  [[490, 268], [560, 140]],
  [[560, 140], [560, 380]],
  [[560, 262], [680, 262]],
  [[680, 140], [680, 380]],
  [[680, 380], [780, 380]],
];
export const MONOGRAM_D = 'M420 380L420 140L490 268L560 140L560 380M560 262L680 262M680 140L680 380L780 380';

/**
 * Teilt die Monogramm-Striche in `n` lückenlos aneinanderliegende Teilstücke
 * (Anzahl je Strich proportional zur Länge) – jedes Logo-Linienstück wird
 * später zu genau einem dieser Teilstücke.
 */
export function monogramSlots(n: number): [Pt, Pt][] {
  const lens = MONOGRAM.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  const total = lens.reduce((s, l) => s + l, 0);
  const raw = lens.map((l) => Math.max(1, (l / total) * n));
  const counts = raw.map((r) => Math.max(1, Math.floor(r)));
  let left = n - counts.reduce((s, c) => s + c, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) counts[order[j][1]]++;
  while (left < 0) {
    const i = counts.indexOf(Math.max(...counts));
    counts[i]--;
    left++;
  }
  const slots: [Pt, Pt][] = [];
  MONOGRAM.forEach(([a, b], i) => {
    const c = counts[i];
    for (let k = 0; k < c; k++) {
      const t0 = k / c;
      const t1 = (k + 1) / c;
      slots.push([
        [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0],
        [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1],
      ]);
    }
  });
  return slots;
}

// ---------------------------------------------------------------------------
// Einsturz: starre Körper mit Schwerkraft, Drehung, Aufprall und Kippen

export interface Body {
  /** Umriss relativ zum Schwerpunkt (für den Bodenkontakt). */
  local: Pt[];
  /** Ruhelage des Schwerpunkts. */
  c0: Pt;
  /** halbe Strichbreite (Linien) bzw. 0 (Flächen). */
  r: number;
  /** Zeitpunkt (s ab Einsturzbeginn), an dem sich der Körper löst. */
  start: number;
  /** Turmteile kippen vorher starr um den Drehpunkt, alles andere zittert. */
  tower: boolean;
}

export interface SimOpts {
  duration: number;
  fps: number;
  floor: number;
  left: number;
  right: number;
  g: number;
  pivot: Pt;
  /** Kippwinkel des Turms (rad, negativ = nach links) am Ende der Kippphase. */
  tilt: number;
  tiltDur: number;
  seed: number;
}

/** Liefert je Körper ein Float32Array mit (x, y, Winkel) pro Bild. */
export function simulate(bodies: Body[], o: SimOpts): Float32Array[] {
  const frames = Math.ceil(o.duration * o.fps) + 1;
  const sub = 4;
  const dt = 1 / o.fps / sub;
  const rand = rng(o.seed);
  return bodies.map((b) => {
    const out = new Float32Array(frames * 3);
    const ph = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
    const inertia = b.local.reduce((s, p) => s + p[0] * p[0] + p[1] * p[1], 0) / Math.max(1, b.local.length) + 60;
    const floor = o.floor - rand() * 26;
    let x = b.c0[0];
    let y = b.c0[1];
    let a = 0;
    let vx = 0;
    let vy = 0;
    let va = 0;
    let live = false;
    const pre = (t: number): [number, number, number] => {
      if (b.tower) {
        const k = Math.min(1, t / o.tiltDur);
        const th = o.tilt * k * k;
        const rx = b.c0[0] - o.pivot[0];
        const ry = b.c0[1] - o.pivot[1];
        const c = Math.cos(th);
        const s = Math.sin(th);
        return [o.pivot[0] + rx * c - ry * s, o.pivot[1] + rx * s + ry * c, th];
      }
      const amp = 1.8 * Math.min(1, t / 0.5);
      return [b.c0[0] + amp * Math.sin(29 * t + ph[0]), b.c0[1] + amp * 0.7 * Math.sin(23 * t + ph[1]), amp * 0.0045 * Math.sin(19 * t + ph[2])];
    };
    for (let f = 0; f < frames; f++) {
      for (let s = 0; s < sub; s++) {
        const t = (f * sub + s) * dt;
        if (!live) {
          if (t < b.start) {
            [x, y, a] = pre(t);
            continue;
          }
          live = true;
          const [px, py, pa] = pre(b.start);
          const [qx, qy, qa] = pre(b.start + 0.01);
          vx = (qx - px) / 0.01 + (rand() - 0.5) * 90;
          vy = (qy - py) / 0.01 - rand() * 70;
          va = (qa - pa) / 0.01 + (rand() - 0.5) * 2.6;
        }
        vy += o.g * dt;
        x += vx * dt;
        y += vy * dt;
        a += va * dt;
        // Bodenkontakt: tiefster Punkt (mit Strichbreite) und Auflagebereich
        const c = Math.cos(a);
        const sn = Math.sin(a);
        let maxY = -Infinity;
        for (const p of b.local) maxY = Math.max(maxY, y + p[0] * sn + p[1] * c);
        maxY += b.r;
        if (maxY > floor) {
          y -= maxY - floor;
          let sx = 0;
          let n = 0;
          for (const p of b.local) {
            if (y + p[0] * sn + p[1] * c + b.r > floor - 3) {
              sx += x + p[0] * c - p[1] * sn;
              n++;
            }
          }
          if (vy > 0) {
            vy = vy > 140 ? -vy * 0.32 : 0;
            vx *= 0.78;
            va *= 0.55;
          }
          const lever = n ? x - sx / n : 0;
          if (Math.abs(lever) > 1.5) va += ((o.g * lever) / (inertia + lever * lever)) * dt;
          vx *= 1 - 5 * dt;
          va *= 1 - 3.5 * dt;
        }
        if (x < o.left) {
          x = o.left;
          vx = Math.abs(vx) * 0.4;
        } else if (x > o.right) {
          x = o.right;
          vx = -Math.abs(vx) * 0.4;
        }
      }
      out[f * 3] = x;
      out[f * 3 + 1] = y;
      out[f * 3 + 2] = a;
    }
    return out;
  });
}

/** Zustand eines Körpers zum Zeitpunkt t (lineare Interpolation zwischen Bildern). */
export function sample(track: Float32Array, t: number, fps: number): [number, number, number] {
  const n = track.length / 3;
  const f = Math.min(n - 1, Math.max(0, t * fps));
  const i = Math.floor(f);
  const j = Math.min(n - 1, i + 1);
  const k = f - i;
  return [
    track[i * 3] + (track[j * 3] - track[i * 3]) * k,
    track[i * 3 + 1] + (track[j * 3 + 1] - track[i * 3 + 1]) * k,
    track[i * 3 + 2] + (track[j * 3 + 2] - track[i * 3 + 2]) * k,
  ];
}

/** Lokale Punkte in Weltkoordinaten (nach Drehung um den Schwerpunkt). */
export function place(local: Pt[], x: number, y: number, a: number): Pt[] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return local.map((p) => [x + p[0] * c - p[1] * s, y + p[0] * s + p[1] * c] as Pt);
}
