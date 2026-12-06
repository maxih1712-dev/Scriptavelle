import type { HandwritingSet } from './fonts/drawn';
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

// ---- IndexedDB für eigene Schriften und Handschriften (bleiben auf dem Gerät) ----

export interface StoredFont {
  id: string;
  name: string;
  fileName: string;
  data: ArrayBuffer;
  addedAt: number;
}

const DB = 'schreibblatt';
const FONTS = 'fonts';
const HANDS = 'handwriting';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FONTS)) db.createObjectStore(FONTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(HANDS)) db.createObjectStore(HANDS, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

export const fontStore = {
  all: () => tx<StoredFont[]>(FONTS, 'readonly', (s) => s.getAll() as IDBRequest<StoredFont[]>),
  get: (id: string) => tx<StoredFont | undefined>(FONTS, 'readonly', (s) => s.get(id) as IDBRequest<StoredFont | undefined>),
  put: (f: StoredFont) => tx(FONTS, 'readwrite', (s) => s.put(f)),
  remove: (id: string) => tx(FONTS, 'readwrite', (s) => s.delete(id)),
};

export const handStore = {
  all: () => tx<HandwritingSet[]>(HANDS, 'readonly', (s) => s.getAll() as IDBRequest<HandwritingSet[]>),
  get: (id: string) => tx<HandwritingSet | undefined>(HANDS, 'readonly', (s) => s.get(id) as IDBRequest<HandwritingSet | undefined>),
  put: (h: HandwritingSet) => tx(HANDS, 'readwrite', (s) => s.put(h)),
  remove: (id: string) => tx(HANDS, 'readwrite', (s) => s.delete(id)),
};
