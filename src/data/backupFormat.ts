// Sicherung (wieder importierbare Datei) – Format, Prüfung und Importplan.
//
// Reine Funktionen ohne Browser-Speicher, damit sie in Unit-Tests laufen.
// Die Ein-/Ausgabe (IndexedDB, Schriftspeicher) liegt in ./backup.ts.
//
// Grundsätze (Masterprompt 2.1, Abschnitt 06):
// • Enthalten: Dokumente, Ordner, eigene Handschriften, eigene Schriftdateien,
//   Schreibprofile (Handschrift-Presets), Papiervorlagen, Favoriten, Schriftkorrekturen.
// • Nie enthalten: Zugangsdaten, Tokens, Wiederherstellungscodes, Konto-IDs, Sync-Stände.
// • Import überschreibt nie: Gleiches wird erkannt und übersprungen, Abweichendes als Kopie angelegt.
// • Beschädigte Dateien werden vollständig geprüft, bevor irgendetwas gespeichert wird.

import { migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import type { DrawnGlyph } from '../fonts/drawn';
import { cleanGlyphs, fromBase64, LIMITS } from '../export/project';
import { FOLDER_COLORS, FOLDER_ICONS, type FolderColor, type FolderIcon } from './docs';
import { sanitizePrefs, type FontTweak, type HandPreset, type PaperTemplate } from './prefs';

export const BACKUP_FORMAT = 'scriptavelle-backup';
export const BACKUP_VERSION = 2;

export interface BackupDoc {
  id: string;
  title: string;
  titleLocked: boolean;
  text: string;
  settings: Settings;
  folderId: string | null;
  favorite: boolean;
  pinned: boolean;
  sample: boolean;
  position: number | null;
  currentPage: number;
  createdAt: number;
  updatedAt: number;
}

export interface BackupFolder {
  id: string;
  name: string;
  parentId: string | null;
  color: FolderColor;
  icon: FolderIcon;
  position: number | null;
}

export interface BackupHand {
  id: string;
  name: string;
  glyphs: DrawnGlyph[];
  thickness: number;
  source: 'drawn' | 'scan';
  createdAt: number;
  updatedAt: number;
  consentAt?: number;
}

export interface BackupFont {
  id: string;
  name: string;
  fileName: string;
  data: ArrayBuffer;
}

export interface BackupPrefs {
  handPresets: HandPreset[];
  paperTemplates: PaperTemplate[];
  favoriteFonts: string[];
  fontTweaks: Record<string, FontTweak>;
}

export interface Backup {
  /** 1 = Datenexport aus 2.0 (nur Dokumente, Ordner, Einstellungen), 2 = vollständige Sicherung */
  version: number;
  appVersion: string;
  exportedAt: string;
  docs: BackupDoc[];
  folders: BackupFolder[];
  hands: BackupHand[];
  fonts: BackupFont[];
  prefs: BackupPrefs;
}

export class BackupError extends Error {}

const str = (v: unknown, max: number, d = ''): string => (typeof v === 'string' ? v.slice(0, max) : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const id = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 120 ? v : null);

/** Liest eine Sicherung (2.1) oder einen Datenexport aus 2.0 und prüft alle Werte. Speichert nichts. */
export function parseBackup(json: string): Backup {
  if (json.length > LIMITS.fileBytes * 1.4) throw new BackupError('Die Sicherung ist zu groß.');
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError('Die Datei ist beschädigt oder keine Scriptavelle-Sicherung.');
  }
  if (!isObj(raw)) throw new BackupError('Die Datei ist keine Scriptavelle-Sicherung.');
  const legacy = raw.format === undefined && raw.app === 'Scriptavelle' && Array.isArray(raw.docs);
  if (!legacy && raw.format !== BACKUP_FORMAT) throw new BackupError('Die Datei ist keine Scriptavelle-Sicherung.');
  const version = legacy ? 1 : num(raw.version, 0);
  if (version < 1) throw new BackupError('Die Sicherung ist beschädigt (Version fehlt).');
  if (version > BACKUP_VERSION) throw new BackupError('Die Sicherung stammt aus einer neueren Scriptavelle-Version. Bitte aktualisiere die App.');

  const now = Date.now();
  const docsRaw = Array.isArray(raw.docs) ? raw.docs : [];
  if (docsRaw.length > LIMITS.documents) throw new BackupError(`Die Sicherung enthält mehr als ${LIMITS.documents} Dokumente.`);
  const docs: BackupDoc[] = [];
  for (const d of docsRaw) {
    if (!isObj(d) || typeof d.text !== 'string') continue;
    if (typeof d.deletedAt === 'number') continue; // Papierkorb wird nicht wiederhergestellt
    docs.push({
      id: id(d.id) ?? `import-${docs.length}`,
      title: str(d.title, LIMITS.titleChars, '').trim() || 'Ohne Titel',
      titleLocked: d.titleLocked === true,
      text: d.text.slice(0, LIMITS.textChars),
      settings: migrateSettings(isObj(d.settings) ? d.settings : null),
      folderId: id(d.folderId),
      favorite: d.favorite === true,
      pinned: d.pinned === true,
      sample: d.sample === true,
      position: typeof d.position === 'number' && Number.isFinite(d.position) ? d.position : null,
      currentPage: Math.max(0, Math.round(num(d.currentPage, 0))),
      createdAt: Math.min(now, num(d.createdAt, now)),
      updatedAt: Math.min(now, num(d.updatedAt, now)),
    });
  }

  const folders: BackupFolder[] = [];
  for (const f of (Array.isArray(raw.folders) ? raw.folders : []).slice(0, 500)) {
    const fid = isObj(f) ? id(f.id) : null;
    if (!isObj(f) || !fid || typeof f.deletedAt === 'number') continue;
    folders.push({
      id: fid,
      name: str(f.name, 60, '').trim() || 'Ordner',
      parentId: id(f.parentId) !== fid ? id(f.parentId) : null,
      color: (FOLDER_COLORS as readonly string[]).includes(f.color as string) ? (f.color as FolderColor) : 'ink',
      icon: (FOLDER_ICONS as readonly string[]).includes(f.icon as string) ? (f.icon as FolderIcon) : 'folder',
      position: typeof f.position === 'number' && Number.isFinite(f.position) ? f.position : null,
    });
  }

  const hands: BackupHand[] = [];
  for (const h of (Array.isArray(raw.hands) ? raw.hands : []).slice(0, LIMITS.hands)) {
    const hid = isObj(h) ? id(h.id) : null;
    if (!isObj(h) || !hid || !hid.startsWith('hand:')) continue;
    const glyphs = cleanGlyphs(h.glyphs);
    if (!glyphs.length) continue;
    hands.push({
      id: hid,
      name: str(h.name, 80, 'Eigene Handschrift'),
      glyphs,
      thickness: Math.max(10, Math.min(200, num(h.thickness, 60))),
      source: h.source === 'scan' ? 'scan' : 'drawn',
      createdAt: Math.min(now, num(h.createdAt, now)),
      updatedAt: Math.min(now, num(h.updatedAt, now)),
      ...(typeof h.consentAt === 'number' ? { consentAt: Math.min(now, h.consentAt) } : {}),
    });
  }

  const fonts: BackupFont[] = [];
  for (const f of (Array.isArray(raw.fonts) ? raw.fonts : []).slice(0, LIMITS.fonts)) {
    const fid = isObj(f) ? id(f.id) : null;
    if (!isObj(f) || !fid || typeof f.data !== 'string') continue;
    if (f.data.length > (LIMITS.fontBytes * 4) / 3 + 8) throw new BackupError('Eine gesicherte Schrift ist größer als 30 MB.');
    let data: ArrayBuffer;
    try {
      data = fromBase64(f.data);
    } catch {
      throw new BackupError('Eine gesicherte Schrift ist beschädigt.');
    }
    fonts.push({ id: fid, name: str(f.name, 80, 'Eigene Schrift'), fileName: str(f.fileName, 120, 'schrift.ttf'), data });
  }

  const p = sanitizePrefs(raw.prefs);
  const prefs: BackupPrefs = { handPresets: p.handPresets, paperTemplates: p.paperTemplates, favoriteFonts: p.favoriteFonts, fontTweaks: p.fontTweaks };

  if (!docs.length && !folders.length && !hands.length && !fonts.length && !prefs.handPresets.length && !prefs.paperTemplates.length)
    throw new BackupError('Die Sicherung enthält keine Daten.');

  return { version, appVersion: str(raw.appVersion, 20), exportedAt: str(raw.exportedAt, 40), docs, folders, hands, fonts, prefs };
}

// ---------------------------------------------------------------------------
// Importplan

export interface LocalState {
  docs: { id: string; title: string; text: string; settings: Settings }[];
  folders: { id: string; name: string; parentId: string | null }[];
  hands: { id: string; updatedAt: number; glyphCount: number }[];
}

export type DocAction = { doc: BackupDoc; kind: 'new' } | { doc: BackupDoc; kind: 'copy' } | { doc: BackupDoc; kind: 'duplicate'; localId: string };
export type FolderAction = { folder: BackupFolder; kind: 'existing'; localId: string } | { folder: BackupFolder; kind: 'new' };
export type HandAction = { hand: BackupHand; kind: 'existing' } | { hand: BackupHand; kind: 'new' } | { hand: BackupHand; kind: 'copy' };

export interface ImportPlan {
  /** Eltern vor Kindern sortiert */
  folders: FolderAction[];
  hands: HandAction[];
  docs: DocAction[];
}

const sameSettings = (a: Settings, b: Settings) => JSON.stringify(a) === JSON.stringify(b);

/** Ordnet Ordner so, dass Eltern vor Kindern stehen; Zyklen werden auf oberste Ebene gelegt. */
function orderFolders(list: BackupFolder[]): BackupFolder[] {
  const byId = new Map(list.map((f) => [f.id, f]));
  const depth = (f: BackupFolder): number => {
    let d = 0;
    const seen = new Set<string>([f.id]);
    let p = f.parentId ? byId.get(f.parentId) : undefined;
    while (p && !seen.has(p.id) && d < 50) {
      seen.add(p.id);
      d++;
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
    if (p && seen.has(p.id)) f.parentId = null; // Zyklus
    return d;
  };
  return [...list].map((f) => ({ f, d: depth(f) })).sort((a, b) => a.d - b.d).map((x) => x.f);
}

/**
 * Entscheidet für jeden Eintrag: vorhanden (überspringen/zuordnen), neu oder Kopie.
 * Nie wird ein vorhandener Eintrag ersetzt.
 */
export function planImport(b: Backup, local: LocalState): ImportPlan {
  const folders: FolderAction[] = [];
  const localFolderIds = new Set(local.folders.map((f) => f.id));
  const mapped = new Map<string, string>(); // Sicherungs-ID → lokale ID (nur vorhandene)
  for (const f of orderFolders(b.folders)) {
    if (localFolderIds.has(f.id)) {
      mapped.set(f.id, f.id);
      folders.push({ folder: f, kind: 'existing', localId: f.id });
      continue;
    }
    const parentLocal = f.parentId ? (mapped.get(f.parentId) ?? null) : null;
    const parentIsNew = !!f.parentId && !mapped.has(f.parentId);
    const twin = parentIsNew ? undefined : local.folders.find((l) => l.name.trim().toLowerCase() === f.name.trim().toLowerCase() && (l.parentId ?? null) === parentLocal);
    if (twin) {
      mapped.set(f.id, twin.id);
      folders.push({ folder: f, kind: 'existing', localId: twin.id });
    } else folders.push({ folder: f, kind: 'new' });
  }

  const hands: HandAction[] = b.hands.map((h) => {
    const l = local.hands.find((x) => x.id === h.id);
    if (!l) return { hand: h, kind: 'new' };
    return l.updatedAt === h.updatedAt && l.glyphCount === h.glyphs.length ? { hand: h, kind: 'existing' } : { hand: h, kind: 'copy' };
  });

  const docs: DocAction[] = [];
  const seen = new Set<string>();
  for (const d of b.docs) {
    const key = `${d.title}\u0000${d.text}`;
    const sameId = local.docs.find((l) => l.id === d.id);
    if (sameId && sameId.text === d.text && sameSettings(sameId.settings, d.settings)) {
      docs.push({ doc: d, kind: 'duplicate', localId: sameId.id });
      continue;
    }
    const twin = local.docs.find((l) => l.title === d.title && l.text === d.text);
    if (twin || seen.has(key)) {
      docs.push({ doc: d, kind: 'duplicate', localId: twin?.id ?? '' });
      continue;
    }
    seen.add(key);
    docs.push({ doc: d, kind: sameId ? 'copy' : 'new' });
  }
  return { folders, hands, docs };
}

export interface ImportSummary {
  docsAdded: number;
  docsCopied: number;
  docsSkipped: number;
  folders: number;
  hands: number;
  fonts: number;
  presets: number;
  templates: number;
  warnings: string[];
}

/** Kurzer, ehrlicher Ergebnistext für den Hinweis. */
export function describeImport(s: ImportSummary): string {
  const parts: string[] = [];
  const n = s.docsAdded + s.docsCopied;
  if (n) parts.push(n === 1 ? '1 Dokument übernommen' : `${n} Dokumente übernommen`);
  if (s.docsCopied) parts.push(s.docsCopied === 1 ? '1 davon als Kopie, weil es hier geändert wurde' : `${s.docsCopied} davon als Kopie, weil sie hier geändert wurden`);
  if (s.docsSkipped) parts.push(s.docsSkipped === 1 ? '1 war schon vorhanden' : `${s.docsSkipped} waren schon vorhanden`);
  if (s.folders) parts.push(s.folders === 1 ? '1 Ordner' : `${s.folders} Ordner`);
  if (s.hands) parts.push(s.hands === 1 ? '1 eigene Handschrift' : `${s.hands} eigene Handschriften`);
  if (s.fonts) parts.push(s.fonts === 1 ? '1 eigene Schrift' : `${s.fonts} eigene Schriften`);
  if (s.presets) parts.push(s.presets === 1 ? '1 Schreibprofil' : `${s.presets} Schreibprofile`);
  if (s.templates) parts.push(s.templates === 1 ? '1 Papiervorlage' : `${s.templates} Papiervorlagen`);
  if (!parts.length) return 'Alles aus dieser Sicherung ist schon auf diesem Gerät.';
  return `Sicherung importiert: ${parts.join(', ')}.`;
}
