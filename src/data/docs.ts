// Lokale Dokumentenbibliothek (local-first). Dokumente und Ordner liegen in
// IndexedDB; ist IndexedDB nicht verfügbar (z. B. eingebettete Ansicht), wird
// im Arbeitsspeicher gearbeitet und das offene Dokument zusätzlich in
// localStorage gesichert. Die Cloud-Synchronisierung (src/sync) gleicht
// geänderte Einträge (`dirty`) mit dem Konto ab.

import { useSyncExternalStore } from 'react';
import { migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import { DOCS, FOLDERS, tx } from '../storage';
import { BUILTIN_FONTS } from '../fonts/registry';
import { getPrefs, newId } from './prefs';
import { autoTitle, isSubjectName } from './autoTitle';
import { effectiveProfile } from './folderProfiles';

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
  /** oben angeheftet */
  pinned: boolean;
  /** eigene Reihenfolge (Drag-and-drop); null = nach Datum */
  position: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  /** Vorschaubild der ersten Seite (nur lokal) */
  thumb?: string;
  /** Seitenzahl der letzten Darstellung (nur lokal, wie das Vorschaubild) */
  pageCount?: number;
  // Synchronisierung
  /** Version auf dem Server (null = noch nie hochgeladen) */
  remoteVersion: number | null;
  /** lokale Änderung noch nicht hochgeladen */
  dirty: boolean;
  /** Konto, dem das Dokument gehört (null = Gast/lokal) */
  ownerId: string | null;
}

export const FOLDER_COLORS = ['ink', 'sky', 'teal', 'green', 'amber', 'coral', 'rose', 'violet', 'slate'] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];
export const FOLDER_ICONS = ['folder', 'book', 'math', 'flask', 'globe', 'pen', 'music', 'star', 'heart', 'leaf', 'code', 'clock'] as const;
export type FolderIcon = (typeof FOLDER_ICONS)[number];

export interface FolderRecord {
  id: string;
  name: string;
  /** übergeordneter Ordner (null = oberste Ebene) */
  parentId: string | null;
  color: FolderColor;
  icon: FolderIcon;
  position: number | null;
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
/** Angemeldetes Konto: Dokumente anderer Konten auf diesem Gerät bleiben verborgen. */
let activeUser: string | null = null;
const visible = (o: { ownerId: string | null }) => o.ownerId === null || o.ownerId === activeUser;
let snapshot = { docs: [] as DocRecord[], folders: [] as FolderRecord[], loaded: false, persistent: true };
const listeners = new Set<() => void>();

function emit() {
  snapshot = {
    docs: [...docs.values()].filter(visible).sort((a, b) => b.updatedAt - a.updatedAt),
    folders: [...folders.values()].filter(visible).sort((a, b) => (a.position ?? 1e12) - (b.position ?? 1e12) || a.name.localeCompare(b.name, 'de')),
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
    pinned: raw.pinned === true,
    position: typeof raw.position === 'number' && Number.isFinite(raw.position) ? raw.position : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    deletedAt: typeof raw.deletedAt === 'number' ? raw.deletedAt : null,
    thumb: typeof raw.thumb === 'string' && raw.thumb.length < 400_000 ? raw.thumb : undefined,
    pageCount: typeof raw.pageCount === 'number' && raw.pageCount > 0 && raw.pageCount < 10_000 ? Math.round(raw.pageCount) : undefined,
    remoteVersion: typeof raw.remoteVersion === 'number' ? raw.remoteVersion : null,
    dirty: raw.dirty !== false,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : null,
  };
}

export function sanitizeFolder(raw: Partial<FolderRecord> & { id: string }): FolderRecord {
  const now = Date.now();
  return {
    id: String(raw.id),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : 'Ordner',
    parentId: typeof raw.parentId === 'string' && raw.parentId !== raw.id ? raw.parentId : null,
    color: (FOLDER_COLORS as readonly string[]).includes(raw.color as string) ? (raw.color as FolderColor) : 'ink',
    icon: (FOLDER_ICONS as readonly string[]).includes(raw.icon as string) ? (raw.icon as FolderIcon) : 'folder',
    position: typeof raw.position === 'number' && Number.isFinite(raw.position) ? raw.position : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    deletedAt: typeof raw.deletedAt === 'number' ? raw.deletedAt : null,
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
      folders = new Map(f.map((x) => [x.id, sanitizeFolder(x)]));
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
    await dedupeSamples();
    emit();
  })();
  return ready;
}

/**
 * Unveränderte Beispiel-Dokumente (frühere Versionen legten bei jedem Klick auf
 * „Jetzt losschreiben“ eine neue Kopie an) auf eines zusammenführen.
 */
async function dedupeSamples() {
  const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
  const groups = new Map<string, DocRecord[]>();
  for (const d of docs.values()) {
    if (!d.sample || d.deletedAt || d.favorite || d.pinned) continue;
    const k = `${d.ownerId ?? ''}|${norm(d.text)}`;
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    for (const extra of list.slice(1)) await purgeDoc(extra.id, false);
  }
}

export function subscribeDocs(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useLibrary() {
  return useSyncExternalStore(subscribeDocs, () => snapshot, () => snapshot);
}

export function getDoc(id: string): DocRecord | undefined {
  const d = docs.get(id);
  return d && visible(d) ? d : undefined;
}
/** Auch verborgene Einträge (für die Synchronisierung). */
export function peekDoc(id: string): DocRecord | undefined {
  return docs.get(id);
}
export function peekFolder(id: string): FolderRecord | undefined {
  return folders.get(id);
}

export function allDocs(): DocRecord[] {
  return [...docs.values()].filter(visible);
}
export function allFolders(): FolderRecord[] {
  return [...folders.values()].filter(visible);
}

export function getActiveUser() {
  return activeUser;
}
export function setActiveUser(uid: string | null) {
  if (uid === activeUser) return;
  activeUser = uid;
  emit();
}

/** Einträge eines Kontos (für die Synchronisierung). */
export function ownedDocs(uid: string): DocRecord[] {
  return [...docs.values()].filter((d) => d.ownerId === uid);
}
export function ownedFolders(uid: string): FolderRecord[] {
  return [...folders.values()].filter((f) => f.ownerId === uid);
}

/** Anzahl der Gast-Dokumente (ohne Beispiele), die in ein Konto übernommen werden könnten. */
export function guestDocCount(): number {
  return guestDocs().length;
}
/** Gast-Dokumente (ohne Beispiele und Papierkorb), neueste zuerst. */
export function guestDocs(): DocRecord[] {
  return [...docs.values()].filter((d) => d.ownerId === null && !d.sample && !d.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Gast-Dokumente und -Ordner dem Konto zuordnen (nach Zustimmung). Mit `ids` nur
 * die ausgewählten Dokumente und die Ordner, in denen sie liegen (samt
 * Elternordnern); ohne `ids` alles einschließlich Papierkorb und leerer Ordner.
 */
export async function claimGuestData(uid: string, ids?: Iterable<string>): Promise<number> {
  const pick = ids ? new Set(ids) : null;
  const take = (d: DocRecord) => d.ownerId === null && !d.sample && (pick ? pick.has(d.id) : true);
  const folderIds = new Set<string>();
  if (pick) {
    for (const d of docs.values()) {
      if (!take(d)) continue;
      for (let f = d.folderId, n = 0; f && n < 30; n++) {
        folderIds.add(f);
        f = folders.get(f)?.parentId ?? null;
      }
    }
  }
  let n = 0;
  for (const f of [...folders.values()]) {
    if (f.ownerId !== null || (pick && !folderIds.has(f.id))) continue;
    const next = { ...f, ownerId: uid, dirty: true };
    folders.set(f.id, next);
    await writeFolder(next).catch(() => undefined);
  }
  for (const d of [...docs.values()]) {
    if (!take(d)) continue;
    const next = { ...d, ownerId: uid, dirty: true };
    docs.set(d.id, next);
    await writeDoc(next).catch(() => undefined);
    n++;
  }
  emit();
  return n;
}

/** Nach dem Abmelden: lokale Kopien eines Kontos entfernen (sie liegen in der Cloud). */
export async function removeOwnerData(uid: string) {
  for (const d of ownedDocs(uid)) await purgeDoc(d.id, false, false);
  for (const f of ownedFolders(uid)) await removeFolderLocal(f.id, false);
  emit();
}

export function dirtyCount(uid: string): number {
  let n = 0;
  for (const d of docs.values()) if (d.ownerId === uid && d.dirty) n++;
  for (const f of folders.values()) if (f.ownerId === uid && f.dirty) n++;
  return n;
}

export function titleFromText(text: string): string {
  const first = text
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/\*\*|__|<\/?u>/g, '').replace(/\\[([].*$/, '').replace(/^```.*$/, '').trim())
    .find(Boolean);
  return (first || 'Ohne Titel').slice(0, 60);
}

/** Bekanntes Fach eines Ordners: eigener Name oder Name eines Elternordners, wenn er ein Schulfach ist,
 * sonst die Bezeichnung einer Fachvorlage (z. B. „Mathematik“). */
export function subjectForFolder(folderId: string | null | undefined): string | null {
  let id = folderId ?? null;
  for (let depth = 0; id && depth < 8; depth++) {
    const f = folders.get(id);
    if (!f || f.deletedAt) break;
    if (isSubjectName(f.name)) return f.name.trim();
    id = f.parentId ?? null;
  }
  if (!folderId) return null;
  const st = effectiveProfile(folderId, getPrefs(), (x) => folders.get(x)?.parentId);
  return st && st.profile.source === 'subject' && isSubjectName(st.profile.label) ? st.profile.label : null;
}

/**
 * Neuer automatischer Titel nach einer Textänderung. Dokumente, deren Titel noch nach der
 * früheren Regel (erste Zeile) entstanden ist, behalten diese Regel – vorhandene Bibliotheken
 * ändern sich nicht rückwirkend. Manuell vergebene Titel prüft der Aufrufer (`titleLocked`).
 */
export function nextAutoTitle(cur: Pick<DocRecord, 'title' | 'text' | 'folderId' | 'createdAt'>, text: string, folderId: string | null = cur.folderId): string {
  const created = new Date(cur.createdAt || Date.now());
  const subjOld = subjectForFolder(cur.folderId);
  const subjNow = folderId === cur.folderId ? subjOld : subjectForFolder(folderId);
  const newRule = cur.title === autoTitle(cur.text, subjOld, created) || cur.title === autoTitle(cur.text, subjNow, created);
  if (!newRule && cur.title === titleFromText(cur.text)) return titleFromText(text);
  return autoTitle(text, subjNow, created);
}

/** Bevorzugtes Exportformat des Fachordners (oder seines nächsten Elternordners mit Profil). */
export function folderExportFormat(folderId: string | null | undefined): 'native' | 'doc' | null {
  if (!folderId) return null;
  return effectiveProfile(folderId, getPrefs(), (id) => folders.get(id)?.parentId)?.profile.exportFormat ?? null;
}

/** Darstellungsvorgaben des Fachordners (oder seines nächsten Elternordners mit Profil), sonst null. */
export function folderProfileFor(folderId: string | null | undefined): Partial<Settings> | null {
  if (!folderId) return null;
  const st = effectiveProfile(folderId, getPrefs(), (id) => folders.get(id)?.parentId);
  if (!st) return null;
  const v = { ...st.values };
  // ausgeblendete/entfernte mitgelieferte Schrift → persönlicher Standard
  if (v.fontId && BUILTIN_FONTS.some((f) => f.id === v.fontId && f.hidden)) delete v.fontId;
  return v;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Neues Dokument. `keepId` (nur Sicherungs-Import): eine freie, gültige UUID aus `init.id`
 * übernehmen, damit ein späterer Import dasselbe Dokument wiedererkennt.
 */
export async function createDoc(init: Partial<DocRecord> = {}, opts: { keepId?: boolean } = {}): Promise<DocRecord> {
  await initDocs();
  const now = Date.now();
  // Priorität (§14A): bewusste Auswahl (init.settings) > Fachprofil des Ordners > persönlicher Standard > Werkseinstellung
  const profile = init.settings ? null : folderProfileFor(init.folderId);
  const settings = migrateSettings(({ ...(profile ?? {}), ...(init.settings ?? {}) }) as unknown as Record<string, unknown>);
  // neue Dokumente starten mit der zuletzt verwendeten (mitgelieferten) Schrift – außer Auswahl oder Profil legen sie fest
  const last = getPrefs().recentFonts[0];
  if (!init.settings?.fontId && !profile?.fontId && last && BUILTIN_FONTS.some((f) => f.id === last && !f.hidden)) settings.fontId = last;
  if (!init.settings?.seed) settings.seed = 1 + Math.floor(Math.random() * 99998);
  const d = sanitizeDoc({
    ...init,
    ownerId: init.ownerId !== undefined ? init.ownerId : activeUser,
    id: opts.keepId && typeof init.id === 'string' && UUID_RE.test(init.id) && !docs.has(init.id) ? init.id : newId(),
    title: init.title ?? autoTitle(init.text ?? '', subjectForFolder(init.folderId), new Date(now)),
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
const revs = new Map<string, number>();
/** Zähler lokaler Änderungen je Dokument (der Sync erkennt damit Änderungen während des Hochladens). */
export const docRev = (id: string) => revs.get(id) ?? 0;

export async function updateDoc(id: string, patch: Partial<DocRecord>, opts: { touch?: boolean; fromSync?: boolean } = {}): Promise<boolean> {
  const cur = docs.get(id);
  if (!cur) return false;
  // Nur Vorschaubild und Seitenzahl sind rein lokal; alles andere (auch Favorit, Ordner, Anheften) wird synchronisiert.
  const localOnly = Object.keys(patch).every((k) => k === 'thumb' || k === 'pageCount');
  const dirty = opts.fromSync ? (patch.dirty ?? false) : localOnly ? cur.dirty : true;
  if (!opts.fromSync && !localOnly) revs.set(id, docRev(id) + 1);
  const next: DocRecord = {
    ...cur,
    ...patch,
    id,
    updatedAt: opts.touch === false ? cur.updatedAt : (patch.updatedAt ?? Date.now()),
    dirty,
  };
  // Vom anderen Gerät mitgelieferte Titel bleiben erhalten; sonst Titel nach der Regel dieses Dokuments
  if (!next.titleLocked && patch.text !== undefined && !(opts.fromSync && patch.title !== undefined)) next.title = nextAutoTitle(cur, next.text, next.folderId);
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
  return createDoc({ ...d, title: `${d.title} (Kopie)`, titleLocked: true, favorite: false, pinned: false, position: null, sample: false, ownerId: d.ownerId, settings: { ...d.settings } });
}

export const trashDoc = (id: string) => updateDoc(id, { deletedAt: Date.now() });
export const restoreDoc = (id: string) => updateDoc(id, { deletedAt: null });

/** Endgültig löschen. Bereits hochgeladene Dokumente merkt sich die Sync zum Löschen auf dem Server. */
export async function purgeDoc(id: string, notify = true, track = true) {
  const d = docs.get(id);
  docs.delete(id);
  if (track && d && d.remoteVersion !== null && d.ownerId) pendingDeletes.add(`doc:${d.ownerId}:${id}`);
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
  for (const d of allDocs()) if (d.deletedAt) await purgeDoc(d.id, false);
  emit();
}

// ---------- Ordner ----------

export async function createFolder(name: string, init: Partial<Pick<FolderRecord, 'parentId' | 'color' | 'icon'>> = {}): Promise<FolderRecord> {
  await initDocs();
  const now = Date.now();
  const f = sanitizeFolder({ ...init, id: newId(), name: name.trim().slice(0, 60) || 'Neuer Ordner', createdAt: now, updatedAt: now, deletedAt: null, remoteVersion: null, dirty: true, ownerId: activeUser });
  folders.set(f.id, f);
  await writeFolder(f).catch(() => undefined);
  emit();
  return f;
}

export async function updateFolder(id: string, patch: Partial<FolderRecord>, fromSync = false) {
  const cur = folders.get(id);
  if (!cur) return;
  if (patch.parentId && wouldCycle(id, patch.parentId)) return;
  const next = sanitizeFolder({ ...cur, ...patch, id, updatedAt: fromSync ? (patch.updatedAt ?? cur.updatedAt) : Date.now(), dirty: fromSync ? false : true });
  folders.set(id, next);
  await writeFolder(next).catch(() => undefined);
  emit();
}

export async function putRemoteFolder(f: FolderRecord) {
  folders.set(f.id, f);
  await writeFolder(f).catch(() => undefined);
  emit();
}

/** Ordner nur lokal entfernen (von der Synchronisierung gemeldet). */
export async function removeFolderLocal(id: string, notify = true) {
  folders.delete(id);
  try {
    if (persistent) await tx(FOLDERS, 'readwrite', (s) => s.delete(id));
  } catch {
    /* ignorieren */
  }
  if (notify) emit();
}

/** Würde `parent` als Elternordner von `id` einen Kreis erzeugen? */
export function wouldCycle(id: string, parent: string | null): boolean {
  let cur = parent;
  for (let i = 0; cur && i < 20; i++) {
    if (cur === id) return true;
    cur = folders.get(cur)?.parentId ?? null;
  }
  return false;
}

/** Pfad vom obersten Ordner bis `id` (für Brotkrumen). */
export function folderPath(id: string | null): FolderRecord[] {
  const out: FolderRecord[] = [];
  let cur = id ? folders.get(id) : undefined;
  for (let i = 0; cur && i < 20; i++) {
    out.unshift(cur);
    cur = cur.parentId ? folders.get(cur.parentId) : undefined;
  }
  return out;
}

/** Ordner löschen: Dokumente und Unterordner wandern eine Ebene nach oben. */
export async function deleteFolder(id: string) {
  const f = folders.get(id);
  const up = f?.parentId ?? null;
  for (const d of [...docs.values()]) if (d.folderId === id) await updateDoc(d.id, { folderId: up });
  for (const sub of [...folders.values()]) if (sub.parentId === id) await updateFolder(sub.id, { parentId: up });
  folders.delete(id);
  if (f && f.remoteVersion !== null && f.ownerId) pendingDeletes.add(`folder:${f.ownerId}:${id}`);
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
  return { docs: allDocs().map((d) => ({ ...d, thumb: undefined })), folders: allFolders() };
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
