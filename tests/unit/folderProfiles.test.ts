// @vitest-environment jsdom
// Fachordner (§14A): Priorität, Vererbung, Fallback nach gelöschtem Profil, Synchronisierung.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Docs = typeof import('../../src/data/docs');
type Prefs = typeof import('../../src/data/prefs');
type FP = typeof import('../../src/data/folderProfiles');
let D: Docs;
let P: Prefs;
let F: FP;

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  D = await import('../../src/data/docs');
  P = await import('../../src/data/prefs');
  F = await import('../../src/data/folderProfiles');
  await D.initDocs();
});

const setProfile = (folderId: string, p: import('../../src/data/folderProfiles').FolderProfile | null) =>
  P.setPrefs((cur) => {
    const fp = { ...cur.folderProfiles };
    if (p) fp[folderId] = p;
    else delete fp[folderId];
    return { folderProfiles: fp };
  });

describe('Fachordner-Profile', () => {
  it('neues Blatt im Ordner „Mathematik“ übernimmt kariert, schwarz, Mathematical Notes', async () => {
    const f = await D.createFolder('Mathematik');
    setProfile(f.id, F.subjectProfile('mathe'));
    const d = await D.createDoc({ folderId: f.id });
    expect(d.settings).toMatchObject({ paperPreset: 'kariert5', pattern: 'grid', stylePreset: 'math', inkColor: '#16161c', pen: 'fineliner' });
  });

  it('„Geschichte“: liniert, blau, Everyday Writing', async () => {
    const f = await D.createFolder('Geschichte');
    setProfile(f.id, F.subjectProfile('geschichte'));
    const d = await D.createDoc({ folderId: f.id });
    expect(d.settings).toMatchObject({ paperPreset: 'liniert8', pattern: 'lined', stylePreset: 'everyday', inkColor: '#1f3896' });
  });

  it('bewusste Auswahl geht vor dem Fachprofil', async () => {
    const f = await D.createFolder('Mathematik');
    setProfile(f.id, F.subjectProfile('mathe'));
    const d = await D.createDoc({ folderId: f.id, settings: { paperPreset: 'blanko', pattern: 'blank' } as never });
    expect(d.settings.paperPreset).toBe('blanko');
    expect(d.settings.stylePreset).not.toBe('math');
  });

  it('ohne Profil: persönlicher Standard (zuletzt verwendete Schrift), sonst Werkseinstellung', async () => {
    const f = await D.createFolder('Bio');
    const plain = await D.createDoc({ folderId: f.id });
    expect(plain.settings.paperPreset).toBe('liniert8');
    P.setPrefs({ recentFonts: ['schulschrift'] });
    const d = await D.createDoc({ folderId: f.id });
    expect(d.settings.fontId).toBe('schulschrift');
  });

  it('Unterordner erben das Profil des nächsten Elternordners; eigenes Profil gewinnt', async () => {
    const parent = await D.createFolder('Mathematik');
    const child = await D.createFolder('Analysis', { parentId: parent.id });
    setProfile(parent.id, F.subjectProfile('mathe'));
    expect((await D.createDoc({ folderId: child.id })).settings.paperPreset).toBe('kariert5');
    setProfile(child.id, F.subjectProfile('sprachen'));
    expect((await D.createDoc({ folderId: child.id })).settings.paperPreset).toBe('liniert8');
  });

  it('bestehende Dokumente bleiben beim Zuweisen unverändert', async () => {
    const f = await D.createFolder('Mathematik');
    const before = await D.createDoc({ folderId: f.id });
    const snapshot = JSON.stringify(D.getDoc(before.id)?.settings);
    setProfile(f.id, F.subjectProfile('mathe'));
    expect(JSON.stringify(D.getDoc(before.id)?.settings)).toBe(snapshot);
  });

  it('eigenes Schreibprofil folgt Änderungen; nach dem Löschen gelten die gespeicherten Werte', async () => {
    const f = await D.createFolder('Deutsch');
    const preset = { id: 'p1', name: 'Meine Schrift', values: { inkColor: '#aa0000', pen: 'fueller' as const }, createdAt: 1 };
    P.setPrefs({ handPresets: [preset] });
    setProfile(f.id, F.presetProfile(preset));
    P.setPrefs({ handPresets: [{ ...preset, values: { ...preset.values, inkColor: '#00aa00' } }] });
    expect((await D.createDoc({ folderId: f.id })).settings.inkColor).toBe('#00aa00');
    P.setPrefs({ handPresets: [] });
    const st = F.effectiveProfile(f.id, P.getPrefs(), () => null);
    expect(st?.missing).toBe(true);
    const d = await D.createDoc({ folderId: f.id });
    expect(d.settings).toMatchObject({ inkColor: '#aa0000', pen: 'fueller' });
  });

  it('Profilwerte enthalten keinen Seed und keine Inhalte; unsaubere Daten werden verworfen', () => {
    const v = F.profileValues({ seed: 5, inkColor: '#111111', text: 'x' } as never);
    expect(v).toEqual({ inkColor: '#111111' });
    const clean = F.sanitizeFolderProfiles({ a: { source: 'subject', refId: 'mathe', label: 'Mathe', values: { seed: 3 } }, b: { source: 'evil' }, c: 7 });
    expect(Object.keys(clean)).toEqual(['a']);
    expect(clean.a.values).toEqual({});
  });
});

describe('Synchronisierung der Fachprofile', () => {
  it('neuere Zuweisung gewinnt, Löschung seit dem Ausgangsstand wird übernommen', async () => {
    const { mergePrefs } = await import('../../src/backend/sync');
    const base = P.sanitizePrefs({ folderProfiles: { x: { source: 'subject', refId: 'mathe', label: 'Mathematik', values: {}, updatedAt: 1 } } });
    const local = P.sanitizePrefs({ folderProfiles: { y: { source: 'subject', refId: 'sprachen', label: 'Sprachen', values: {}, updatedAt: 5 } } });
    const remote = P.sanitizePrefs({
      folderProfiles: {
        x: { source: 'subject', refId: 'mathe', label: 'Mathematik', values: {}, updatedAt: 1 },
        y: { source: 'subject', refId: 'geschichte', label: 'Geschichte', values: {}, updatedAt: 3 },
      },
    });
    const m = mergePrefs(local, remote, base);
    expect(Object.keys(m.folderProfiles).sort()).toEqual(['y']);
    expect(m.folderProfiles.y.refId).toBe('sprachen');
  });
});
