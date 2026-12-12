// Kontextwechsel zur Anmeldung oder Registrierung: Wer aus dem Editor, der
// Übersicht oder der Home-Bildschirm-Anleitung kommt, landet danach wieder dort.
// Der Entwurf bleibt dabei unangetastet auf dem Gerät (der Editor speichert beim
// Verlassen). Gespeichert wird nur der Pfad – nie Passwörter, Codes oder Tokens.

import { navigate, routes } from '../router';
import { getDoc } from './docs';

const KEY = 'scriptavelle.auth.return';
const REOPEN = 'scriptavelle.auth.reopen';
const MAX_AGE = 30 * 60_000;

export type Reopen = 'install-guide';
export interface ReturnTarget {
  path: string;
  /** Kurzer Text für „Zurück zu …“ */
  label: string;
  /** Dokumenttitel, wenn aus dem Editor */
  docTitle?: string;
  reopen?: Reopen;
  at: number;
}

/** Nur diese Ziele sind erlaubt (kein Rücksprung auf fremde oder Token-Adressen). */
const ALLOWED = /^(doc\/[A-Za-z0-9_-]{1,80}|start(\/[^?#&=]{1,120})?|einstellungen|willkommen)$/;

export function currentPath(): string {
  return typeof location === 'undefined' ? '' : location.hash.replace(/^#\/?/, '').split('?')[0];
}

function labelFor(path: string): { label: string; docTitle?: string } {
  if (path.startsWith('doc/')) {
    const d = getDoc(decodeURIComponent(path.slice(4)));
    const t = d?.title || 'Ohne Titel';
    return { label: `Zurück zu „${t.length > 32 ? `${t.slice(0, 31)}…` : t}“`, docTitle: t };
  }
  if (path === 'einstellungen') return { label: 'Zurück zu den Einstellungen' };
  if (path === 'willkommen') return { label: 'Zurück zur Startseite' };
  return { label: 'Zurück zur Übersicht' };
}

/** Ziel für nach der Anmeldung merken (oder löschen, wenn es keins gibt). */
export function rememberReturn(opts: { path?: string; reopen?: Reopen } = {}) {
  try {
    const path = opts.path ?? currentPath();
    if (!ALLOWED.test(path)) return sessionStorage.removeItem(KEY);
    const t: ReturnTarget = { path, ...labelFor(path), reopen: opts.reopen, at: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* privater Modus */
  }
}

export function peekReturn(): ReturnTarget | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY) || 'null') as ReturnTarget | null;
    if (!t || typeof t.path !== 'string' || !ALLOWED.test(t.path) || Date.now() - t.at > MAX_AGE) return null;
    return t;
  } catch {
    return null;
  }
}

export function clearReturn() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* egal */
  }
}

/** Zur Anmeldung oder Registrierung wechseln und den Rückweg merken. */
export function goToAccount(tab: 'anmelden' | 'registrieren', opts: { reopen?: Reopen } = {}) {
  rememberReturn(opts);
  navigate(routes.account(tab));
}

/**
 * Nach erfolgreicher Anmeldung oder Registrierung zum gemerkten Ziel. Ohne Ziel
 * `fallback` (Standard: Übersicht); `null` bleibt auf der aktuellen Seite.
 */
export function finishAuth(fallback: string | null = routes.dashboard()) {
  const t = peekReturn();
  clearReturn();
  if (t?.reopen) {
    try {
      sessionStorage.setItem(REOPEN, t.reopen);
    } catch {
      /* egal */
    }
  }
  const to = t?.path ?? fallback;
  if (to) navigate(to === 'willkommen' ? routes.dashboard() : to);
}

/** Abbrechen: ohne Anmeldung zurück zum Ausgangspunkt. */
export function cancelAuth() {
  const t = peekReturn();
  clearReturn();
  navigate(t?.path ?? routes.dashboard());
}

/** Einmalig: soll nach dem Rücksprung etwas wieder geöffnet werden? */
export function consumeReopen(what: Reopen): boolean {
  try {
    if (sessionStorage.getItem(REOPEN) !== what) return false;
    sessionStorage.removeItem(REOPEN);
    return true;
  } catch {
    return false;
  }
}
