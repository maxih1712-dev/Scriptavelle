// Einmalige Update-Vorstellung (2.3, §16).
//
// • Nur für bestehende Nutzer: Es gibt ein eigenes Dokument, das vor dem ersten Start dieser
//   Hauptversion auf diesem Gerät angelegt wurde. Neue Nutzer sehen sie nicht.
// • Nur in der Bibliothek (nicht beim direkten Dokumenteinstieg, nicht auf der Startseite).
// • Höchstens einmal je Hauptversion und Konto bzw. Gerät: „Schließen“ und „Ausprobieren“
//   speichern die Entscheidung in den persönlichen Einstellungen (mit Konto synchronisiert).
// • Über die Einstellungen jederzeit erneut aufrufbar.

import type { DocRecord } from './docs';
import { getPrefs, setPrefs } from './prefs';

export const UPDATE_INTRO_VERSION = '2.3';
const SINCE_KEY = `scriptavelle.updateIntro.since.${UPDATE_INTRO_VERSION}`;
/** Nach dem Ausprobieren: im Editor den Goodnotes-Dialog mit „Seiten auswählen“ öffnen */
export const TRY_PAGES_KEY = 'scriptavelle.tryPageSelection';

/** Ersten Start dieser Hauptversion merken (beim App-Start, vor dem ersten neuen Dokument). */
export function markVersionStart(now = Date.now()): number {
  try {
    const v = Number(localStorage.getItem(SINCE_KEY));
    if (v > 0) return v;
    localStorage.setItem(SINCE_KEY, String(now));
  } catch {
    /* ohne Speicher: keine Vorstellung */
  }
  return now;
}

function since(): number {
  try {
    return Number(localStorage.getItem(SINCE_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function shouldShowUpdateIntro(docs: readonly DocRecord[], seen = getPrefs().updateIntroSeen): boolean {
  if (seen === UPDATE_INTRO_VERSION) return false;
  const t = since();
  if (!t) return false;
  return docs.some((d) => !d.sample && !d.deletedAt && d.createdAt < t);
}

export function dismissUpdateIntro() {
  setPrefs({ updateIntroSeen: UPDATE_INTRO_VERSION });
}
