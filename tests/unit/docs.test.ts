// @vitest-environment jsdom
// Lokale Bibliothek (ohne IndexedDB → Arbeitsspeicher): Autosave-Felder, Papierkorb,
// Besitzer-Trennung auf geteilten Geräten, Gast-Übernahme und Lösch-Merkliste.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Docs = typeof import('../../src/data/docs');
let D: Docs;

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  D = await import('../../src/data/docs');
  await D.initDocs();
});

describe('Dokumente', () => {
  it('legt an, ändert, dupliziert und markiert als ungesichert (dirty)', async () => {
    const d = await D.createDoc({ text: '# Bio\nZelle' });
    expect(D.getDoc(d.id)?.title).toBe('Bio');
    expect(d.dirty).toBe(true);
    await D.updateDoc(d.id, { text: 'Neu', favorite: true });
    expect(D.getDoc(d.id)).toMatchObject({ text: 'Neu', favorite: true });
    const copy = await D.duplicateDoc(d.id);
    expect(copy && copy.id).not.toBe(d.id);
    expect(D.allDocs().length).toBe(2);
  });

  it('Papierkorb: löschen, wiederherstellen, leeren', async () => {
    const d = await D.createDoc({ text: 'x' });
    await D.trashDoc(d.id);
    expect(D.getDoc(d.id)?.deletedAt).toBeTypeOf('number');
    await D.restoreDoc(d.id);
    expect(D.getDoc(d.id)?.deletedAt).toBeNull();
    await D.trashDoc(d.id);
    await D.emptyTrash();
    expect(D.getDoc(d.id)).toBeUndefined();
  });

  it('trennt Konten auf einem geteilten Gerät', async () => {
    D.setActiveUser('anna');
    const a = await D.createDoc({ text: 'Annas Notiz' });
    D.setActiveUser('ben');
    expect(D.getDoc(a.id)).toBeUndefined();
    expect(D.allDocs().map((d) => d.id)).not.toContain(a.id);
    D.setActiveUser(null);
    expect(D.getDoc(a.id)).toBeUndefined();
  });

  it('übernimmt Gast-Dokumente erst nach Zustimmung (ohne Beispiele)', async () => {
    await D.createDoc({ text: 'Gast 1' });
    await D.createDoc({ text: 'Beispiel', sample: true });
    expect(D.guestDocCount()).toBe(1);
    const n = await D.claimGuestData('anna');
    expect(n).toBe(1);
    expect(D.guestDocCount()).toBe(0);
    expect(D.ownedDocs('anna').length).toBe(1);
  });

  it('merkt sich hochgeladene, gelöschte Dokumente für den Server', async () => {
    D.setActiveUser('anna');
    const d = await D.createDoc({ text: 'hochgeladen' });
    await D.putRemoteDoc({ ...D.peekDoc(d.id)!, remoteVersion: 3, dirty: false });
    await D.purgeDoc(d.id);
    expect([...D.pendingDeletes]).toContain(`doc:anna:${d.id}`);
  });

  it('entfernt beim Abmelden die lokalen Kopien eines Kontos', async () => {
    D.setActiveUser('anna');
    await D.createDoc({ text: 'a' });
    await D.createFolder('Mathe');
    D.setActiveUser(null);
    await D.removeOwnerData('anna');
    expect(D.ownedDocs('anna')).toEqual([]);
    expect(D.ownedFolders('anna')).toEqual([]);
  });

  it('sanitizeDoc repariert kaputte Datensätze', () => {
    const d = D.sanitizeDoc({ id: 'x', text: 5 as unknown as string, deletedAt: 'gestern' as unknown as number });
    expect(d.text).toBe('');
    expect(d.deletedAt).toBeNull();
  });
});

describe('Dokumentnamen 2.3 (§13)', () => {
  it('neues Dokument im Fachordner: „Fach – Thema“, folgt dem Text', async () => {
    const f = await D.createFolder('Biologie');
    const d = await D.createDoc({ text: 'Natürlich, hier ist deine Antwort:\n\n# Zellatmung', folderId: f.id });
    expect(d.title).toBe('Biologie – Zellatmung');
    await D.updateDoc(d.id, { text: '# Fotosynthese' });
    expect(D.getDoc(d.id)?.title).toBe('Biologie – Fotosynthese');
  });
  it('leeres neues Dokument: neutrale Bezeichnung mit Datum, danach Thema', async () => {
    const d = await D.createDoc({});
    expect(d.title).toMatch(/^Notiz vom \d\d\.\d\d\.\d{4}$/);
    await D.updateDoc(d.id, { text: '## Logarithmen' });
    expect(D.getDoc(d.id)?.title).toBe('Logarithmen');
  });
  it('alte Dokumente behalten die bisherige Regel (keine rückwirkende Änderung)', async () => {
    const f = await D.createFolder('Geschichte');
    // so hat 2.2 benannt: erste Zeile, ohne Fach
    const d = await D.createDoc({ text: '**Aufgabe 2:** Mauerbau', title: 'Aufgabe 2: Mauerbau', folderId: f.id });
    await D.updateDoc(d.id, { text: '**Aufgabe 3:** Mauerfall' });
    expect(D.getDoc(d.id)?.title).toBe('Aufgabe 3: Mauerfall');
  });
  it('manuelle Titel bleiben – auch nach erneutem Einfügen und Synchronisieren', async () => {
    const d = await D.createDoc({ text: '# A', title: 'Mein Titel', titleLocked: true });
    await D.updateDoc(d.id, { text: '# B' });
    expect(D.getDoc(d.id)?.title).toBe('Mein Titel');
    const e = await D.createDoc({ text: '# A' });
    await D.updateDoc(e.id, { text: '# B', title: 'Titel vom iPad', dirty: false }, { fromSync: true });
    expect(D.getDoc(e.id)?.title).toBe('Titel vom iPad');
  });
});
