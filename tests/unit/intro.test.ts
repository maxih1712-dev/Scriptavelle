import { describe, expect, it } from 'vitest';
import { monogramSlots, polyLen, resample, simulate, type Body } from '../../src/intro/introGeo';
import { ART } from '../../src/intro/introArt';

describe('Eröffnungsanimation – Geometrie', () => {
  it('Logo-Daten sind vollständig zerlegt', () => {
    expect(ART.pieces.length).toBeGreaterThan(40);
    expect(ART.letters.length).toBe(25);
    expect(new Set(ART.pieces.map((p) => p.g))).toEqual(new Set(['base', 'building', 'tower']));
  });

  it('Monogramm-Teilstücke: genau eins je Linienstück, lückenlos', () => {
    for (const n of [7, 20, ART.pieces.length]) expect(monogramSlots(n)).toHaveLength(n);
    const total = monogramSlots(55).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    expect(total).toBeCloseTo(240 * 3 + Math.hypot(70, 128) * 2 + 120 + 100, 0);
  });

  it('Neuabtastung erhält die Länge einer Geraden', () => {
    const r = resample([[0, 0], [100, 0]], 14);
    expect(r).toHaveLength(14);
    expect(polyLen(r)).toBeCloseTo(100, 5);
  });

  it('Einsturz ist deterministisch und landet auf dem Boden', () => {
    const bodies: Body[] = [{ local: [[-50, 0], [50, 0]], c0: [600, 200], r: 9, start: 0.2, tower: false, mass: 1 }];
    const opts = { duration: 2, fps: 60, floor: 600, left: 0, right: 1200, g: 2400, pivot: [466, 164] as [number, number], tilt: -0.3, tiltDur: 0.9, seed: 3 };
    const a = simulate(bodies, opts).tracks[0];
    const b = simulate(bodies, opts).tracks[0];
    expect(Array.from(a)).toEqual(Array.from(b));
    const lastY = a[a.length - 2];
    expect(lastY).toBeGreaterThan(540);
    expect(lastY).toBeLessThanOrEqual(600);
  });
});
