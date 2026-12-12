// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetModules();
});

describe('Persönliche Einstellungen je Konto (geteilte Geräte)', () => {
  it('merkt Gast-Favoriten, leert sie fürs Konto und stellt sie nach dem Abmelden wieder her', async () => {
    const prefs = await import('../../src/data/prefs');
    const own = await import('../../src/data/prefsOwner');
    own.initPrefsOwner(null);
    prefs.setPrefs({ favoriteFonts: ['gast'], theme: 'dark' });
    expect(own.switchPrefsOwner('A')).toBe('entered');
    expect(prefs.getPrefs().favoriteFonts).toEqual([]);
    expect(prefs.getPrefs().theme).toBe('dark'); // Geräte-Einstellung bleibt
    prefs.setPrefs({ favoriteFonts: ['konto-a'], handPresets: [{ id: 'p', name: 'Profil A', values: {}, createdAt: 1 }] });
    expect(own.switchPrefsOwner(null)).toBe('left');
    expect(prefs.getPrefs().favoriteFonts).toEqual(['gast']);
    expect(prefs.getPrefs().handPresets).toEqual([]);
  });

  it('übernimmt Gast-Favoriten nur nach Zustimmung, danach keine Gastdaten mehr', async () => {
    const prefs = await import('../../src/data/prefs');
    const own = await import('../../src/data/prefsOwner');
    own.initPrefsOwner(null);
    prefs.setPrefs({ favoriteFonts: ['gast'] });
    own.switchPrefsOwner('A');
    expect(own.hasPersonalContent(own.guestPrefsStash())).toBe(true);
    prefs.setPrefs({ favoriteFonts: ['konto'] });
    own.adoptGuestPrefs();
    expect(prefs.getPrefs().favoriteFonts).toEqual(['konto', 'gast']);
    expect(own.guestPrefsStash()).toBeNull();
    own.switchPrefsOwner(null);
    expect(prefs.getPrefs().favoriteFonts).toEqual([]);
  });

  it('verschiebt nichts, wenn eine Sitzung beim Start wiederhergestellt wird (ältere Installation)', async () => {
    const prefs = await import('../../src/data/prefs');
    const own = await import('../../src/data/prefsOwner');
    prefs.setPrefs({ favoriteFonts: ['schon-im-konto'] });
    expect(own.switchPrefsOwner('A')).toBe('same');
    expect(prefs.getPrefs().favoriteFonts).toEqual(['schon-im-konto']);
  });
});

describe('Rücksprung nach Anmeldung', () => {
  it('merkt nur erlaubte Ziele und nie Token-Adressen', async () => {
    const r = await import('../../src/data/authReturn');
    r.rememberReturn({ path: 'doc/3829ef61-caf5-4ad1-93dc-dce2ebdd6f33' });
    expect(r.peekReturn()?.path).toBe('doc/3829ef61-caf5-4ad1-93dc-dce2ebdd6f33');
    r.rememberReturn({ path: 'access_token=abc&type=recovery' });
    expect(r.peekReturn()).toBeNull();
    r.rememberReturn({ path: 'konto/anmelden' });
    expect(r.peekReturn()).toBeNull();
    r.rememberReturn({ path: 'start/ordner:1', reopen: 'install-guide' });
    expect(r.peekReturn()).toMatchObject({ label: 'Zurück zur Übersicht', reopen: 'install-guide' });
  });

  it('springt zum Ziel zurück und öffnet die Anleitung genau einmal wieder', async () => {
    const r = await import('../../src/data/authReturn');
    r.rememberReturn({ path: 'einstellungen', reopen: 'install-guide' });
    r.finishAuth();
    expect(location.hash).toBe('#/einstellungen');
    expect(r.peekReturn()).toBeNull();
    expect(r.consumeReopen('install-guide')).toBe(true);
    expect(r.consumeReopen('install-guide')).toBe(false);
  });

  it('verfällt nach 30 Minuten', async () => {
    const r = await import('../../src/data/authReturn');
    r.rememberReturn({ path: 'einstellungen' });
    const t = JSON.parse(sessionStorage.getItem('scriptavelle.auth.return')!);
    sessionStorage.setItem('scriptavelle.auth.return', JSON.stringify({ ...t, at: Date.now() - 31 * 60_000 }));
    expect(r.peekReturn()).toBeNull();
  });
});
