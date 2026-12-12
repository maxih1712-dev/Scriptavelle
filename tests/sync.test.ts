// @vitest-environment jsdom
// Synchronisierung zweier Geräte gegen eine echte Postgres-Datenbank mit dem
// Scriptavelle-Schema (RLS, Trigger, RPCs). Benötigt eine erreichbare Postgres-
// Instanz über PGHOST/PGPORT/PGUSER; ohne SCRIPTAVELLE_TEST_PG wird übersprungen.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { freshDatabase, PgSupabase } from './support/pgSupabase';

const enabled = !!process.env.SCRIPTAVELLE_TEST_PG;
const UID = '00000000-0000-0000-0000-0000000000aa';
const OTHER = '00000000-0000-0000-0000-0000000000bb';

type Mods = {
  docs: typeof import('../src/data/docs');
  prefs: typeof import('../src/data/prefs');
  sync: typeof import('../src/backend/sync');
  fonts: typeof import('../src/fonts/manager');
};

/** Ein simuliertes Gerät: eigene Modulinstanzen und eigener localStorage. */
async function device(pool: pg.Pool, uid: string) {
  const store: Record<string, string> = {};
  const enter = () => {
    localStorage.clear();
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  };
  const leave = () => {
    for (const k of Object.keys(store)) delete store[k];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      store[k] = localStorage.getItem(k)!;
    }
  };
  vi.resetModules();
  enter();
  const m: Mods = {
    docs: await import('../src/data/docs'),
    prefs: await import('../src/data/prefs'),
    sync: await import('../src/backend/sync'),
    fonts: await import('../src/fonts/manager'),
  };
  await m.docs.initDocs();
  m.docs.setActiveUser(uid);
  leave();
  const client = new PgSupabase(pool, uid);
  return {
    m,
    client,
    async act<T>(fn: (m: Mods) => Promise<T> | T): Promise<T> {
      enter();
      try {
        return await fn(m);
      } finally {
        leave();
      }
    },
    async sync() {
      return this.act(async () => {
        m.sync.startSync(client as never, uid);
        await m.sync.syncNow();
        await m.sync.syncNow();
        const st = m.sync.getSyncState();
        m.sync.stopSync();
        return st;
      });
    },
  };
}

describe.skipIf(!enabled)('Cloud-Synchronisierung (zwei Geräte, echte Datenbank)', () => {
  let pool: pg.Pool;
  let A: Awaited<ReturnType<typeof device>>;
  let B: Awaited<ReturnType<typeof device>>;
  let docId = '';

  beforeAll(async () => {
    pool = await freshDatabase('scriptavelle_sync_test');
    await pool.query(`insert into auth.users (id, email) values ($1, 'a@example.test'), ($2, 'b@example.test')`, [UID, OTHER]);
    // Seit Migration 3 gilt eine Anfrage nur mit bestehender Sitzung (Sitzungs-ID = Benutzer-ID im Test)
    await pool.query(`insert into auth.sessions (id, user_id) values ($1, $1), ($2, $2)`, [UID, OTHER]);
    A = await device(pool, UID);
    B = await device(pool, UID);
  });
  afterAll(async () => {
    await pool?.end();
  });

  it('lädt ein neues Dokument hoch und auf das zweite Gerät herunter', async () => {
    const d = await A.act(({ docs }) => docs.createDoc({ text: 'Hallo Welt\nZeile zwei' }));
    docId = d.id;
    const st = await A.sync();
    expect(st.status).toBe('idle');
    expect(A.m.docs.peekDoc(docId)).toMatchObject({ dirty: false, remoteVersion: 1 });
    await B.sync();
    expect(B.m.docs.getDoc(docId)).toMatchObject({ text: 'Hallo Welt\nZeile zwei', title: 'Hallo Welt', remoteVersion: 1, dirty: false });
  });

  it('übernimmt Änderungen vom anderen Gerät', async () => {
    await B.act(({ docs }) => docs.updateDoc(docId, { text: 'Von B geändert' }));
    await B.sync();
    await A.sync();
    expect(A.m.docs.getDoc(docId)).toMatchObject({ text: 'Von B geändert', remoteVersion: 2, dirty: false });
  });

  it('verliert bei gleichzeitiger Änderung nichts (Konfliktkopie)', async () => {
    await A.act(({ docs }) => docs.updateDoc(docId, { text: 'Fassung A' }));
    await B.act(({ docs }) => docs.updateDoc(docId, { text: 'Fassung B' }));
    await B.sync();
    const st = await A.sync();
    expect(st.conflicts).toBe(1);
    const aDocs = A.m.docs.allDocs();
    expect(A.m.docs.getDoc(docId)!.text).toBe('Fassung B');
    const copy = aDocs.find((d) => d.id !== docId && d.text === 'Fassung A');
    expect(copy?.title).toContain('Konflikt');
    expect(copy?.dirty).toBe(false); // bereits hochgeladen
    await B.sync();
    expect(B.m.docs.allDocs().map((d) => d.text).sort()).toEqual(['Fassung A', 'Fassung B']);
    const { rows } = await pool.query('select count(*)::int n from public.documents where not purged');
    expect(rows[0].n).toBe(2);
  });

  it('synchronisiert Ordner, Favoriten und Papierkorb', async () => {
    const f = await A.act(async ({ docs }) => {
      const folder = await docs.createFolder('Biologie');
      await docs.updateDoc(docId, { folderId: folder.id, favorite: true });
      return folder;
    });
    await A.sync();
    await B.sync();
    expect(B.m.docs.allFolders().map((x) => x.name)).toEqual(['Biologie']);
    expect(B.m.docs.getDoc(docId)).toMatchObject({ folderId: f.id, favorite: true });
    await B.act(({ docs }) => docs.trashDoc(docId));
    await B.sync();
    await A.sync();
    expect(A.m.docs.getDoc(docId)!.deletedAt).not.toBeNull();
  });

  it('löscht endgültig auf allen Geräten (Löschmarke)', async () => {
    await A.act(({ docs }) => docs.purgeDoc(docId));
    await A.sync();
    const { rows } = await pool.query('select purged, body from public.documents where id = $1', [docId]);
    expect(rows[0]).toEqual({ purged: true, body: '' });
    await B.sync();
    expect(B.m.docs.peekDoc(docId)).toBeUndefined();
  });

  it('führt Einstellungen beider Geräte zusammen', async () => {
    await A.act(({ prefs }) => prefs.toggleFavoriteFont('font-a'));
    await B.act(({ prefs }) => prefs.toggleFavoriteFont('font-b'));
    await A.sync();
    await B.sync();
    await A.sync();
    expect(A.m.prefs.getPrefs().favoriteFonts.sort()).toEqual(['font-a', 'font-b']);
    expect(B.m.prefs.getPrefs().favoriteFonts.sort()).toEqual(['font-a', 'font-b']);
  });

  it('arbeitet offline weiter und lädt später hoch', async () => {
    A.client.online = false;
    const d = await A.act(({ docs }) => docs.createDoc({ text: 'Offline geschrieben' }));
    const st = await A.sync();
    expect(['error', 'offline']).toContain(st.status);
    expect(A.m.docs.peekDoc(d.id)!.dirty).toBe(true);
    A.client.online = true;
    expect((await A.sync()).status).toBe('idle');
    await B.sync();
    expect(B.m.docs.getDoc(d.id)?.text).toBe('Offline geschrieben');
  });

  it('lädt Gast-Dokumente erst nach Zustimmung hoch', async () => {
    const guest = await A.act(({ docs }) => docs.createDoc({ text: 'Gast-Notiz', ownerId: null }));
    await A.sync();
    let { rows } = await pool.query('select 1 from public.documents where id = $1', [guest.id]);
    expect(rows.length).toBe(0);
    await A.act(({ docs }) => docs.claimGuestData(UID));
    await A.sync();
    ({ rows } = await pool.query('select 1 from public.documents where id = $1', [guest.id]));
    expect(rows.length).toBe(1);
  });

  it('legt bei identischem Inhalt keine Konfliktkopie an (keine Duplikate)', async () => {
    const d = await A.act(({ docs }) => docs.createDoc({ text: 'Aus der Sicherung' }));
    await A.sync();
    // Gerät B hat dasselbe Dokument als Gast (z. B. Sicherung importiert) und übernimmt es
    await B.act(({ docs }) => docs.createDoc({ id: d.id, text: d.text, title: d.title, settings: d.settings, ownerId: null }, { keepId: true }));
    const before = (await pool.query('select count(*)::int n from public.documents where not purged')).rows[0].n;
    await B.act(({ docs }) => docs.claimGuestData(UID));
    const st = await B.sync();
    expect(st.conflicts).toBe(0);
    expect(B.m.docs.allDocs().filter((x) => x.text === 'Aus der Sicherung')).toHaveLength(1);
    expect(B.m.docs.getDoc(d.id)).toMatchObject({ dirty: false, ownerId: UID });
    const after = (await pool.query('select count(*)::int n from public.documents where not purged')).rows[0].n;
    expect(after).toBe(before);
  });

  it('synchronisiert eigene Handschriften', async () => {
    await A.act(({ fonts }) =>
      fonts.saveHandwriting({ id: 'hand:test-1', name: 'Meine Schrift', glyphs: [{ ch: 'a', strokes: [{ pts: [0, 0, 0.5, 10, 10, 0.5] }] }] as never, thickness: 60, source: 'drawn', createdAt: Date.now(), updatedAt: Date.now() }),
    );
    await A.sync();
    await B.sync();
    const hands = await B.act(({ fonts }) => fonts.allHandwritings());
    expect(hands.find((h) => h.id === 'hand:test-1')).toMatchObject({ name: 'Meine Schrift', dirty: false, ownerId: UID });
  });

  it('zeigt Daten eines anderen Kontos nicht an', async () => {
    const C = await device(pool, OTHER);
    await C.sync();
    expect(C.m.docs.allDocs()).toEqual([]);
    expect(C.m.prefs.getPrefs().favoriteFonts).toEqual([]);
  });
});
