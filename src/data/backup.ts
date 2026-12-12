// Sicherung erstellen und importieren (Browser). Format und Regeln: ./backupFormat.ts

import { BRAND } from '../branding/brand';
import type { HandwritingSet } from '../fonts/drawn';
import { DEFAULT_FONT_ID } from '../fonts/registry';
import { DRAWN_PREFIX, FONTS_CHANGED, getCustomFontRecord, importFontFile, loadHandwriting, saveHandwriting } from '../fonts/manager';
import { LIMITS, toBase64 } from '../export/project';
import { fontStore, handStore } from '../storage';
import { allDocs, allFolders, createDoc, createFolder, getActiveUser, initDocs, updateFolder, type DocRecord } from './docs';
import { getPrefs, setPrefs } from './prefs';
import { BACKUP_FORMAT, BACKUP_VERSION, BackupError, parseBackup, planImport, type Backup, type ImportSummary } from './backupFormat';

export { BackupError, describeImport, parseBackup } from './backupFormat';
export type { Backup, ImportSummary } from './backupFormat';

/** Eigene Handschriften des aktiven Kontos bzw. Gastes. */
async function ownHands(): Promise<HandwritingSet[]> {
  const uid = getActiveUser();
  const all = await handStore.all().catch(() => [] as HandwritingSet[]);
  return all.filter((h) => !h.ownerId || h.ownerId === uid);
}

export interface BackupFileResult {
  file: File;
  counts: { docs: number; folders: number; hands: number; fonts: number; presets: number; templates: number };
}

/** Vollständige Sicherung aller eigenen Daten auf diesem Gerät (ohne Zugangsdaten). */
export async function buildBackupFile(): Promise<BackupFileResult> {
  await initDocs();
  const docs = allDocs().filter((d) => !d.deletedAt);
  const folders = allFolders().filter((f) => !f.deletedAt);
  const hands = await ownHands();
  const fonts = await fontStore.all().catch(() => []);
  const p = getPrefs();
  const data = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: BRAND.product,
    appVersion: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    // bewusst ohne ownerId, remoteVersion, dirty, Vorschaubilder – und ohne jede Kontoangabe
    docs: docs.map((d) => ({
      id: d.id,
      title: d.title,
      titleLocked: d.titleLocked,
      text: d.text,
      settings: d.settings,
      folderId: d.folderId,
      favorite: d.favorite,
      pinned: d.pinned,
      sample: d.sample,
      position: d.position,
      currentPage: d.currentPage,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    })),
    folders: folders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, color: f.color, icon: f.icon, position: f.position })),
    hands: hands.map((h) => ({ id: h.id, name: h.name, glyphs: h.glyphs, thickness: h.thickness, source: h.source ?? 'drawn', createdAt: h.createdAt, updatedAt: h.updatedAt, consentAt: h.consentAt })),
    fonts: fonts.slice(0, LIMITS.fonts).map((f) => ({ id: f.id, name: f.name, fileName: f.fileName, data: toBase64(f.data) })),
    prefs: { handPresets: p.handPresets, paperTemplates: p.paperTemplates, favoriteFonts: p.favoriteFonts, fontTweaks: p.fontTweaks },
  };
  const date = new Date().toISOString().slice(0, 10);
  const file = new File([JSON.stringify(data)], `${BRAND.product}-Sicherung-${date}.json`, { type: 'application/json' });
  return {
    file,
    counts: { docs: docs.length, folders: folders.length, hands: hands.length, fonts: fonts.length, presets: p.handPresets.length, templates: p.paperTemplates.length },
  };
}

/** Datei lesen und vollständig prüfen (speichert nichts). */
export async function readBackupFile(file: File): Promise<Backup> {
  if (file.size > LIMITS.fileBytes) throw new BackupError('Die Sicherung ist größer als 40 MB.');
  return parseBackup(await file.text());
}

let running: Promise<ImportSummary> | null = null;

/**
 * Übernimmt eine geprüfte Sicherung. Mehrfaches Antippen startet keinen zweiten Import.
 * Vorhandenes wird nie überschrieben.
 */
export function importBackup(b: Backup): Promise<ImportSummary> {
  if (running) return running;
  running = doImport(b).finally(() => {
    running = null;
  });
  return running;
}

async function doImport(b: Backup): Promise<ImportSummary> {
  await initDocs();
  const hands = await ownHands();
  const plan = planImport(b, {
    docs: allDocs().filter((d) => !d.deletedAt),
    folders: allFolders().filter((f) => !f.deletedAt),
    hands: hands.map((h) => ({ id: h.id, updatedAt: h.updatedAt, glyphCount: h.glyphs.length })),
  });
  const s: ImportSummary = { docsAdded: 0, docsCopied: 0, docsSkipped: 0, folders: 0, hands: 0, fonts: 0, presets: 0, templates: 0, warnings: [] };

  // Ordner (Eltern zuerst)
  const folderMap = new Map<string, string>();
  for (const a of plan.folders) {
    if (a.kind === 'existing') {
      folderMap.set(a.folder.id, a.localId);
      continue;
    }
    const parentId = a.folder.parentId ? (folderMap.get(a.folder.parentId) ?? null) : null;
    const f = await createFolder(a.folder.name, { parentId, color: a.folder.color, icon: a.folder.icon });
    if (a.folder.position != null) await updateFolder(f.id, { position: a.folder.position });
    folderMap.set(a.folder.id, f.id);
    s.folders++;
  }

  // Schriften und Handschriften
  const fontMap = new Map<string, string>();
  for (const f of b.fonts) {
    const existing = await getCustomFontRecord(f.id);
    if (existing && existing.data.byteLength === f.data.byteLength) {
      fontMap.set(f.id, existing.id);
      continue;
    }
    try {
      const r = await importFontFile(new File([f.data], f.fileName || 'schrift.ttf'));
      fontMap.set(f.id, r.entry.id);
      s.fonts++;
    } catch (e) {
      s.warnings.push(`Die Schrift „${f.name}“ konnte nicht übernommen werden: ${(e as Error).message}`);
    }
  }
  for (const a of plan.hands) {
    if (a.kind === 'existing') {
      fontMap.set(a.hand.id, a.hand.id);
      continue;
    }
    const now = Date.now();
    const newId = a.kind === 'new' ? a.hand.id : `${DRAWN_PREFIX}${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const set: HandwritingSet = {
      ...a.hand,
      id: newId,
      name: a.kind === 'copy' ? `${a.hand.name} (Sicherung)` : a.hand.name,
      updatedAt: a.kind === 'copy' ? now : a.hand.updatedAt,
      consentAt: a.hand.consentAt ?? now,
    };
    await saveHandwriting(set);
    fontMap.set(a.hand.id, newId);
    s.hands++;
  }

  // Dokumente
  const fontFor = async (id: string): Promise<string> => {
    if (!id.startsWith('eigene:') && !id.startsWith(DRAWN_PREFIX)) return id;
    if (fontMap.has(id)) return fontMap.get(id)!;
    const here = id.startsWith(DRAWN_PREFIX) ? await loadHandwriting(id) : await getCustomFontRecord(id);
    if (here) return id;
    s.warnings.push('Eine eigene Schrift fehlt in der Sicherung. Betroffene Dokumente nutzen die Standardschrift.');
    return DEFAULT_FONT_ID;
  };
  for (const a of plan.docs) {
    if (a.kind === 'duplicate') {
      s.docsSkipped++;
      continue;
    }
    const d = a.doc;
    const init: Partial<DocRecord> = {
      ...(a.kind === 'new' ? { id: d.id } : {}),
      title: a.kind === 'copy' ? `${d.title} (Sicherung)`.slice(0, 120) : d.title,
      titleLocked: d.titleLocked || a.kind === 'copy',
      text: d.text,
      settings: { ...d.settings, fontId: await fontFor(d.settings.fontId) },
      folderId: d.folderId ? (folderMap.get(d.folderId) ?? null) : null,
      favorite: d.favorite,
      pinned: d.pinned,
      sample: d.sample,
      position: d.position,
      currentPage: d.currentPage,
    };
    await createDoc(init, { keepId: a.kind === 'new' });
    if (a.kind === 'copy') s.docsCopied++;
    else s.docsAdded++;
  }

  // Schreibprofile, Papiervorlagen, Favoriten, Schriftkorrekturen: nur ergänzen
  const p = getPrefs();
  const remap = <T extends { id: string; values: { fontId?: string } }>(x: T): T =>
    x.values.fontId && fontMap.has(x.values.fontId) ? { ...x, values: { ...x.values, fontId: fontMap.get(x.values.fontId) } } : x;
  const newPresets = b.prefs.handPresets.filter((x) => !p.handPresets.some((y) => y.id === x.id)).map(remap);
  const newTemplates = b.prefs.paperTemplates.filter((x) => !p.paperTemplates.some((y) => y.id === x.id));
  const favs = b.prefs.favoriteFonts.map((id) => fontMap.get(id) ?? id).filter((id) => !p.favoriteFonts.includes(id));
  const tweaks = Object.fromEntries(Object.entries(b.prefs.fontTweaks).filter(([k]) => !(k in p.fontTweaks)));
  if (newPresets.length || newTemplates.length || favs.length || Object.keys(tweaks).length) {
    setPrefs((cur) => ({
      handPresets: [...cur.handPresets, ...newPresets].slice(0, 50),
      paperTemplates: [...cur.paperTemplates, ...newTemplates].slice(0, 50),
      favoriteFonts: [...cur.favoriteFonts, ...favs].slice(0, 200),
      fontTweaks: { ...tweaks, ...cur.fontTweaks },
    }));
  }
  s.presets = newPresets.length;
  s.templates = newTemplates.length;
  s.warnings = [...new Set(s.warnings)];
  if (typeof window !== 'undefined' && (s.hands || s.fonts)) window.dispatchEvent(new Event(FONTS_CHANGED));
  return s;
}
