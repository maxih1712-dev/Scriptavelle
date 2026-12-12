// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { hasOwnWork, hasUsedMarker, markUsed, neutralGoesToOverview } from '../../src/start';

describe('Startentscheidung', () => {
  beforeEach(() => localStorage.clear());
  it('unveränderte Beispiele und Papierkorb zählen nicht als eigene Arbeit', () => {
    expect(hasOwnWork([{ sample: true }, { deletedAt: 5 }])).toBe(false);
    expect(hasOwnWork([{ sample: false }])).toBe(true);
  });
  it('Erstbesuch im Browser → Startseite, Web-App → Übersicht', () => {
    expect(neutralGoesToOverview([], false)).toBe(false);
    expect(neutralGoesToOverview([], true)).toBe(true);
  });
  it('Marker nach Editorstart führt künftig zur Übersicht', () => {
    expect(hasUsedMarker()).toBe(false);
    markUsed();
    expect(hasUsedMarker()).toBe(true);
    expect(neutralGoesToOverview([], false)).toBe(true);
  });
  it('2.0-Nutzer ohne Marker, aber mit Dokumenten → Übersicht', () => {
    expect(neutralGoesToOverview([{ sample: false }], false)).toBe(true);
  });
});
