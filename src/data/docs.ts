// Lokale Dokumentenbibliothek (local-first). Dokumente und Ordner liegen in
// IndexedDB; ist IndexedDB nicht verfügbar (z. B. eingebettete Ansicht), wird
// im Arbeitsspeicher gearbeitet und das offene Dokument zusätzlich in
// localStorage gesichert. Die Cloud-Synchronisierung (src/sync) gleicht
// geänderte Einträge (`dirty`) mit dem Konto ab.

import { useSyncExternalStore } from 'react';
import { migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import { DOCS, FOLDERS, tx } from '../storage';
import { newId } from './prefs';

export interface DocRecord {
  id: string;
  title: string;
  /** Titel wurde von Hand vergeben (sonst aus der ersten Zeile) */
  titleLocked: boolean;
  text: string;
  settings: Settings;
  folderId: string | null;
  favorite: boolean;
  /** Beispieldokument: Einfügen ersetzt den Inhalt */
  sample: boolean;
  currentPage: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  /** Vorschaubild der ersten Seite (nur lokal) */
  thumb?: string;
  // Synchronisierung
  /** Version auf dem Server (null = noch nie hochgeladen) */
  remoteVersion: number | null;
  /** lokale Änderung noch nicht hochgeladen */
  dirty: boolean;
  /** Konto, dem das Dokument gehört (null = Gast/lokal) */
  ownerId: string | null;
}

export interface FolderRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  remoteVersion: number | null;
  dirty: boolean;
  ownerId: string | null;
}

const TRASH_DAYS = 30;
const RECOVERY_KEY = 'scriptavelle.recovery.v1';

let docs = new Map<string, DocRecord>();
let folders = new Map<string, FolderRecord>();
let ready: Promise<void> | null = null;
let persistent = true;
let snapshot = { docs: [] as DocRecord[], folders: [] as FolderRecord[], loaded: false, persistent: true };
const listeners = new Set<() => void>();

function emit() {
  snapshot = {
    docs: [...docs.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    folders: [...folders.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    loaded: true,
    persistent,
  };
  listeners.forEach((l) => l());
}

export function sanitizeDoc(raw: Partial<DocRecord> & { id: string }): DocRecord {
  const now = Date.now();
  return {
    id: String(raw.id),
    title: typeof raw.title === 'string' ? raw.title.slice(0, 120) : 'Ohne Titel',
    titleLocked: raw.titleLocked === true,
    text: typeof raw.text === 'string' ? raw.text : '',
    settings: migrateSettings(raw.settings as unknown as Record<string, unknown>),
    folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
    favorite: raw.favorite === true,
    sample: raw.sample === true,
    currentPage: typeof raw.currentPage === 'number' ? raw.currentPage : 0,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    deletedAt: typeof raw.deletedAt === 'number' ? raw.deletedAt : null,
    thumb: typeof raw.thumb === 'string' && raw.thumb.length < 400_000 ? raw.thumb : undefined,
    remoteVersion: typeof raw.remoteVersion === 'number' ? raw.remoteVersion : null,
    dirty: raw.dirty !== false,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : null,
  };
}

async function writeDoc(d: DocRecord) {
  if (!persistent) return;
  await tx(DOCS, 'readwrite', (s) => s.put(d));
}
async function writeFolder(f: FolderRecord) {
  if (!persistent) return;
  await tx(FOLDERS, 'readwrite', (s) => s.put(f));
}

/** Lädt die Bibliothek (einmalig). */
export function initDocs(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    try {
      const [d, f] = await Promise.all([
        tx<DocRecord[]>(DOCS, 'readonly', (s) => s.getAll() as IDBRequest<DocRecord[]>),
        tx<FolderRecord[]>(FOLDERS, 'readonly', (s) => s.getAll() as IDBRequest<FolderRecord[]>),
      ]);
      docs = new Map(d.map((x) => [x.id, sanitizeDoc(x)]));
      folders = new Map(f.map((x) => [x.id, x]));
    } catch {
      persistent = false;
    }
    // Notfallkopie: falls der letzte Speichervorgang nicht mehr in IndexedDB ankam
    try {
      const raw = localStorage.getItem(RECOVERY_KEY);
      if (raw) {
        const rec = sanitizeDoc(JSON.parse(raw));
        const cur = docs.get(rec.id);
        if (!cur || rec.updatedAt > cur.updatedAt) {
          docs.set(rec.id, rec);
          await writeDoc(rec).catch(() => undefined);
        }
      }
    } catch {
      /* ignorieren */
    }
    // Papierkorb nach 30 Tagen leeren
    const limit = Date.now() - TRASH_DAYS * 86400_000;
    for (const d of [...docs.values()]) if (d.deletedAt && d.deletedAt < limit && d.remoteVersion === null) await purgeDoc(d.id, false);
    emit();
  })();
  return ready;
}

export function subscribeDocs(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useLibrary() {
  return useSyncExternalStore(subscribeDocs, () => snapshot, () => snapshot);
}

export function getDoc(id: string): DocRecord | undefined {
  return docs.get(id);
}

export function allDocs(): DocRecord[] {
  return [...docs.values()];
}
export function allFolders(): FolderRecord[] {
  return [...folders.values()];
}

export function titleFromText(text: string): string {
  const first = text
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/\*\*|__|<\/?u>/g, '').replace(/\\[([].*$/, '').replace(/^```.*$/, '').trim())
    .find(Boolean);
  return (first || 'Ohne Titel').slice(0, 60);
}

export async function createDoc(init: Partial<DocRecord> = {}): Promise<DocRecord> {
  await initDocs();
  const now = Date.now();
  const settings = migrateSettings((init.settings ?? {}) as unknown as Record<string, unknown>);
  if (!init.settings?.seed) settings.seed = 1 + Math.floor(Math.random() * 99998);
  const d = sanitizeDoc({
    ...init,
    id: newId(),
    title: init.title ?? (init.text ? titleFromText(init.text) : 'Ohne Titel'),
    settings,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    remoteVersion: null,
    dirty: true,
  });
  docs.set(d.id, d);
  await writeDoc(d);
  emit();
  return d;
}

/**
 * Änderungen speichern. Gibt `false` zurück, wenn nur im Arbeitsspeicher
 * gespeichert werden konnte.
 */
export async function updateDoc(id: string, patch: Partial<DocRecord>, opts: { touch?: boolean; fromSync?: boolean } = {}): Promise<boolean> {
  const cur = docs.get(id);
  if (!cur) return false;
  const next: DocRecord = {
    ...cur,
    ...patch,
    id,
    updatedAt: opts.touch === false ? cur.updatedAt : (patch.updatedAt ?? Date.now()),
    dirty: opts.fromSync ? (patch.dirty ?? false) : opts.touch === false ? cur.dirty : true,
  };
  if (!next.titleLocked && patch.text !== undefined) next.title = titleFromText(next.text);
  docs.set(id, next);
  emit();
  try {
    if (!opts.fromSync) localStorage.setItem(RECOVERY_KEY, JSON.stringify({ ...next, thumb: undefined }));
  } catch {
    /* Speicher voll */
  }
  try {
    await writeDoc(next);
    return persistent;
  } catch {
    return false;
  }
}

export async function putRemoteDoc(d: DocRecord) {
  docs.set(d.id, d);
  await writeDoc(d).catch(() => undefined);
  emit();
}

export async function duplicateDoc(id: string): Promise<DocRecord | null> {
  const d = docs.get(id);
  if (!d) return null;
  return createDoc({ ...d, title: `${d.title} (Kopie)`, titleLocked: true, favorite: false, sample: false, ownerId: d.ownerId, settings: { ...d.settings } });
}

export const trashDoc = (id: string) => updateDoc(id, { deletedAt: Date.now() });
export const restoreDoc = (id: string) => updateDoc(id, { deletedAt: null });

/** Endgültig löschen. Bereits hochgeladene Dokumente merkt sich die Sync zum Löschen auf dem Server. */
export async function purgeDoc(id: string, notify = true) {
  const d = docs.get(id);
  docs.delete(id);
  if (d && d.remoteVersion !== null) pendingDeletes.add(`doc:${id}`);
  savePendingDeletes();
  try {
    if (persistent) await tx(DOCS, 'readwrite', (s) => s.delete(id));
  } catch {
    /* ignorieren */
  }
  try {
    const raw = localStorage.getItem(RECOVERY_KEY);
    if (raw && JSON.parse(raw).id === id) localStorage.removeItem(RECOVERY_KEY);
  } catch {
    /* ignorieren */
  }
  if (notify) emit();
}

export async function emptyTrash() {
  for (const d of [...docs.values()]) if (d.deletedAt) await purgeDoc(d.id, false);
  emit();
}

// ---------- Ordner ----------

export async function createFolder(name: string): Promise<FolderRecord> {
  await initDocs();
  const now = Date.now();
  const f: FolderRecord = { id: newId(), name: name.trim().slice(0, 60) || 'Neuer Ordner', createdAt: now, updatedAt: now, deletedAt: null, remoteVersion: null, dirty: true, ownerId: null };
  folders.set(f.id, f);
  await writeFolder(f).catch(() => undefined);
  emit();
  return f;
}

export async function updateFolder(id: string, patch: Partial<FolderRecord>, fromSync = false) {
  const cur = folders.get(id);
  if (!cur) return;
  const next = { ...cur, ...patch, id, updatedAt: fromSync ? (patch.updatedAt ?? cur.updatedAt) : Date.now(), dirty: fromSync ? false : true };
  folders.set(id, next);
  await writeFolder(next).catch(() => undefined);
  emit();
}

export async function putRemoteFolder(f: FolderRecord) {
  folders.set(f.id, f);
  await writeFolder(f).catch(() => undefined);
  emit();
}

/** Ordner löschen: Dokumente darin bleiben erhalten (ohne Ordner). */
export async function deleteFolder(id: string) {
  const f = folders.get(id);
  for (const d of docs.values()) if (d.folderId === id) await updateDoc(d.id, { folderId: null });
  folders.delete(id);
  if (f && f.remoteVersion !== null) pendingDeletes.add(`folder:${id}`);
  savePendingDeletes();
  try {
    if (persistent) await tx(FOLDERS, 'readwrite', (s) => s.delete(id));
  } catch {
    /* ignorieren */
  }
  emit();
}

// ---------- Ausstehende Löschungen für die Synchronisierung ----------

const PD_KEY = 'scriptavelle.pendingDeletes.v1';
export const pendingDeletes: Set<string> = (() => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(PD_KEY) || '[]'));
  } catch {
    return new Set<string>();
  }
})();
export function savePendingDeletes() {
  try {
    localStorage.setItem(PD_KEY, JSON.stringify([...pendingDeletes]));
  } catch {
    /* ignorieren */
  }
}

/** Alle lokalen Daten als JSON (Datenexport). */
export function exportLibrary(): { docs: DocRecord[]; folders: FolderRecord[] } {
  return { docs: [...docs.values()].map((d) => ({ ...d, thumb: undefined })), folders: [...folders.values()] };
}

/** Alle lokalen Dokumente und Ordner löschen (z. B. nach Abmeldung auf fremdem Gerät). */
export async function clearLocalLibrary() {
  docs.clear();
  folders.clear();
  pendingDeletes.clear();
  savePendingDeletes();
  try {
    localStorage.removeItem(RECOVERY_KEY);
    if (persistent) {
      await tx(DOCS, 'readwrite', (s) => s.clear());
      await tx(FOLDERS, 'readwrite', (s) => s.clear());
    }
  } catch {
    /* ignorieren */
  }
  emit();
}
