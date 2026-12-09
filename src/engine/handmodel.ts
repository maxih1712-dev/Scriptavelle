// Hierarchisches Schreibmodell der Scriptavelle-Handschrift-Engine.
//
// Statt jeden Buchstaben unabhängig zu verwackeln (wirkt künstlich), entstehen
// Abweichungen auf vier Ebenen, die zusammenwirken:
//
//   Schreiber  – feste Gewohnheiten pro Zeichen (dieses „e“ immer etwas kleiner,
//                bevorzugte Formvariante …), abgeleitet aus Seed + Schrift
//   Absatz     – Grundneigung, Größe, Druck, Tempo des Absatzes
//   Zeile      – Grundlinie als glatte Kurve, Schreibtempo und Stiftdruck als
//                langsam veränderliche Verläufe entlang der Zeile
//   Zeichen    – kleine, mit den Nachbarn korrelierte Abweichungen
//
// Alle Werte sind reproduzierbar: Sie hängen nur vom Dokument-Seed, der
// Schrift und dem jeweiligen Inhalt ab.

import { hashString, mix, Rng } from './rng';

/** Glattes Rauschen mit Streuung ≈ 1. `t` in beliebigen Einheiten, `wavelengths` in denselben Einheiten. */
export function smoothNoise(seed: number, wavelengths: number[]): (t: number) => number {
  const r = new Rng(seed);
  const parts = wavelengths.map((w, i) => ({
    f: (1 / w) * (0.8 + r.next() * 0.4),
    ph: r.next(),
    a: 1 / (i + 1),
  }));
  const norm = Math.sqrt(parts.reduce((s, p) => s + (p.a * p.a) / 2, 0)) || 1;
  return (t: number) => {
    let v = 0;
    for (const p of parts) v += p.a * Math.sin(2 * Math.PI * (t * p.f + p.ph));
    return v / norm;
  };
}

export interface CharHabit {
  /** relative Größe (1 = normal) */
  scale: number;
  /** zusätzliche Scherung (tan) */
  shear: number;
  /** senkrechte Verschiebung in x-Höhen */
  dy: number;
  /** bevorzugte Formvariante (1 … variants) */
  preferred: number;
}

export interface ParagraphModel {
  /** Neigungsabweichung (tan) */
  slant: number;
  /** relative Größenabweichung */
  size: number;
  /** Tempo-Grundwert (−1 … +1) */
  speed: number;
  /** Druck-Grundwert (−1 … +1) */
  pressure: number;
  /** relative Abweichung des Wortabstands im Absatz */
  spacing: number;
}

export interface LineModel {
  /** Grundlinienabweichung in pt an Position x (pt, Seitenkoordinaten) */
  dy(x: number): number;
  /** Steigung der Grundlinie (tan) an Position x */
  tan(x: number): number;
  /** Schreibtempo an Position x, Streuung ≈ 1 (positiv = schneller) */
  speed(x: number): number;
  /** Stiftdruck an Position x, Streuung ≈ 1 */
  pressure(x: number): number;
}

export interface HandModelOptions {
  seed: number;
  fontKey: string;
  /** 0 … 1 */
  naturalness: number;
  irregularity: number;
  wobble: number;
  /** Millimeter in pt */
  mm: number;
  /** Zeilenabstand relativ zu 8 mm */
  pitchFactor: number;
  variants: number;
}

export class HandModel {
  private habits = new Map<string, CharHabit>();
  private writer: number;
  private o: HandModelOptions;
  constructor(o: HandModelOptions) {
    this.o = o;
    this.writer = mix(o.seed ^ hashString(o.fontKey));
  }

  /** Gewohnheiten des „Schreibers“ für ein Zeichen. */
  habit(ch: string): CharHabit {
    let h = this.habits.get(ch);
    if (h) return h;
    const r = new Rng(mix(hashString(ch) ^ this.writer));
    const irr = this.o.irregularity;
    const letter = /\p{L}/u.test(ch);
    h = {
      scale: 1 + r.gauss() * (letter ? 0.04 : 0.025) * irr,
      shear: r.gauss() * 0.035 * irr,
      dy: r.gauss() * 0.025 * irr,
      preferred: 1 + Math.floor(r.next() * this.o.variants),
    };
    this.habits.set(ch, h);
    return h;
  }

  /**
   * Formvariante für ein Vorkommen: meist die Lieblingsform des Schreibers,
   * manchmal eine andere; direkt aufeinanderfolgende gleiche Zeichen werden
   * nie identisch geschrieben.
   */
  variant(ch: string, r: Rng, previous: number | null): number {
    const n = this.o.variants;
    if (this.o.irregularity <= 0.02) return 0;
    const h = this.habit(ch);
    const loyalty = 0.55 - this.o.irregularity * 0.3;
    let v = r.next() < loyalty ? h.preferred : 1 + Math.floor(r.next() * n);
    if (previous !== null && v === previous) v = (v % n) + 1;
    return v;
  }

  paragraph(key: string): ParagraphModel {
    const r = new Rng(mix(hashString(`P|${key}`) ^ this.writer));
    const nat = this.o.naturalness;
    return {
      slant: r.gauss() * 0.022 * nat,
      size: r.gauss() * 0.012 * nat,
      speed: r.gauss() * 0.35 * nat,
      pressure: r.gauss() * 0.4,
      spacing: r.gauss() * 0.05 * nat,
    };
  }

  line(key: string, startX: number, para: ParagraphModel): LineModel {
    const { mm, wobble, naturalness: nat, pitchFactor } = this.o;
    const r = new Rng(mix(hashString(`L|${key}`) ^ this.writer));
    const slope = r.gauss() * 0.0028 * wobble; // ≈ ±0.16°
    const offset = r.gauss() * 0.14 * mm * wobble * pitchFactor;
    // Grundlinie: langsame Welle (≈ 4–9 cm) plus kleinere Unruhe
    const bn = smoothNoise(r.next() * 4294967296, [70 * mm, 28 * mm, 11 * mm]);
    const amp = 0.22 * mm * wobble * pitchFactor;
    const sn = smoothNoise(r.next() * 4294967296, [55 * mm, 18 * mm]);
    const pn = smoothNoise(r.next() * 4294967296, [40 * mm, 12 * mm, 5 * mm]);
    const h = 0.5 * mm;
    const dy = (x: number) => offset + (x - startX) * slope + bn(x) * amp;
    return {
      dy,
      tan: (x: number) => slope + ((bn(x + h) - bn(x - h)) * amp) / (2 * h),
      speed: (x: number) => sn(x) * (0.35 + nat * 0.65) + para.speed,
      pressure: (x: number) => pn(x) * 0.8 + para.pressure,
    };
  }
}

/** Korrelierte Abweichungen innerhalb eines Wortes (Einheit: x-Höhen entlang des Wortes). */
export function wordNoise(seed: number) {
  return {
    dy: smoothNoise(mix(seed ^ 0x1b873593), [2.6, 1.1]),
    rot: smoothNoise(mix(seed ^ 0xcc9e2d51), [3.2, 1.4]),
    size: smoothNoise(mix(seed ^ 0xe6546b64), [2.2, 0.9]),
    gap: smoothNoise(mix(seed ^ 0x85ebca6b), [1.7, 0.8]),
  };
}
