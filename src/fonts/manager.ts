import { HandFont, loadHarfBuzz } from '../engine/hb';
import { DEFAULT_PROFILE, type FontProfile } from '../engine/layout';
import { fontStore, type StoredFont } from '../storage';
import { BUILTIN_FONTS } from './registry';

export interface FontEntry {
  id: string;
  name: string;
  description: string;
  custom: boolean;
  profile: FontProfile;
}

export const CUSTOM_PREFIX = 'eigene:';

export function builtinEntries(): FontEntry[] {
  return BUILTIN_FONTS.map((f) => ({ id: f.id, name: f.name, description: f.description, custom: false, profile: f.profile }));
}

export function customEntry(f: Pick<StoredFont, 'id' | 'name' | 'fileName'>): FontEntry {
  return { id: f.id, name: f.name, description: `Eigene Schrift · ${f.fileName}`, custom: true, profile: DEFAULT_PROFILE };
}

const cache = new Map<string, Promise<HandFont>>();
/** Schriften, die nicht dauerhaft gespeichert werden konnten (nur diese Sitzung). */
const sessionFonts = new Map<string, StoredFont>();

export function loadFont(id: string): Promise<HandFont> {
  let p = cache.get(id);
  if (!p) {
    p = (async () => {
      const hb = await loadHarfBuzz();
      if (id.startsWith(CUSTOM_PREFIX)) {
        const stored = sessionFonts.get(id) ?? (await fontStore.get(id).catch(() => undefined));
        if (!stored) throw new Error('Die eigene Schrift wurde auf diesem Gerät nicht gefunden.');
        return new HandFont(hb, id, stored.data);
      }
      const def = BUILTIN_FONTS.find((f) => f.id === id);
      if (!def) throw new Error(`Unbekannte Schrift: ${id}`);
      const res = await fetch(`${import.meta.env.BASE_URL}fonts/${def.file}`);
      if (!res.ok) throw new Error(`Schrift konnte nicht geladen werden (${res.status}).`);
      return new HandFont(hb, id, await res.arrayBuffer(), def.variations);
    })();
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

const GERMAN = 'äöüÄÖÜß';

export interface ImportResult {
  entry: FontEntry;
  warning?: string;
}

/** Prüft und speichert eine eigene TTF/OTF-Datei. Wirft verständliche Fehler. */
export async function importFontFile(file: File): Promise<ImportResult> {
  const lower = file.name.toLowerCase();
  if (file.size > 30 * 1024 * 1024) throw new Error('Die Datei ist größer als 30 MB und wird nicht geladen.');
  const data = await file.arrayBuffer();
  const head = new Uint8Array(data.slice(0, 4));
  const tag = String.fromCharCode(...head);
  if (tag === 'wOFF' || tag === 'wOF2') {
    throw new Error('WOFF-Webschriften werden nicht unterstützt. Bitte eine TTF- oder OTF-Datei wählen.');
  }
  const okTag = tag === 'OTTO' || tag === 'true' || tag === 'ttcf' || (head[0] === 0 && head[1] === 1 && head[2] === 0 && head[3] === 0);
  if (!okTag) {
    throw new Error(
      lower.endsWith('.ttf') || lower.endsWith('.otf')
        ? 'Diese Datei ist beschädigt oder keine gültige Schriftdatei.'
        : 'Bitte eine Schriftdatei im Format TTF oder OTF auswählen.',
    );
  }
  const hb = await loadHarfBuzz();
  const id = `${CUSTOM_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  let font: HandFont;
  try {
    font = new HandFont(hb, id, data);
  } catch (e) {
    throw new Error(`Die Schrift kann nicht gelesen werden: ${(e as Error).message}`);
  }
  // Probe: Umrisse vorhanden?
  const probe = font.shape('a');
  if (probe.missing || font.outline(probe.glyphs[0].id).cmds.length === 0) {
    throw new Error('Die Schrift enthält keine darstellbaren Buchstaben.');
  }
  const name = file.name.replace(/\.(ttf|otf|ttc)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Eigene Schrift';
  const stored: StoredFont = { id, name, fileName: file.name, data, addedAt: Date.now() };
  let persisted = true;
  try {
    await fontStore.put(stored);
  } catch {
    persisted = false;
    sessionFonts.set(id, stored);
  }
  cache.set(id, Promise.resolve(font));
  const missing = font.missingChars(GERMAN);
  const notes: string[] = [];
  if (missing.length) notes.push(`In dieser Schrift fehlen die Zeichen ${missing.join(' ')}. Sie erscheinen als leere Kästchen.`);
  if (!persisted) notes.push('Diese Ansicht erlaubt kein dauerhaftes Speichern: Die Schrift gilt nur bis zum Neuladen.');
  return {
    entry: customEntry(stored),
    warning: notes.length ? `Hinweis: ${notes.join(' ')}` : undefined,
  };
}

export async function listCustomFonts(): Promise<FontEntry[]> {
  let all: StoredFont[] = [];
  try {
    all = await fontStore.all();
  } catch {
    /* IndexedDB nicht verfügbar */
  }
  return [...all, ...sessionFonts.values()].sort((a, b) => a.addedAt - b.addedAt).map(customEntry);
}

export async function removeCustomFont(id: string) {
  sessionFonts.delete(id);
  cache.delete(id);
  try {
    await fontStore.remove(id);
  } catch {
    /* nur Sitzung */
  }
}
