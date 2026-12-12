// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { SNOOZE_MS, closeRecommendation, neverRecommend, pickRecommendation, resetRecommendationSession, snoozeRecommendations } from '../../src/data/recommend';

beforeEach(() => {
  localStorage.clear();
  resetRecommendationSession();
});

describe('Empfehlungen: höchstens eine pro Sitzung', () => {
  it('wählt die erste passende und bleibt in der Sitzung dabei', () => {
    expect(pickRecommendation(['install', 'account'])).toBe('install');
    expect(pickRecommendation(['install', 'account'])).toBe('install');
    // Konto-Hinweis stapelt sich nicht dazu
    expect(pickRecommendation(['account'])).toBeNull();
  });

  it('nach Schließen in derselben Sitzung keine weitere', () => {
    pickRecommendation(['install', 'account']);
    closeRecommendation();
    expect(pickRecommendation(['install', 'account'])).toBeNull();
    resetRecommendationSession(); // neue Sitzung
    expect(pickRecommendation(['install', 'account'])).toBe('install');
  });

  it('„Später“ pausiert alle aktiven Empfehlungen sieben Tage', () => {
    const now = 1_000_000;
    pickRecommendation(['install'], now);
    snoozeRecommendations(now);
    resetRecommendationSession();
    expect(pickRecommendation(['install', 'account'], now + SNOOZE_MS - 1)).toBeNull();
    resetRecommendationSession();
    expect(pickRecommendation(['install', 'account'], now + SNOOZE_MS + 1)).toBe('install');
  });

  it('„Nicht mehr anzeigen“ gilt dauerhaft nur für diese Empfehlung', () => {
    pickRecommendation(['install', 'account']);
    neverRecommend('install');
    resetRecommendationSession();
    expect(pickRecommendation(['install', 'account'])).toBe('account');
  });

  it('respektiert das „Später“ des Konto-Hinweises aus 2.0', () => {
    localStorage.setItem('scriptavelle.cloudHint.hidden', String(Date.now() + 86400_000));
    expect(pickRecommendation(['account'])).toBeNull();
  });
});
