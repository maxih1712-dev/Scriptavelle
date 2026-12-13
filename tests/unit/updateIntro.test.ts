// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

type U = typeof import('../../src/data/updateIntro');
type P = typeof import('../../src/data/prefs');
let U: U;
let P: P;
const doc = (createdAt: number, extra: Record<string, unknown> = {}) => ({ id: 'd' + createdAt, createdAt, sample: false, deletedAt: null, ...extra }) as never;

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  U = await import('../../src/data/updateIntro');
  P = await import('../../src/data/prefs');
});

describe('Update-Vorstellung 2.3 (§16)', () => {
  it('nur für bestehende Nutzer: eigenes Dokument von vor dem ersten Start dieser Version', () => {
    const t = U.markVersionStart(1000);
    expect(U.markVersionStart(5000)).toBe(t); // bleibt beim ersten Start
    expect(U.shouldShowUpdateIntro([doc(500)])).toBe(true);
    expect(U.shouldShowUpdateIntro([doc(2000)])).toBe(false); // neuer Nutzer
    expect(U.shouldShowUpdateIntro([doc(500, { sample: true })])).toBe(false);
    expect(U.shouldShowUpdateIntro([doc(500, { deletedAt: 1 })])).toBe(false);
  });
  it('höchstens einmal: Schließen speichert die Entscheidung', () => {
    U.markVersionStart(1000);
    U.dismissUpdateIntro();
    expect(P.getPrefs().updateIntroSeen).toBe('2.3');
    expect(U.shouldShowUpdateIntro([doc(500)])).toBe(false);
  });
  it('ungültige Werte werden verworfen', () => {
    expect(P.sanitizePrefs({ updateIntroSeen: '<b>' } as never).updateIntroSeen).toBe('');
    expect(P.sanitizePrefs({ updateIntroSeen: '2.3' } as never).updateIntroSeen).toBe('2.3');
  });
  it('mit Konto: auf einem Gerät gesehen = im Konto gesehen', async () => {
    const { mergePrefs } = await import('../../src/backend/sync');
    const base = P.sanitizePrefs({});
    expect(mergePrefs({ ...base, updateIntroSeen: '' }, { ...base, updateIntroSeen: '2.3' }).updateIntroSeen).toBe('2.3');
    expect(mergePrefs({ ...base, updateIntroSeen: '2.10' }, { ...base, updateIntroSeen: '2.3' }).updateIntroSeen).toBe('2.10');
  });
});
