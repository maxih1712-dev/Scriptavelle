import { describe, expect, it } from 'vitest';
import { paperLabel } from '../../src/data/quickLayout';
import { DEFAULT_SETTINGS, PAPER_PRESETS } from '../../src/engine/settings';
import type { Settings } from '../../src/engine/types';

const withPreset = (id: string, extra: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...PAPER_PRESETS.find((p) => p.id === id)!.values, paperPreset: id, ...extra } as Settings);

describe('Papierbezeichnung im Schnellstart', () => {
  it('nennt die Vorlage, solange das Blatt zu ihr passt', () => {
    const s = withPreset('liniert8');
    expect(paperLabel(s)).toBe(PAPER_PRESETS.find((p) => p.id === 'liniert8')!.label);
  });
  it('beschreibt das tatsächliche Papier, wenn Muster oder Abstand abweichen', () => {
    expect(paperLabel(withPreset('liniert8', { pattern: 'grid', gridSize: 5 }))).toBe('Kariert 5 mm');
    expect(paperLabel(withPreset('liniert8', { lineSpacing: 9.5 }))).toBe('Liniert 9,5 mm');
    expect(paperLabel({ ...DEFAULT_SETTINGS, paperPreset: '', pattern: 'blank' } as Settings)).toBe('Blanko');
  });
});
