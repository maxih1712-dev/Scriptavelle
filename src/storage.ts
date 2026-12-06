import type { Settings } from './engine/types';

const KEY = 'schreibblatt.v1';

export interface SavedState {
  text: string;
  isSample: boolean;
  settings: Settings;
  currentPage: number;
  view: 'text' | 'preview';
}

export function loadState(): Partial<SavedState> | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Partial<SavedState>) : null;
  } catch {
    return null;
  }
}

export function saveState(s: SavedState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

// ---- IndexedDB für eigene Schriften (bleiben auf dem Gerät) ----

export interface StoredFont {
  id: string;
  name: string;
  fileName: string;
  data: ArrayBuffer;
  addedAt: number;
}

const DB = 'schreibblatt';
const STORE = 'fonts';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

export const fontStore = {
  all: () => tx<StoredFont[]>('readonly', (s) => s.getAll() as IDBRequest<StoredFont[]>),
  get: (id: string) => tx<StoredFont | undefined>('readonly', (s) => s.get(id) as IDBRequest<StoredFont | undefined>),
  put: (f: StoredFont) => tx('readwrite', (s) => s.put(f)),
  remove: (id: string) => tx('readwrite', (s) => s.delete(id)),
};
