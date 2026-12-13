// Trefferprüfung der Radierer-Demo auf der Startseite.
import { describe, expect, it } from 'vitest';
import { strokeHit } from '../../src/components/landing/eraserHit';
import type { InkStroke } from '../../src/export/gnInk';

const s = (pts: number[], width = 1): InkStroke => ({ pts, width, color: [0, 0, 1] });

describe('Radierer-Demo: Trefferprüfung', () => {
  it('trifft einen Strich innerhalb von Radius plus halber Strichbreite', () => {
    const line = s([0, 0, 10, 0], 2);
    expect(strokeHit(line, 5, 3.9, 3)).toBe(true);
    expect(strokeHit(line, 5, 4.1, 3)).toBe(false);
  });
  it('misst bis zu den Endpunkten, nicht zur verlängerten Geraden', () => {
    const line = s([0, 0, 10, 0]);
    expect(strokeHit(line, 13, 0, 2)).toBe(false);
    expect(strokeHit(line, 12, 0, 2)).toBe(true);
  });
  it('behandelt einzelne Punkte (i-Punkte, Umlaute)', () => {
    expect(strokeHit(s([5, 5]), 6, 5, 1)).toBe(true);
    expect(strokeHit(s([5, 5]), 8, 5, 1)).toBe(false);
  });
});
