import { getActiveUser, pendingDeletes, savePendingDeletes } from '../data/docs';
import { HandFont, loadHarfBuzz, type GlyphFont } from '../engine/hb';
import { DEFAULT_PROFILE, type FontProfile } from '../engine/layout';
import { fontStore, handStore, type StoredFont } from '../storage';
import { DrawnFont, type HandwritingSet } from './drawn';
import { BUILTIN_FONTS, type FontTag } from './registry';

export interface FontEntry {
  id: string;
  name: string;
  description: string;
  family?: string;
  custom: boolean;
  drawn?: boolean;
  profile: FontProfile;
  tags: FontTag[];
  pen?: string;
  author?: string;
  licenseName?: string;
  licenseFile?: string;
}

export const CUSTOM_PREFIX = 'eigene:';
export const DRAWN_PREFIX = 'hand:';

export function builtinEntries(): FontEntry[] {
  return BUILTIN_FONTS.filter((f) => !f.hidden).map((f) => ({
    id: f.id,
    name: f.name,
    description: f.description,
    family: f.family,
    custom: false,
    profile: f.profile,
    tags: f.tags,
    pen: f.pen,
    author: f.author,
    licenseName: f.licenseName,
    licenseFile: f.license,
  }));
}

export function customEntry(f: Pick<StoredFont, 'id' | 'name' | 'fileName'>): FontEntry {
  return { id: f.id, name: f.name, description: `Eigene Schrift · ${f.fileName}`, custom: true, profile: DEFAULT_PROFILE, tags: [] };
}

export function drawnEntry(h: Pick<HandwritingSet, 'id' | 'name' | 'glyphs' | 'source'>): FontEntry {
  const chars = new Set(h.glyphs.map((g) => g.ch)).size;
  const scan = h.source === 'scan';
  return { id: h.id, name: h.name, description: `${scan ? 'Eingescannte Handschrift' : 'Selbst geschrieben'} · ${chars} Zeichen`, custom: true, drawn: !scan, profile: { wordSpacing: 1, connected: false, sizeAdjust: 1 }, tags: [] };
}

const dataCache = new Map<string, Promise<ArrayBuffer>>();
const fontCache = new Map<string, Promise<GlyphFont>>();
/** Schriften, die nicht dauerhaft gespeichert werden konnten (nur diese Sitzung). */
const sessionFonts = new Map<string, StoredFont>();
const sessionHands = new Map<string, HandwritingSet>();

function fontData(id: string): Promise<ArrayBuffer> {
  let p = dataCache.get(id);
  if (!p) {
    p = (async () => {
      if (id.startsWith(CUSTOM_PREFIX)) {
        const stored = sessionFonts.get(id) ?? (await fontStore.get(id).catch(() => undefined));
        if (!stored) throw new Error('Die eigene Schrift wurde auf diesem Gerät nicht gefunden.');
        return stored.data;
      }
      const def = BUILTIN_FONTS.find((f) => f.id === id);
      if (!def) throw new Error(`Unbekannte Schrift: ${id}`);
      let res: Response;
      try {
        res = await fetch(`${import.meta.env.BASE_URL}fonts/${def.file}`);
      } catch {
        throw new Error(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? `„${def.name}“ ist offline noch nicht verfügbar. Öffne sie einmal mit Internet oder mache in den Einstellungen unter „App & Offline“ alle Handschriften offline verfügbar.`
            : `„${def.name}“ konnte nicht geladen werden. Bitte Verbindung prüfen.`,
        );
      }
      if (!res.ok) throw new Error(`Schrift konnte nicht geladen werden (${res.status}).`);
      return res.arrayBuffer();
    })();
    dataCache.set(id, p);
    p.catch(() => dataCache.delete(id));
  }
  return p;
}

/** wght-Wert für die gewünschte Strichstärke (-100 … +100). */
function targetWeight(axis: { min: number; def: number; max: number }, weight: number): number {
  const w = weight >= 0 ? axis.def + (weight / 100) * (axis.max - axis.def) * 0.75 : axis.def + (weight / 100) * (axis.def - axis.min) * 0.9;
  return Math.round(Math.max(axis.min, Math.min(axis.max, w)) / 5) * 5;
}

/**
 * Lädt eine Schrift. `weight` (Strichstärke) wirkt bei variablen Schriften
 * über die wght-Achse; der Schlüssel der Schrift enthält dann den Wert.
 */
export function loadFont(id: string, weight = 0): Promise<GlyphFont> {
  const cacheKey = `${id}@${weight}`;
  let p = fontCache.get(cacheKey);
  if (!p) {
    p = (async () => {
      if (id.startsWith(DRAWN_PREFIX)) {
        const set = sessionHands.get(id) ?? (await handStore.get(id).catch(() => undefined));
        if (!set) throw new Error('Die eigene Handschrift wurde auf diesem Gerät nicht gefunden.');
        return new DrawnFont(set);
      }
      const hb = await loadHarfBuzz();
      const data = await fontData(id);
      const def = BUILTIN_FONTS.find((f) => f.id === id);
      const baseVars = def?.variations ?? {};
      const probe = new HandFont(hb, id, data, baseVars);
      if (!probe.weightAxis || weight === 0) return probe;
      const wght = targetWeight(probe.weightAxis, weight);
      if (wght === probe.weightAxis.def) return probe;
      return new HandFont(hb, `${id}~w${wght}`, data, { ...baseVars, wght });
    })();
    fontCache.set(cacheKey, p);
    p.catch(() => fontCache.delete(cacheKey));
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
  dataCache.set(id, Promise.resolve(data));
  fontCache.set(`${id}@0`, Promise.resolve(font));
  const missing = font.missingChars(GERMAN);
  const notes: string[] = [];
  if (missing.length) {
    const umlauts = missing.filter((c) => c !== 'ß');
    if (umlauts.length) notes.push(`Die Umlaute ${umlauts.join(' ')} fehlen in der Schrift und werden aus Grundbuchstabe und Punkten zusammengesetzt.`);
    if (missing.includes('ß')) notes.push('Das ß fehlt in der Schrift und wird als „ss“ geschrieben.');
  }
  if (!persisted) notes.push('Diese Ansicht erlaubt kein dauerhaftes Speichern: Die Schrift gilt nur bis zum Neuladen.');
  return {
    entry: customEntry(stored),
    warning: notes.length ? `Hinweis: ${notes.join(' ')}` : undefined,
  };
}

export async function listCustomFonts(): Promise<FontEntry[]> {
  let all: StoredFont[] = [];
  let hands: HandwritingSet[] = [];
  try {
    all = await fontStore.all();
  } catch {
    /* IndexedDB nicht verfügbar */
  }
  try {
    hands = await handStore.all();
  } catch {
    /* IndexedDB nicht verfügbar */
  }
  const fonts = [...all, ...sessionFonts.values()].sort((a, b) => a.addedAt - b.addedAt).map(customEntry);
  const uid = getActiveUser();
  const drawn = [...hands, ...sessionHands.values()].filter((h) => !h.ownerId || h.ownerId === uid).sort((a, b) => a.updatedAt - b.updatedAt).map(drawnEntry);
  return [...drawn, ...fonts];
}

export async function removeCustomFont(id: string) {
  if (id.startsWith(DRAWN_PREFIX)) {
    const h = sessionHands.get(id) ?? (await handStore.get(id).catch(() => undefined));
    if (h && h.remoteVersion != null && h.ownerId) {
      pendingDeletes.add(`hand:${h.ownerId}:${id}`);
      savePendingDeletes();
      window.dispatchEvent(new Event(HANDS_CHANGED));
    }
  }
  sessionFonts.delete(id);
  sessionHands.delete(id);
  for (const k of [...fontCache.keys()]) if (k.startsWith(`${id}@`)) fontCache.delete(k);
  dataCache.delete(id);
  try {
    if (id.startsWith(DRAWN_PREFIX)) await handStore.remove(id);
    else await fontStore.remove(id);
  } catch {
    /* nur Sitzung */
  }
}

/** Ereignis: eigene Handschrift lokal geändert (→ Synchronisierung) */
export const HANDS_CHANGED = 'scriptavelle:hands-changed';
/** Ereignis: Schriftliste von außen geändert (→ Editor lädt Liste neu) */
export const FONTS_CHANGED = 'scriptavelle:fonts-changed';

/**
 * Speichert eine selbst geschriebene Handschrift. Gibt false zurück, wenn nur die Sitzung möglich ist.
 * `fromSync`: Stand kommt aus der Cloud (nicht erneut hochladen).
 */
export async function saveHandwriting(input: HandwritingSet, fromSync = false): Promise<boolean> {
  const set: HandwritingSet = fromSync
    ? { ...input, dirty: false }
    : { ...input, ownerId: input.ownerId !== undefined ? input.ownerId : getActiveUser(), consentAt: input.consentAt ?? Date.now(), dirty: true };
  for (const k of [...fontCache.keys()]) if (k.startsWith(`${set.id}@`)) fontCache.delete(k);
  let ok = true;
  try {
    await handStore.put(set);
    sessionHands.delete(set.id);
  } catch {
    sessionHands.set(set.id, set);
    ok = false;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(fromSync ? FONTS_CHANGED : HANDS_CHANGED));
  return ok;
}

/** Alle gespeicherten eigenen Handschriften (auch anderer Konten) – für die Synchronisierung. */
export async function allHandwritings(): Promise<HandwritingSet[]> {
  const stored = await handStore.all().catch(() => [] as HandwritingSet[]);
  const map = new Map(stored.map((h) => [h.id, h]));
  for (const h of sessionHands.values()) map.set(h.id, h);
  return [...map.values()];
}

/** Lokal entfernen, ohne Löschung an die Cloud zu melden. */
export async function removeHandwritingLocal(id: string) {
  sessionHands.delete(id);
  for (const k of [...fontCache.keys()]) if (k.startsWith(`${id}@`)) fontCache.delete(k);
  dataCache.delete(id);
  await handStore.remove(id).catch(() => undefined);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(FONTS_CHANGED));
}

export async function loadHandwriting(id: string): Promise<HandwritingSet | undefined> {
  return sessionHands.get(id) ?? (await handStore.get(id).catch(() => undefined));
}

/** Gespeicherte eigene Schriftdatei (für die Projektdatei). */
export async function getCustomFontRecord(id: string): Promise<StoredFont | undefined> {
  return sessionFonts.get(id) ?? (await fontStore.get(id).catch(() => undefined));
}
