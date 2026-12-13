// Scriptavelle Quick: „Text einfügen“ aus der Übersicht.
//
// Die Zwischenablage wird nur nach einer echten Nutzeraktion gelesen (nie beim Laden).
// Ohne Berechtigung, ohne API oder bei leerer Zwischenablage zeigt die Oberfläche ein
// Einfügefeld (PasteSheet). Ein Dokument entsteht erst, wenn Text vorliegt – und pro
// Vorgang genau eines, auch bei doppeltem Antippen.

import { convertClipboard } from '../engine/paste';
import { normalizeText } from '../engine/parse';
import { DEFAULT_SETTINGS, migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import { STARTERS } from './starters';
import { allDocs, createDoc, folderProfileFor, type DocRecord } from './docs';

export type ClipboardResult = { status: 'ok'; text: string } | { status: 'empty' | 'denied' | 'unsupported' };

/** Liest Text (und, wenn möglich, HTML für Tabellen und Fettschrift) aus der Zwischenablage. */
export async function readClipboardText(): Promise<ClipboardResult> {
  const cb = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (!cb || (typeof cb.read !== 'function' && typeof cb.readText !== 'function')) return { status: 'unsupported' };
  let plain = '';
  let html = '';
  try {
    if (typeof cb.read === 'function') {
      try {
        const items = await cb.read();
        for (const it of items) {
          if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
          if (it.types.includes('text/plain')) plain = await (await it.getType('text/plain')).text();
        }
      } catch (e) {
        if (typeof cb.readText !== 'function') throw e;
        plain = await cb.readText();
      }
    } else plain = await cb.readText();
  } catch {
    return { status: 'denied' };
  }
  const text = normalizeText(convertClipboard(plain, html));
  return text.trim() ? { status: 'ok', text } : { status: 'empty' };
}

/**
 * Schreibprofil für neue eingefügte Dokumente: die Darstellung des zuletzt bearbeiteten
 * eigenen Dokuments (Schrift, Stil, Stift, Papier) mit neuer Variante. Ohne eigenes Dokument
 * die Werkseinstellung (liniertes Blatt).
 */
export function lastProfileSettings(docs: readonly DocRecord[] = allDocs()): Settings {
  const last = docs.filter((d) => !d.deletedAt && !d.sample).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const base = last ? { ...last.settings } : ({ ...DEFAULT_SETTINGS, ...STARTERS[0].settings } as Settings);
  const { seed: _seed, ...rest } = base as Settings & { seed?: number };
  void _seed;
  return rest as Settings;
}

/**
 * Einstellungen für den Schnellstart (§12): Fachprofil des gewählten Ordners vor dem
 * persönlichen Standard (zuletzt bearbeitetes Blatt) vor der Werkseinstellung. Mit festem
 * Seed, damit Vorschau, Export und das spätere Dokument identisch aussehen.
 */
export function quickSettings(folderId: string | null, seed: number): Settings {
  const prof = folderProfileFor(folderId);
  return migrateSettings({ ...lastProfileSettings(), ...(prof ?? {}), seed } as unknown as Record<string, unknown>);
}

let inFlight: Promise<DocRecord> | null = null;

/** Legt genau ein Dokument aus eingefügtem Text an (parallele Aufrufe teilen sich das Ergebnis). */
export function createFromPastedText(text: string, init: Partial<DocRecord> = {}): Promise<DocRecord> {
  if (inFlight) return inFlight;
  // Fachordner-Profil vor persönlichem Standard (zuletzt bearbeitetes Blatt)
  const prof = init.settings ? null : folderProfileFor(init.folderId);
  const run = createDoc({ ...init, text, settings: init.settings ?? (prof ? { ...lastProfileSettings(), ...prof } : lastProfileSettings()) });
  inFlight = run;
  const clear = () => {
    // kurz sperren: schnelles zweites Antippen nach dem Öffnen erzeugt keine Dublette
    window.setTimeout(() => {
      if (inFlight === run) inFlight = null;
    }, 1000);
  };
  run.then(clear, clear);
  return run;
}
