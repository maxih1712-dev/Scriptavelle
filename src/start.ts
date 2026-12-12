// Startentscheidung, App-Teil (Gegenstück zu public/boot.js).
//
// boot.js entscheidet synchron anhand kleiner Marker im localStorage. Für Nutzer von
// Version 2.0, die noch keinen Marker haben, prüft die App beim neutralen Start einmal
// asynchron die lokale Bibliothek und setzt den Marker nach.

const USED_KEY = 'scriptavelle.used';

/** Merkt sich, dass auf diesem Gerät schon gearbeitet wurde (Editor geöffnet, Dokument angelegt). */
export function markUsed(): void {
  try {
    if (!localStorage.getItem(USED_KEY)) localStorage.setItem(USED_KEY, String(Date.now()));
  } catch {
    /* kein beschreibbarer Speicher – die asynchrone Prüfung greift beim nächsten Start erneut */
  }
}

export function hasUsedMarker(): boolean {
  try {
    return !!localStorage.getItem(USED_KEY);
  } catch {
    return false;
  }
}

/** Läuft die App als Web-App vom Home-Bildschirm? */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

interface DocLike {
  sample?: boolean;
  deletedAt?: number | null;
  createdAt?: number;
  updatedAt?: number;
}

/** Zählt eigene Arbeit: alles außer unveränderten Beispielen und Papierkorb. */
export function hasOwnWork(docs: readonly DocLike[]): boolean {
  return docs.some((d) => !d.deletedAt && !d.sample);
}

/**
 * Entscheidung für den neutralen Start (#/ ohne Pfad), wenn boot.js keine Weiterleitung
 * ausgelöst hat: true → Übersicht, false → öffentliche Startseite.
 */
export function neutralGoesToOverview(docs: readonly DocLike[], standalone = isStandalone()): boolean {
  return standalone || hasUsedMarker() || hasOwnWork(docs);
}
