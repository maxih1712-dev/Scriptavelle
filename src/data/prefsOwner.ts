// Persönliche Einstellungen (Favoriten, Schreibprofile, Papiervorlagen,
// Schriftanpassungen, Vorschautext) gehören dem, der gerade angemeldet ist.
// Auf geteilten Schul-iPads sieht nach dem Abmelden niemand die Profile des
// vorherigen Kontos, und Gast-Einstellungen wandern nur nach Zustimmung ins Konto.
// Geräte-Einstellungen (Darstellung, Intro, Ansicht) bleiben unberührt.

import { DEFAULT_PREFS, getPrefs, setPrefs, type Prefs } from './prefs';

const OWNER_KEY = 'scriptavelle.prefs.owner';
const GUEST_KEY = 'scriptavelle.prefs.guest';
const GUEST = 'guest';

export const PERSONAL_KEYS = ['favoriteFonts', 'recentFonts', 'handPresets', 'paperTemplates', 'fontTweaks', 'previewText', 'previewMode', 'folderProfiles'] as const;
export type PersonalPrefs = Pick<Prefs, (typeof PERSONAL_KEYS)[number]>;

function personalOf(p: Prefs): PersonalPrefs {
  return Object.fromEntries(PERSONAL_KEYS.map((k) => [k, p[k]])) as unknown as PersonalPrefs;
}
const emptyPersonal = (): PersonalPrefs => personalOf({ ...DEFAULT_PREFS });

/** Hat der Gast etwas Eigenes angelegt, das man übernehmen könnte? */
export function hasPersonalContent(p: Partial<PersonalPrefs> | null | undefined): boolean {
  return !!p && ((p.favoriteFonts?.length ?? 0) > 0 || (p.handPresets?.length ?? 0) > 0 || (p.paperTemplates?.length ?? 0) > 0 || Object.keys(p.fontTweaks ?? {}).length > 0 || Object.keys(p.folderProfiles ?? {}).length > 0);
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* Speicher gesperrt */
  }
}

/** Gemerkte Gast-Einstellungen (während ein Konto angemeldet ist). */
export function guestPrefsStash(): PersonalPrefs | null {
  try {
    const raw = read(GUEST_KEY);
    return raw ? ({ ...emptyPersonal(), ...JSON.parse(raw) } as PersonalPrefs) : null;
  } catch {
    return null;
  }
}

/** Ältere Installationen ohne Kennung: der beim Start vorhandene Zustand gehört dem Startkonto. */
export function initPrefsOwner(uid: string | null) {
  if (read(OWNER_KEY) === null) write(OWNER_KEY, uid ?? GUEST);
}

/**
 * Beim Wechsel des angemeldeten Kontos aufrufen. Gibt 'entered' zurück, wenn ein
 * Konto die Einstellungen übernimmt (der Sync lädt dann dessen Stand), 'left'
 * nach dem Abmelden (Gast-Stand wiederhergestellt), sonst 'same'.
 */
export function switchPrefsOwner(uid: string | null): 'entered' | 'left' | 'same' {
  const owner = read(OWNER_KEY);
  const me = uid ?? GUEST;
  if (owner === null) {
    // Sitzung wird beim Start wiederhergestellt: nichts verschieben
    write(OWNER_KEY, me);
    return 'same';
  }
  if (owner === me) return 'same';
  if (uid) {
    if (owner === GUEST) {
      const g = personalOf(getPrefs());
      write(GUEST_KEY, hasPersonalContent(g) || g.recentFonts.length ? JSON.stringify(g) : null);
    }
    setPrefs({ ...emptyPersonal() }, true);
    write(OWNER_KEY, uid);
    return 'entered';
  }
  setPrefs({ ...emptyPersonal(), ...(guestPrefsStash() ?? {}) }, true);
  write(GUEST_KEY, null);
  write(OWNER_KEY, GUEST);
  return 'left';
}

/** Gast-Favoriten und -Profile ins angemeldete Konto übernehmen (nach Zustimmung). */
export function adoptGuestPrefs() {
  const g = guestPrefsStash();
  if (!g) return;
  setPrefs((p) => {
    const byId = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
    return {
      favoriteFonts: [...p.favoriteFonts, ...g.favoriteFonts.filter((x) => !p.favoriteFonts.includes(x))],
      handPresets: byId(p.handPresets, g.handPresets),
      paperTemplates: byId(p.paperTemplates, g.paperTemplates),
      fontTweaks: { ...g.fontTweaks, ...p.fontTweaks },
    };
  });
  write(GUEST_KEY, null);
}

