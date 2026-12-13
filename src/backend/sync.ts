// Cloud-Synchronisierung (local-first).
//
// Ablauf je Durchgang: Löschungen senden → Ordner holen/senden → Dokumente
// holen/senden → Handschriften holen/senden → Einstellungen abgleichen.
//
// Konflikte: Jede Zeile trägt eine Server-Version. Eine lokale Änderung wird
// nur gespeichert, wenn sie auf der aktuellen Server-Version beruht. Sonst
// bleibt der lokale Stand als „Konfliktkopie“ erhalten und der Server-Stand
// wird übernommen – es geht nichts verloren.

import { useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { migrateSettings } from '../engine/settings';
import {
  createDoc,
  dirtyCount,
  docRev,
  ownedDocs,
  ownedFolders,
  peekDoc,
  peekFolder,
  pendingDeletes,
  purgeDoc,
  putRemoteDoc,
  putRemoteFolder,
  removeFolderLocal,
  sanitizeDoc,
  sanitizeFolder,
  savePendingDeletes,
  subscribeDocs,
  updateDoc,
  type DocRecord,
  type FolderRecord,
} from '../data/docs';
import { getPrefs, sanitizePrefs, setPrefs, subscribePrefs, type Prefs } from '../data/prefs';
import { allHandwritings, HANDS_CHANGED, removeHandwritingLocal, saveHandwriting } from '../fonts/manager';
import type { HandwritingSet } from '../fonts/drawn';
import { getRemoteConfig } from './remoteConfig';
import { germanError } from './client';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'paused';

export interface SyncState {
  status: SyncStatus;
  lastSync: number | null;
  error: string | null;
  /** Anzahl der in diesem Durchgang angelegten Konfliktkopien */
  conflicts: number;
  pending: number;
}

let state: SyncState = { status: 'off', lastSync: null, error: null, conflicts: 0, pending: 0 };
const listeners = new Set<() => void>();
function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export function getSyncState() {
  return state;
}
export function useSync(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

// ---------------------------------------------------------------------------
// Merkstellen je Konto (Server-Zeitstempel, nie die Geräteuhr)

interface Cursor {
  docs: string | null;
  folders: string | null;
  hands: string | null;
  prefsVersion: number;
  /** prefs.updatedAt beim letzten Abgleich */
  prefsSyncedAt: number;
}
const cursorKey = (uid: string) => `scriptavelle.sync.${uid}`;
const prefsBaseKey = (uid: string) => `scriptavelle.sync.${uid}.prefsBase`;
function loadPrefsBase(uid: string): Prefs | null {
  try {
    const raw = localStorage.getItem(prefsBaseKey(uid));
    return raw ? sanitizePrefs(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
function savePrefsBase(uid: string, p: Prefs) {
  try {
    localStorage.setItem(prefsBaseKey(uid), JSON.stringify(p));
  } catch {
    /* ignorieren */
  }
}
function loadCursor(uid: string): Cursor {
  try {
    const c = JSON.parse(localStorage.getItem(cursorKey(uid)) || 'null');
    if (c && typeof c === 'object') return { docs: c.docs ?? null, folders: c.folders ?? null, hands: c.hands ?? null, prefsVersion: c.prefsVersion ?? 0, prefsSyncedAt: c.prefsSyncedAt ?? 0 };
  } catch {
    /* ignorieren */
  }
  return { docs: null, folders: null, hands: null, prefsVersion: 0, prefsSyncedAt: 0 };
}
function saveCursor(uid: string, c: Cursor) {
  try {
    localStorage.setItem(cursorKey(uid), JSON.stringify(c));
  } catch {
    /* ignorieren */
  }
}
/** Einstellungen beim nächsten Durchgang vollständig vom Konto holen (nach Kontowechsel). */
export function forgetPrefsCursor(uid: string) {
  const c = loadCursor(uid);
  saveCursor(uid, { ...c, prefsVersion: 0, prefsSyncedAt: 0 });
  try {
    localStorage.removeItem(prefsBaseKey(uid));
  } catch {
    /* ignorieren */
  }
}
export function forgetCursor(uid: string) {
  try {
    localStorage.removeItem(cursorKey(uid));
    localStorage.removeItem(prefsBaseKey(uid));
  } catch {
    /* ignorieren */
  }
}

// ---------------------------------------------------------------------------
// Umwandlung Server ↔ lokal

interface DocRow {
  id: string;
  user_id: string;
  folder_id: string | null;
  title: string;
  body: string;
  settings: Record<string, unknown>;
  title_locked: boolean;
  favorite: boolean;
  current_page: number;
  pinned?: boolean;
  position?: number | null;
  version: number;
  client_created_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  purged: boolean;
}
interface FolderRow {
  id: string;
  user_id: string;
  name: string;
  parent_id?: string | null;
  color?: string;
  icon?: string;
  position?: number | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
interface HandRow {
  id: string;
  user_id: string;
  name: string;
  source: 'drawn' | 'scan';
  data: { glyphs?: unknown; thickness?: unknown; createdAt?: unknown };
  consent_at: string;
  version: number;
  updated_at: string;
  deleted_at: string | null;
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);
const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

export function docFromRow(r: DocRow, keep?: DocRecord): DocRecord {
  return sanitizeDoc({
    id: r.id,
    title: r.title || 'Ohne Titel',
    titleLocked: r.title_locked,
    text: r.body,
    settings: migrateSettings(r.settings),
    folderId: r.folder_id,
    favorite: r.favorite,
    sample: false,
    currentPage: r.current_page,
    pinned: r.pinned === true,
    position: typeof r.position === 'number' ? r.position : null,
    createdAt: ms(r.client_created_at) ?? ms(r.created_at) ?? Date.now(),
    updatedAt: ms(r.updated_at) ?? Date.now(),
    deletedAt: ms(r.deleted_at),
    thumb: keep && keep.text === r.body ? keep.thumb : undefined,
    pageCount: keep && keep.text === r.body ? keep.pageCount : undefined,
    remoteVersion: r.version,
    dirty: false,
    ownerId: r.user_id,
  });
}

// ---------------------------------------------------------------------------
// Reine Entscheidungslogik (getestet in src/backend/sync.test.ts)

export type RemoteDecision = 'insert' | 'skip' | 'apply' | 'conflict' | 'purge';
/** Was passiert mit einer vom Server geholten Zeile? */
export function decideRemote(local: Pick<DocRecord, 'remoteVersion' | 'dirty'> | undefined, remote: { version: number; purged?: boolean }): RemoteDecision {
  if (remote.purged) return local ? 'purge' : 'skip';
  if (!local) return 'insert';
  if (local.remoteVersion !== null && remote.version <= local.remoteVersion) return 'skip';
  return local.dirty ? 'conflict' : 'apply';
}

const stable = (v: unknown): string =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? `{${Object.keys(v as object)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
        .join(',')}}`
    : JSON.stringify(v ?? null);

/**
 * Gleicher Inhalt auf beiden Seiten (Titel, Text, Blatt)? Dann ist eine
 * „Konfliktkopie“ überflüssig – z. B. wenn ein übernommenes Gastdokument aus
 * einer Sicherung schon unverändert im Konto liegt. Verhindert Duplikate bei
 * wiederholter Anmeldung oder Übernahme.
 */
export function sameDocContent(local: Pick<DocRecord, 'title' | 'text' | 'settings'>, remote: { title: string; body: string; settings: Record<string, unknown> }): boolean {
  return local.text === remote.body && (local.title || 'Ohne Titel') === (remote.title || 'Ohne Titel') && stable(migrateSettings(local.settings as unknown as Record<string, unknown>)) === stable(migrateSettings(remote.settings));
}

/**
 * Einstellungen zusammenführen, wenn beide Seiten geändert wurden.
 * Mit `base` (Stand des letzten Abgleichs) als Drei-Wege-Abgleich: Was eine Seite
 * entfernt hat, bleibt entfernt; was eine Seite hinzugefügt hat, kommt dazu.
 * Ohne `base` (erster Abgleich) wird vereinigt – nichts geht verloren.
 */
const versionCmp = (a: string, b: string) => {
  const [a1 = 0, a2 = 0] = a.split('.').map(Number);
  const [b1 = 0, b2 = 0] = b.split('.').map(Number);
  return a1 - b1 || a2 - b2;
};

export function mergePrefs(local: Prefs, remote: Prefs, base?: Prefs | null): Prefs {
  const merge3 = <T,>(a: T[], b: T[], o: T[] | undefined, key: (x: T) => string): T[] => {
    const ka = new Set(a.map(key));
    const kb = new Set(b.map(key));
    const ko = o ? new Set(o.map(key)) : null;
    // in beiden vorhanden, oder neu auf einer Seite (nicht im Ausgangsstand)
    const keepA = a.filter((x) => kb.has(key(x)) || !ko || !ko.has(key(x)));
    const seen = new Set(keepA.map(key));
    const addB = b.filter((x) => !seen.has(key(x)) && (ka.has(key(x)) || !ko || !ko.has(key(x))));
    return [...keepA, ...addB];
  };
  const id = <T extends { id: string }>(x: T) => x.id;
  const self = (x: string) => x;
  const tweaks: Prefs['fontTweaks'] = { ...remote.fontTweaks, ...local.fontTweaks };
  if (base) for (const k of Object.keys(base.fontTweaks)) if (!(k in local.fontTweaks) || !(k in remote.fontTweaks)) delete tweaks[k];
  // Fachordner-Profile: je Ordner gewinnt die neuere Zuweisung; entfernt = auf einer Seite seit dem Ausgangsstand gelöscht
  const fp: Prefs['folderProfiles'] = { ...remote.folderProfiles };
  for (const [k, v] of Object.entries(local.folderProfiles)) if (!fp[k] || v.updatedAt >= fp[k].updatedAt) fp[k] = v;
  if (base)
    for (const [k, b] of Object.entries(base.folderProfiles)) {
      const l = local.folderProfiles[k];
      const r = remote.folderProfiles[k];
      if ((!l && (!r || r.updatedAt <= b.updatedAt)) || (!r && (!l || l.updatedAt <= b.updatedAt))) delete fp[k];
    }
  return sanitizePrefs({
    ...remote,
    ...local,
    favoriteFonts: merge3(local.favoriteFonts, remote.favoriteFonts, base?.favoriteFonts, self),
    recentFonts: merge3(local.recentFonts, remote.recentFonts, base?.recentFonts, self).slice(0, 8),
    handPresets: merge3(local.handPresets, remote.handPresets, base?.handPresets, id),
    paperTemplates: merge3(local.paperTemplates, remote.paperTemplates, base?.paperTemplates, id),
    fontTweaks: tweaks,
    folderProfiles: fp,
    // Update-Vorstellung: gesehen auf einem Gerät = gesehen im Konto
    updateIntroSeen: [local.updateIntroSeen, remote.updateIntroSeen].sort(versionCmp).pop() ?? '',
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  });
}

// ---------------------------------------------------------------------------
// Engine

let sb: SupabaseClient | null = null;
let uid: string | null = null;
let running: Promise<void> | null = null;
let again = false;
let timer: number | undefined;
let interval: number | undefined;
const unsubs: (() => void)[] = [];

const PAGE = 500;

async function pullTable<T extends { updated_at: string }>(table: string, since: string | null, cols = '*'): Promise<T[]> {
  if (!sb || !uid) return [];
  const out: T[] = [];
  let cursor = since;
  for (let guard = 0; guard < 200; guard++) {
    let q = sb.from(table).select(cols).eq('user_id', uid).order('updated_at', { ascending: true }).limit(PAGE);
    if (cursor) q = q.gte('updated_at', cursor);
    const { data, error } = await q;
    if (error) throw error;
    const rows = (data ?? []) as unknown as T[];
    // Zeilen mit identischem Zeitstempel an der Grenze nicht endlos wiederholen
    const fresh = rows.filter((r) => !out.some((o) => (o as unknown as { id: string }).id === (r as unknown as { id: string }).id));
    out.push(...fresh);
    if (rows.length < PAGE || !fresh.length) break;
    cursor = rows[rows.length - 1].updated_at;
  }
  return out;
}

const maxStamp = (cur: string | null, rows: { updated_at: string }[]) =>
  rows.reduce<string | null>((m, r) => (!m || r.updated_at > m ? r.updated_at : m), cur);

async function conflictCopy(local: DocRecord) {
  await createDoc({
    ...local,
    title: `${local.title} (Konflikt – dieses Gerät)`.slice(0, 120),
    titleLocked: true,
    ownerId: local.ownerId,
    remoteVersion: null,
    favorite: local.favorite,
    settings: { ...local.settings },
  });
}

async function applyDocRow(r: DocRow): Promise<boolean> {
  const local = peekDoc(r.id);
  switch (decideRemote(local, r)) {
    case 'purge':
      await purgeDoc(r.id, true, false);
      return false;
    case 'insert':
    case 'apply':
      await putRemoteDoc(docFromRow(r, local));
      return false;
    case 'conflict':
      if (sameDocContent(local!, r)) {
        await putRemoteDoc(docFromRow(r, local));
        return false;
      }
      await conflictCopy(local!);
      await putRemoteDoc(docFromRow(r, local));
      return true;
    default:
      return false;
  }
}

async function pushDeletes() {
  if (!sb || !uid) return;
  for (const key of [...pendingDeletes]) {
    const [kind, owner, id] = key.split(':');
    if (owner !== uid || !id) continue;
    let error: unknown = null;
    if (kind === 'doc') {
      const res = await sb.rpc('save_document', {
        p_id: id, p_base_version: 0, p_title: '', p_body: '', p_settings: {}, p_folder_id: null, p_title_locked: false,
        p_favorite: false, p_current_page: 0, p_deleted_at: new Date().toISOString(), p_client_created_at: null, p_purged: true, p_snapshot: false, p_pinned: false, p_position: null,
      });
      error = res.error;
    } else if (kind === 'folder') {
      error = (await sb.from('folders').update({ deleted_at: new Date().toISOString() }).eq('id', id)).error;
    } else if (kind === 'hand') {
      error = (await sb.from('handwritings').update({ deleted_at: new Date().toISOString(), data: {} }).eq('id', id)).error;
    }
    if (error) throw error;
    pendingDeletes.delete(key);
    savePendingDeletes();
  }
}

async function syncFolders(c: Cursor) {
  if (!sb || !uid) return;
  const rows = await pullTable<FolderRow>('folders', c.folders);
  for (const r of rows) {
    const local = peekFolder(r.id);
    if (r.deleted_at) {
      if (local) await removeFolderLocal(r.id);
      continue;
    }
    if (local && local.remoteVersion !== null && r.version <= local.remoteVersion) continue;
    // Ordnernamen: bei gleichzeitiger Änderung gewinnt der Server (Ordner enthalten keine Inhalte)
    const next: FolderRecord = sanitizeFolder({
      id: r.id,
      name: r.name,
      parentId: r.parent_id ?? null,
      color: r.color as FolderRecord['color'],
      icon: r.icon as FolderRecord['icon'],
      position: r.position ?? null,
      createdAt: ms(r.created_at) ?? Date.now(),
      updatedAt: ms(r.updated_at) ?? Date.now(),
      deletedAt: null,
      remoteVersion: r.version,
      dirty: false,
      ownerId: r.user_id,
    });
    await putRemoteFolder(next);
  }
  c.folders = maxStamp(c.folders, rows);
  // Elternordner zuerst hochladen, damit die Verknüpfung auf dem Server gültig ist
  const depth = (f: FolderRecord) => {
    let n = 0;
    for (let p = f.parentId; p && n < 20; n++) p = peekFolder(p)?.parentId ?? null;
    return n;
  };
  for (const f of ownedFolders(uid).sort((a, b) => depth(a) - depth(b))) {
    if (!f.dirty) continue;
    const startedAt = f.updatedAt;
    const { data, error } = await sb
      .from('folders')
      .upsert({ id: f.id, user_id: uid, name: f.name, parent_id: f.parentId, color: f.color, icon: f.icon, position: f.position, deleted_at: null })
      .select('version')
      .single();
    if (error) throw error;
    const cur = peekFolder(f.id);
    if (cur) {
      await putRemoteFolder({ ...cur, remoteVersion: data.version as number, dirty: cur.updatedAt !== startedAt });
    }
  }
}

async function syncDocs(c: Cursor) {
  if (!sb || !uid) return;
  const rows = await pullTable<DocRow>('documents', c.docs);
  let conflicts = 0;
  for (const r of rows) if (await applyDocRow(r)) conflicts++;
  c.docs = maxStamp(c.docs, rows);
  for (const d of ownedDocs(uid)) {
    if (!d.dirty) continue;
    const startedRev = docRev(d.id);
    const { data, error } = await sb.rpc('save_document', {
      p_id: d.id,
      p_base_version: d.remoteVersion ?? 0,
      p_title: d.title,
      p_body: d.text,
      p_settings: d.settings,
      p_folder_id: d.folderId,
      p_title_locked: d.titleLocked,
      p_favorite: d.favorite,
      p_current_page: d.currentPage,
      p_deleted_at: iso(d.deletedAt),
      p_client_created_at: iso(d.createdAt),
      p_purged: false,
      p_snapshot: restoreSnapshots.delete(d.id),
      p_pinned: d.pinned,
      p_position: d.position,
    });
    if (error) throw error;
    const res = data as { status: string; version?: number; remote?: DocRow };
    if (res.status === 'ok' && typeof res.version === 'number') {
      const cur = peekDoc(d.id);
      if (cur) await updateDoc(d.id, { remoteVersion: res.version, dirty: docRev(d.id) !== startedRev }, { touch: false, fromSync: true });
    } else if (res.status === 'conflict' && res.remote) {
      if (await applyDocRow(res.remote)) conflicts++;
    }
  }
  if (conflicts) set({ conflicts: state.conflicts + conflicts });
}

async function syncHands(c: Cursor) {
  if (!sb || !uid) return;
  const rows = await pullTable<HandRow>('handwritings', c.hands);
  const locals = new Map((await allHandwritings()).map((h) => [h.id, h]));
  for (const r of rows) {
    const local = locals.get(r.id);
    if (r.deleted_at) {
      if (local) await removeHandwritingLocal(r.id);
      continue;
    }
    if (local && local.remoteVersion != null && r.version <= local.remoteVersion) continue;
    if (local?.dirty) {
      // gleichzeitige Änderung: lokale Fassung als Kopie behalten
      await saveHandwriting({ ...local, id: `${local.id}-k${Date.now().toString(36)}`, name: `${local.name} (Konflikt)`.slice(0, 80), remoteVersion: null });
    }
    const data = r.data ?? {};
    const set: HandwritingSet = {
      id: r.id,
      name: r.name,
      glyphs: Array.isArray(data.glyphs) ? (data.glyphs as HandwritingSet['glyphs']) : [],
      thickness: typeof data.thickness === 'number' ? data.thickness : 60,
      source: r.source,
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
      updatedAt: ms(r.updated_at) ?? Date.now(),
      consentAt: ms(r.consent_at) ?? undefined,
      ownerId: r.user_id,
      remoteVersion: r.version,
      dirty: false,
    };
    await saveHandwriting(set, true);
  }
  c.hands = maxStamp(c.hands, rows);
  for (const h of await allHandwritings()) {
    if (h.ownerId !== uid || !h.dirty) continue;
    const { data, error } = await sb
      .from('handwritings')
      .upsert({
        id: h.id,
        user_id: uid,
        name: h.name.slice(0, 80) || 'Eigene Handschrift',
        source: h.source === 'scan' ? 'scan' : 'drawn',
        data: { glyphs: h.glyphs, thickness: h.thickness, createdAt: h.createdAt },
        consent_at: new Date(h.consentAt ?? h.createdAt).toISOString(),
        deleted_at: null,
      })
      .select('version')
      .single();
    if (error) throw error;
    const now = (await allHandwritings()).find((x) => x.id === h.id);
    if (now) await saveHandwriting({ ...now, remoteVersion: data.version as number, dirty: now.updatedAt !== h.updatedAt }, true);
  }
}

async function syncPrefs(c: Cursor) {
  if (!sb || !uid) return;
  const { data: row, error } = await sb.from('user_settings').select('prefs, version').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  const local = getPrefs();
  const localChanged = local.updatedAt > c.prefsSyncedAt;
  let base = c.prefsVersion;
  let toPush: Prefs | null = null;
  if (row && row.version > c.prefsVersion) {
    const remote = sanitizePrefs(row.prefs);
    if (localChanged) {
      toPush = mergePrefs(local, remote, loadPrefsBase(uid));
      setPrefs(toPush, true);
    } else {
      setPrefs(remote, true);
      savePrefsBase(uid, remote);
    }
    base = row.version;
    c.prefsVersion = row.version;
    c.prefsSyncedAt = getPrefs().updatedAt;
  } else if (localChanged || !row) {
    toPush = local;
    base = row?.version ?? 0;
  }
  if (!toPush) return;
  const { data, error: e2 } = await sb.rpc('save_settings', { p_base_version: base, p_prefs: toPush });
  if (e2) throw e2;
  const res = data as { status: string; version?: number };
  if (res.status === 'ok' && typeof res.version === 'number') {
    c.prefsVersion = res.version;
    c.prefsSyncedAt = getPrefs().updatedAt;
    savePrefsBase(uid, toPush);
  } else {
    // Server hat sich zwischenzeitlich geändert → im nächsten Durchgang zusammenführen
    again = true;
  }
}

/** Ein vollständiger Durchgang. Mehrfachaufrufe werden zusammengefasst. */
export function syncNow(): Promise<void> {
  if (!sb || !uid) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        set({ status: 'offline', pending: uid ? dirtyCount(uid) : 0 });
        break;
      }
      if (getRemoteConfig().maintenance.enabled) {
        set({ status: 'paused' });
        break;
      }
      const me: string = uid as string;
      set({ status: 'syncing', error: null });
      const c = loadCursor(me);
      try {
        await pushDeletes();
        await syncFolders(c);
        await syncDocs(c);
        await syncHands(c);
        await syncPrefs(c);
        if (uid !== me) break;
        saveCursor(me, c);
        set({ status: 'idle', lastSync: Date.now(), pending: dirtyCount(me) });
      } catch (e) {
        saveCursor(me, c);
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        set({ status: offline ? 'offline' : 'error', error: offline ? null : germanError(e), pending: dirtyCount(me) });
        break;
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Nach lokalen Änderungen gesammelt synchronisieren. */
export function scheduleSync(delay = 2500) {
  if (!sb || !uid) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), delay);
  set({ pending: dirtyCount(uid) });
}

/** Beim Wiederherstellen einer älteren Fassung: aktuellen Server-Stand zusätzlich sichern. */
const restoreSnapshots = new Set<string>();
export function markRestore(docId: string) {
  restoreSnapshots.add(docId);
}

export function startSync(client: SupabaseClient, userId: string) {
  stopSync();
  sb = client;
  uid = userId;
  set({ status: 'idle', error: null, conflicts: 0, pending: dirtyCount(userId) });
  // Neu planen, sobald sich ein noch nicht hochgeladener Eintrag ändert
  let sig = '';
  unsubs.push(
    subscribeDocs(() => {
      if (!uid) return;
      let n = 0;
      let latest = 0;
      for (const d of ownedDocs(uid)) if (d.dirty) (n++, (latest = Math.max(latest, d.updatedAt)));
      for (const f of ownedFolders(uid)) if (f.dirty) (n++, (latest = Math.max(latest, f.updatedAt)));
      const next = `${n}:${latest}`;
      if (next !== sig) {
        sig = next;
        if (n > 0) scheduleSync();
      }
    }),
  );
  let lastPrefs = getPrefs().updatedAt;
  unsubs.push(
    subscribePrefs(() => {
      const p = getPrefs();
      if (p.updatedAt !== lastPrefs) {
        lastPrefs = p.updatedAt;
        scheduleSync(4000);
      }
    }),
  );
  const onHands = () => scheduleSync();
  const onOnline = () => void syncNow();
  const onOffline = () => set({ status: 'offline' });
  const onVisible = () => document.visibilityState === 'visible' && void syncNow();
  const onHide = () => document.visibilityState === 'hidden' && uid && dirtyCount(uid) > 0 && void syncNow();
  // Wechsel zurück in dieses Fenster (z. B. vom iPad an den Mac): kurz nachsehen, was neu ist
  let lastFocus = 0;
  const onFocus = () => {
    if (Date.now() - lastFocus < 5000) return;
    lastFocus = Date.now();
    void syncNow();
  };
  window.addEventListener('focus', onFocus);
  unsubs.push(() => window.removeEventListener('focus', onFocus));
  window.addEventListener(HANDS_CHANGED, onHands);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  document.addEventListener('visibilitychange', onHide);
  unsubs.push(() => {
    window.removeEventListener(HANDS_CHANGED, onHands);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
    document.removeEventListener('visibilitychange', onHide);
  });
  interval = window.setInterval(() => document.visibilityState === 'visible' && void syncNow(), 30_000);
  void syncNow();
}

export function stopSync() {
  unsubs.splice(0).forEach((u) => u());
  window.clearTimeout(timer);
  window.clearInterval(interval);
  sb = null;
  uid = null;
  set({ status: 'off', error: null, pending: 0 });
}

/** Ältere Fassungen eines Dokuments (Versionsverlauf, nur mit Konto). */
export async function listVersions(client: SupabaseClient, docId: string) {
  const { data, error } = await client
    .from('document_versions')
    .select('id, version, title, body, settings, created_at')
    .eq('document_id', docId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as { id: number; version: number; title: string; body: string; settings: Record<string, unknown>; created_at: string }[];
}
