// Persönliche Einstellungen: Favoriten, zuletzt verwendete Schriften, eigene
// Presets und Vorlagen, Darstellung. Lokal in localStorage; mit Konto zusätzlich
// über die Cloud-Synchronisierung (siehe src/sync) abgeglichen.

import { useSyncExternalStore } from 'react';
import type { Settings } from '../engine/types';
import { sanitizeFolderProfiles, type FolderProfile } from './folderProfiles';

export type ThemePref = 'system' | 'light' | 'dark';

export interface HandPreset {
  id: string;
  name: string;
  /** Gespeicherte Handschrift-Einstellungen (Teilmenge von Settings). */
  values: Partial<Settings>;
  createdAt: number;
}

export interface PaperTemplate {
  id: string;
  name: string;
  values: Partial<Settings>;
  createdAt: number;
}

export interface FontTweak {
  /** Größenkorrektur in Prozent (100 = unverändert). */
  size: number;
  /** Wortabstand in Prozent (100 = unverändert). */
  wordSpacing: number;
}

/** auto = beim ersten Besuch vollständig, danach kurz (Standard). first = nur beim ersten Besuch. */
export type IntroMode = 'auto' | 'full' | 'short' | 'first' | 'off';
export const INTRO_MODES: IntroMode[] = ['auto', 'full', 'short', 'first', 'off'];

export type PreviewMode = 'standard' | 'document' | 'alphabet' | 'math' | 'custom';
export const PREVIEW_MODES: PreviewMode[] = ['standard', 'document', 'alphabet', 'math', 'custom'];

export interface Prefs {
  favoriteFonts: string[];
  recentFonts: string[];
  handPresets: HandPreset[];
  paperTemplates: PaperTemplate[];
  fontTweaks: Record<string, FontTweak>;
  previewText: string;
  /** Welcher Text in den Schriftproben steht. */
  previewMode: PreviewMode;
  theme: ThemePref;
  /** Eröffnungsanimation: automatisch, vollständig/kurz (je einmal pro Sitzung), nur beim ersten Besuch, aus. */
  introMode: IntroMode;
  /** Version der Intro-Einstellung (2 = mit „automatisch“; ältere „full“ waren nur der Standard). */
  introV: number;
  /** Intro bewusst gewählt – sonst gilt die Vorgabe des Owners (remoteConfig.introDefault). */
  introSet: boolean;
  introSound: boolean;
  /** Weihnachtsmodus für sich selbst ausschalten. */
  seasonalOff: boolean;
  /** Technische Fehlerberichte (ohne Dokumentinhalte) senden. */
  errorReports: boolean;
  dashboardView: 'grid' | 'list';
  /** Fachordner: Standard-Schreibprofil je Ordner-ID (§14A). */
  folderProfiles: Record<string, FolderProfile>;
  /** Hauptversion, deren Update-Vorstellung gesehen oder geschlossen wurde (z. B. „2.3“). */
  updateIntroSeen: string;
  /** Zeitpunkt der letzten Änderung (ms) – für die Synchronisierung. */
  updatedAt: number;
}

export const DEFAULT_PREFS: Prefs = {
  favoriteFonts: [],
  recentFonts: [],
  handPresets: [],
  paperTemplates: [],
  fontTweaks: {},
  previewText: '',
  previewMode: 'standard',
  theme: 'system',
  introMode: 'auto',
  introV: 2,
  introSet: false,
  introSound: false,
  seasonalOff: false,
  errorReports: false,
  dashboardView: 'grid',
  folderProfiles: {},
  updateIntroSeen: '',
  updatedAt: 0,
};

function introModeOf(o: Partial<Prefs> & { intro?: unknown }): IntroMode {
  const m = INTRO_MODES.includes(o.introMode as IntroMode) ? (o.introMode as IntroMode) : o.intro === false ? 'off' : 'auto';
  // Früher war „vollständig“ der Standard – ohne bewusste Wahl gilt jetzt „automatisch“
  return m === 'full' && o.introV !== 2 ? 'auto' : m;
}

const KEY = 'scriptavelle.prefs.v1';
const listeners = new Set<() => void>();
let current: Prefs = load();

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizePrefs(JSON.parse(raw));
  } catch {
    /* ignorieren */
  }
  return { ...DEFAULT_PREFS };
}

/** Prüft und bereinigt Einstellungen (auch aus der Cloud). */
export function sanitizePrefs(v: unknown): Prefs {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Prefs>;
  const strs = (a: unknown, max: number) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && x.length < 200).slice(0, max) : []);
  const list = <T extends { id: string; name: string }>(a: unknown, max: number): T[] =>
    Array.isArray(a)
      ? (a.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string').slice(0, max) as T[]).map((x) => ({
          ...x,
          name: x.name.slice(0, 80),
        }))
      : [];
  const tweaks: Record<string, FontTweak> = {};
  if (o.fontTweaks && typeof o.fontTweaks === 'object') {
    for (const [k, t] of Object.entries(o.fontTweaks).slice(0, 200)) {
      if (t && typeof t.size === 'number' && typeof t.wordSpacing === 'number')
        tweaks[k] = { size: clamp(t.size, 60, 160), wordSpacing: clamp(t.wordSpacing, 50, 200) };
    }
  }
  return {
    favoriteFonts: strs(o.favoriteFonts, 200),
    recentFonts: strs(o.recentFonts, 8),
    handPresets: list<HandPreset>(o.handPresets, 50),
    paperTemplates: list<PaperTemplate>(o.paperTemplates, 50),
    fontTweaks: tweaks,
    previewText: typeof o.previewText === 'string' ? o.previewText.slice(0, 120) : '',
    previewMode: PREVIEW_MODES.includes(o.previewMode as PreviewMode) ? (o.previewMode as PreviewMode) : o.previewText ? 'custom' : 'standard',
    theme: o.theme === 'light' || o.theme === 'dark' ? o.theme : 'system',
    introMode: introModeOf(o),
    introV: 2,
    introSet: o.introSet === true,
    introSound: o.introSound === true,
    seasonalOff: o.seasonalOff === true,
    errorReports: o.errorReports === true,
    dashboardView: o.dashboardView === 'list' ? 'list' : 'grid',
    folderProfiles: sanitizeFolderProfiles(o.folderProfiles),
    updateIntroSeen: typeof o.updateIntroSeen === 'string' && /^\d{1,2}\.\d{1,2}$/.test(o.updateIntroSeen) ? o.updateIntroSeen : '',
    updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : 0,
  };
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

export function getPrefs(): Prefs {
  return current;
}

/** Ändert Einstellungen. `fromSync` = Änderung kommt aus der Cloud (kein neuer Zeitstempel). */
export function setPrefs(patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>), fromSync = false) {
  const p = typeof patch === 'function' ? patch(current) : patch;
  if (!Object.keys(p).length) return;
  current = sanitizePrefs({ ...current, ...p, updatedAt: fromSync ? (p.updatedAt ?? current.updatedAt) : Date.now() });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* Speicher voll oder gesperrt */
  }
  listeners.forEach((l) => l());
}

export function subscribePrefs(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
}

export function toggleFavoriteFont(id: string) {
  setPrefs((p) => ({ favoriteFonts: p.favoriteFonts.includes(id) ? p.favoriteFonts.filter((x) => x !== id) : [id, ...p.favoriteFonts] }));
}

/** Favoriten umsortieren (Reihenfolge wird synchronisiert). */
export function moveFavoriteFont(id: string, delta: number) {
  setPrefs((p) => {
    const list = [...p.favoriteFonts];
    const i = list.indexOf(id);
    const j = Math.max(0, Math.min(list.length - 1, i + delta));
    if (i < 0 || i === j) return {};
    list.splice(i, 1);
    list.splice(j, 0, id);
    return { favoriteFonts: list };
  });
}

export function noteFontUsed(id: string) {
  setPrefs((p) => (p.recentFonts[0] === id ? {} : { recentFonts: [id, ...p.recentFonts.filter((x) => x !== id)].slice(0, 8) }));
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// Andere Tabs desselben Browsers
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      current = load();
      listeners.forEach((l) => l());
    }
  });
}
