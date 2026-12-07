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
// Linien glätten: sanfte Knicke (Vektorisierung) runden, echte Ecken behalten

export function smoothCorners(pts: Pt[], maxTurnDeg = 38, rounds = 2): Pt[] {
  let cur = pts;
  for (let r = 0; r < rounds; r++) {
    if (cur.length < 3) return cur;
    const out: Pt[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      const [a, b, c] = [cur[i - 1], cur[i], cur[i + 1]];
      const v1 = [b[0] - a[0], b[1] - a[1]];
      const v2 = [c[0] - b[0], c[1] - b[1]];
      const l1 = Math.hypot(v1[0], v1[1]);
      const l2 = Math.hypot(v2[0], v2[1]);
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2 || 1);
      const turn = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      if (turn > maxTurnDeg || l1 < 2 || l2 < 2) {
        out.push(b);
        continue;
      }
      const k1 = Math.min(0.25, 10 / l1);
      const k2 = Math.min(0.25, 10 / l2);
      out.push([b[0] - v1[0] * k1, b[1] - v1[1] * k1], [b[0] + v2[0] * k2, b[1] + v2[1] * k2]);
    }
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Einsturz: starre Körper mit Schwerkraft, Trägheit, Aufprall, Stapeln und Kippen

export interface Body {
  /** Umriss relativ zum Schwerpunkt (dicht abgetastet, für den Bodenkontakt). */
  local: Pt[];
  /** Ruhelage des Schwerpunkts. */
  c0: Pt;
  /** halbe Strichbreite (Linien) bzw. 0 (Flächen). */
  r: number;
  /** Zeitpunkt (s ab Einsturzbeginn), an dem sich der Körper löst. */
  start: number;
  /** Turmteile kippen vorher starr um den Drehpunkt, alles andere zittert. */
  tower: boolean;
  /** Masse (relativ): schwere Teile werden weniger stark herumgeworfen. */
  mass: number;
  /** Anfangsstoß beim Lösen (Einheiten/s), z. B. vom kippenden Turm mitgerissen. */
  kick?: Pt;
  /** zusätzliche Anfangsdrehung (rad/s). */
  spin?: number;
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

export interface Impact {
  t: number;
  x: number;
  y: number;
  v: number;
  tower: boolean;
}

/**
 * Liefert je Körper ein Float32Array mit (x, y, Winkel) pro Bild sowie die Aufpralle.
 * Alle Körper laufen im Gleichschritt: was zur Ruhe kommt, wird Teil eines Höhenprofils,
 * auf dem spätere Teile landen – so entsteht ein Trümmerhaufen statt einer flachen Linie.
 */
export function simulate(bodies: Body[], o: SimOpts): { tracks: Float32Array[]; impacts: Impact[] } {
  const frames = Math.ceil(o.duration * o.fps) + 1;
  const sub = 4;
  const dt = 1 / o.fps / sub;
  const rand = rng(o.seed);
  const BIN = 7;
  const nb = Math.ceil((o.right - o.left) / BIN) + 2;
  const surf = new Float32Array(nb);
  for (let i = 0; i < nb; i++) surf[i] = o.floor - Math.sin(i * 1.7) * 2.5 - Math.sin(i * 0.31) * 4;
  const binOf = (x: number) => Math.min(nb - 1, Math.max(0, Math.floor((x - o.left) / BIN)));
  const impacts: Impact[] = [];
  const tracks = bodies.map(() => new Float32Array(frames * 3));
  const st = bodies.map((b) => ({
    x: b.c0[0],
    y: b.c0[1],
    a: 0,
    vx: 0,
    vy: 0,
    va: 0,
    live: false,
    frozen: false,
    rest: 0,
    hits: 0,
    ph: [rand() * 6.28, rand() * 6.28, rand() * 6.28],
    inertia: b.local.reduce((s, p) => s + p[0] * p[0] + p[1] * p[1], 0) / Math.max(1, b.local.length) + 80,
  }));
  const pre = (b: Body, s: (typeof st)[number], t: number): [number, number, number] => {
    if (b.tower) {
      const k = Math.min(1, t / o.tiltDur);
      // erst kaum merklich, dann immer schneller (wie ein kippender Körper)
      const th = o.tilt * (k * k * (0.35 + 0.65 * k));
      const rx = b.c0[0] - o.pivot[0];
      const ry = b.c0[1] - o.pivot[1];
      const c = Math.cos(th);
      const sn = Math.sin(th);
      return [o.pivot[0] + rx * c - ry * sn, o.pivot[1] + rx * sn + ry * c, th];
    }
    // Zittern nimmt zu, je näher der Moment des Lösens kommt
    const amp = 2.2 * Math.min(1, Math.max(0, t / Math.max(0.2, b.start))) ** 2;
    return [b.c0[0] + amp * Math.sin(31 * t + s.ph[0]), b.c0[1] + amp * 0.6 * Math.sin(23 * t + s.ph[1]), amp * 0.004 * Math.sin(19 * t + s.ph[2])];
  };
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < sub; k++) {
      const t = (f * sub + k) * dt;
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const s = st[i];
        if (s.frozen) continue;
        if (!s.live) {
          if (t < b.start) {
            [s.x, s.y, s.a] = pre(b, s, t);
            continue;
          }
          s.live = true;
          const [px, py, pa] = pre(b, s, b.start);
          const [qx, qy, qa] = pre(b, s, b.start + 0.01);
          const m = 1 / Math.sqrt(Math.max(0.3, b.mass));
          s.vx = (qx - px) / 0.01 + (b.kick?.[0] ?? 0) + (rand() - 0.5) * 70 * m;
          s.vy = (qy - py) / 0.01 + (b.kick?.[1] ?? 0) - rand() * 50 * m;
          s.va = (qa - pa) / 0.01 + (b.spin ?? 0) + ((rand() - 0.5) * 2.2 * m * 9000) / s.inertia;
        }
        s.vy += o.g * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.a += s.va * dt;
        // Kontakt mit Boden bzw. Trümmerhaufen
        const c = Math.cos(s.a);
        const sn = Math.sin(s.a);
        let pen = 0;
        for (const p of b.local) {
          const wx = s.x + p[0] * c - p[1] * sn;
          const d = s.y + p[0] * sn + p[1] * c + b.r - surf[binOf(wx)];
          if (d > pen) pen = d;
        }
        if (pen > 0) {
          s.y -= Math.min(pen, 7);
          let sx = 0;
          let n = 0;
          for (const p of b.local) {
            const wx = s.x + p[0] * c - p[1] * sn;
            if (s.y + p[0] * sn + p[1] * c + b.r > surf[binOf(wx)] - 3) {
              sx += wx;
              n++;
            }
          }
          if (s.vy > 0) {
            if (s.vy > 230 && s.hits < 2) {
              impacts.push({ t, x: n ? sx / n : s.x, y: n ? surf[binOf(sx / n)] : s.y, v: s.vy, tower: b.tower });
              s.hits++;
            }
            s.vy = s.vy > 150 ? -s.vy * (0.22 + 0.12 / Math.sqrt(Math.max(0.3, b.mass))) : 0;
            s.vx *= 0.74;
            s.va *= 0.5;
          }
          // Hebel: liegt der Schwerpunkt neben der Auflage, kippt das Teil darüber
          const lever = n ? s.x - sx / n : 0;
          if (Math.abs(lever) > 1.5) s.va += ((o.g * lever) / (s.inertia + lever * lever)) * dt;
          s.vx *= 1 - 5.5 * dt;
          s.va *= 1 - 3.8 * dt;
          if (Math.abs(s.vx) < 14 && Math.abs(s.vy) < 14 && Math.abs(s.va) < 0.18) s.rest += dt;
          else s.rest = 0;
          if (s.rest > 0.14) {
            // zur Ruhe gekommen: wird Teil des Haufens
            s.frozen = true;
            for (const p of b.local) {
              const wx = s.x + p[0] * c - p[1] * sn;
              const wy = s.y + p[0] * sn + p[1] * c - b.r;
              const j = binOf(wx);
              surf[j] = Math.min(surf[j], Math.max(wy, surf[j] - 22));
            }
          }
        }
        if (s.x < o.left) {
          s.x = o.left;
          s.vx = Math.abs(s.vx) * 0.4;
        } else if (s.x > o.right) {
          s.x = o.right;
          s.vx = -Math.abs(s.vx) * 0.4;
        }
      }
    }
    for (let i = 0; i < bodies.length; i++) {
      tracks[i][f * 3] = st[i].x;
      tracks[i][f * 3 + 1] = st[i].y;
      tracks[i][f * 3 + 2] = st[i].a;
    }
  }
  return { tracks, impacts };
}

/** Dichte Abtastung eines Umrisses (offen oder geschlossen) im Abstand `step`. */
export function densify(pts: Pt[], step: number, closed = false): Pt[] {
  const src = closed ? [...pts, pts[0]] : pts;
  const n = Math.max(2, Math.ceil(polyLen(src) / step) + 1);
  return resample(src, n);
}

/**
 * Zeitlupe: bildet Echtzeit auf Simulationszeit ab. Um `at` (Echtzeit-Sekunden) läuft
 * die Simulation für einen Moment nur mit `(1 - depth)` facher Geschwindigkeit.
 */
export function timeWarp(realDur: number, fps: number, at: number, width: number, depth: number) {
  const n = Math.ceil(realDur * fps) + 2;
  const table = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const r = (i - 0.5) / fps;
    table[i] = table[i - 1] + (1 - depth * Math.exp(-(((r - at) / width) ** 2))) / fps;
  }
  const toSim = (r: number) => {
    const f = Math.min(n - 1, Math.max(0, r * fps));
    const i = Math.floor(f);
    const j = Math.min(n - 1, i + 1);
    return table[i] + (table[j] - table[i]) * (f - i);
  };
  const toReal = (s: number) => {
    let i = 0;
    while (i < n - 1 && table[i + 1] < s) i++;
    const span = table[Math.min(n - 1, i + 1)] - table[i] || 1;
    return (i + (s - table[i]) / span) / fps;
  };
  return { toSim, toReal, simDur: table[n - 1] };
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
