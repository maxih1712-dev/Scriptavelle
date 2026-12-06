// Übernahme aus „Schreibblatt“ (Version vor Scriptavelle): Der letzte Entwurf
// aus localStorage wird einmalig zu einem Dokument in der Bibliothek.

import { migrateSettings } from '../engine/settings';
import { SAMPLE_TEXT } from '../sample';
import { allDocs, createDoc } from './docs';

const LEGACY_KEY = 'schreibblatt.v1';
const DONE_KEY = 'scriptavelle.migrated.v1';

export async function migrateLegacyDraft() {
  try {
    if (localStorage.getItem(DONE_KEY)) return;
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    return;
  }
  if (allDocs().length) return;
  let legacy: { text?: unknown; isSample?: unknown; settings?: unknown } | null = null;
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    legacy = raw ? JSON.parse(raw) : null;
  } catch {
    legacy = null;
  }
  const settings = migrateSettings((legacy?.settings ?? null) as Record<string, unknown> | null);
  if (legacy && typeof legacy.text === 'string' && legacy.isSample === false && legacy.text.trim()) {
    await createDoc({ text: legacy.text, settings });
  }
  // Beispiel zum Ausprobieren
  await createDoc({ text: SAMPLE_TEXT, title: 'Beispiel: Mathe-Hausaufgabe', titleLocked: true, sample: true, settings: { ...settings, seed: 1 } });
}
