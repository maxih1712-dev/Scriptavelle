import { describe, expect, it } from 'vitest';
import { migrateSettings } from '../../src/engine/settings';
import { BACKUP_FORMAT, BackupError, describeImport, parseBackup, planImport, type LocalState } from '../../src/data/backupFormat';

const settings = migrateSettings({ fontId: 'mynerve', seed: 42, paperPreset: 'kariert' });
const doc = (id: string, title: string, text: string, extra: Record<string, unknown> = {}) => ({ id, title, text, settings, ...extra });
const backup = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: BACKUP_FORMAT,
    version: 2,
    appVersion: '2.1.0',
    exportedAt: '2026-12-12T10:00:00Z',
    docs: [doc('d1', 'Chemie', 'Salz und Wasser'), doc('d2', 'Mathe', 'x^2', { folderId: 'f2' })],
    folders: [
      { id: 'f2', name: 'Algebra', parentId: 'f1', color: 'sky', icon: 'math' },
      { id: 'f1', name: 'Mathematik', parentId: null, color: 'ink', icon: 'math' },
    ],
    hands: [{ id: 'hand:abc', name: 'Meine Schrift', thickness: 60, glyphs: [{ ch: 'a', variant: 0, strokes: [{ pts: [1, 2, 0.5, 3, 4, 0.5] }] }], createdAt: 1, updatedAt: 5 }],
    prefs: { handPresets: [{ id: 'p1', name: 'Mitschrift', values: { fontId: 'hand:abc' }, createdAt: 1 }], paperTemplates: [{ id: 't1', name: 'Kariert eng', values: {}, createdAt: 1 }] },
    ...extra,
  });
const empty: LocalState = { docs: [], folders: [], hands: [] };

describe('Sicherung: Lesen und Prüfen', () => {
  it('liest eine vollständige Sicherung', () => {
    const b = parseBackup(backup());
    expect(b.version).toBe(2);
    expect(b.docs.map((d) => d.title)).toEqual(['Chemie', 'Mathe']);
    expect(b.docs[0].settings.paperPreset).toBe('kariert');
    expect(b.docs[0].settings.seed).toBe(42);
    expect(b.hands).toHaveLength(1);
    expect(b.prefs.handPresets).toHaveLength(1);
    expect(b.prefs.paperTemplates).toHaveLength(1);
  });

  it('liest den Datenexport aus 2.0', () => {
    const b = parseBackup(JSON.stringify({ app: 'Scriptavelle', exportedAt: 'x', docs: [doc('a', 'Alt', 'Text')], folders: [], prefs: {} }));
    expect(b.version).toBe(1);
    expect(b.docs).toHaveLength(1);
  });

  it('lehnt beschädigte und fremde Dateien verständlich ab', () => {
    expect(() => parseBackup('{"format":"scriptavelle-backup","vers')).toThrow(BackupError);
    expect(() => parseBackup('{"hello":1}')).toThrow('keine Scriptavelle-Sicherung');
    expect(() => parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99, docs: [] }))).toThrow('neueren');
    expect(() => parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, docs: [] }))).toThrow('keine Daten');
  });

  it('übernimmt keine Konto- oder Sync-Angaben und keinen Papierkorb', () => {
    const b = parseBackup(backup({ docs: [doc('d1', 'A', 'a', { ownerId: 'u1', remoteVersion: 3, dirty: false, token: 'geheim' }), doc('d9', 'Weg', 'x', { deletedAt: 5 })] }));
    expect(b.docs).toHaveLength(1);
    expect(Object.keys(b.docs[0])).not.toContain('ownerId');
    expect(Object.keys(b.docs[0])).not.toContain('remoteVersion');
    expect(JSON.stringify(b)).not.toContain('geheim');
  });
});

describe('Sicherung: Importplan', () => {
  it('legt in leerer Bibliothek alles neu an, Eltern vor Kindern', () => {
    const p = planImport(parseBackup(backup()), empty);
    expect(p.docs.map((a) => a.kind)).toEqual(['new', 'new']);
    expect(p.folders.map((a) => a.folder.id)).toEqual(['f1', 'f2']);
    expect(p.hands[0].kind).toBe('new');
  });

  it('erneuter Import derselben Datei erzeugt keine Duplikate', () => {
    const b = parseBackup(backup());
    // nach dem ersten Import haben die Dokumente neue IDs, aber gleichen Titel und Text
    const local: LocalState = {
      docs: b.docs.map((d, i) => ({ id: `neu${i}`, title: d.title, text: d.text, settings: d.settings })),
      folders: [
        { id: 'x1', name: 'Mathematik', parentId: null },
        { id: 'x2', name: 'Algebra', parentId: 'x1' },
      ],
      hands: [{ id: 'hand:abc', updatedAt: 5, glyphCount: 1 }],
    };
    const p = planImport(b, local);
    expect(p.docs.every((a) => a.kind === 'duplicate')).toBe(true);
    expect(p.folders.map((a) => (a.kind === 'existing' ? a.localId : 'neu'))).toEqual(['x1', 'x2']);
    expect(p.hands[0].kind).toBe('existing');
  });

  it('überschreibt nie: hier geänderte Einträge werden als Kopie angelegt', () => {
    const b = parseBackup(backup());
    const local: LocalState = {
      docs: [{ id: 'd1', title: 'Chemie', text: 'Salz und Wasser – hier weitergeschrieben', settings }],
      folders: [],
      hands: [{ id: 'hand:abc', updatedAt: 99, glyphCount: 30 }],
    };
    const p = planImport(b, local);
    expect(p.docs[0].kind).toBe('copy');
    expect(p.hands[0].kind).toBe('copy');
  });

  it('Duplikate innerhalb derselben Sicherung werden nur einmal angelegt', () => {
    const b = parseBackup(backup({ docs: [doc('a', 'Gleich', 'x'), doc('b', 'Gleich', 'x')] }));
    expect(planImport(b, empty).docs.map((a) => a.kind)).toEqual(['new', 'duplicate']);
  });

  it('beschreibt das Ergebnis ehrlich', () => {
    expect(describeImport({ docsAdded: 0, docsCopied: 0, docsSkipped: 2, folders: 0, hands: 0, fonts: 0, presets: 0, templates: 0, warnings: [] })).toContain('2 waren schon vorhanden');
    expect(describeImport({ docsAdded: 0, docsCopied: 0, docsSkipped: 0, folders: 0, hands: 0, fonts: 0, presets: 0, templates: 0, warnings: [] })).toBe('Alles aus dieser Sicherung ist schon auf diesem Gerät.');
  });
});
