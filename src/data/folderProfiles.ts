// Fachordner (§14A): optionales Standard-Schreibprofil je Ordner.
//
// Ein neues Blatt in einem Ordner übernimmt dessen Vorgaben. Bestehende Dokumente bleiben
// unverändert – das Profil wirkt nur beim Anlegen.
//
// Priorität beim Anlegen:
//   1. bewusste Auswahl (Vorlage, Schrift-Chip, eigenes Profil → `init.settings`)
//   2. Fachprofil des Ordners (sonst des nächsten übergeordneten Ordners mit Profil)
//   3. persönlicher Standard (zuletzt verwendete Schrift bzw. Darstellung des zuletzt bearbeiteten Blatts)
//   4. Werkseinstellung
//
// Speicherort: in den persönlichen Einstellungen (`prefs.folderProfiles`). Die werden mit Konto
// bereits über `user_settings` synchronisiert – es ist keine neue Servermigration nötig.
//
// Fallback: Ein Profil speichert beim Zuweisen eine Kopie der Werte. Wird das zugrunde liegende
// eigene Schreibprofil später gelöscht, gelten diese zuletzt gespeicherten Werte weiter.
// Unbekannte oder ausgeblendete mitgelieferte Schriften werden verworfen (→ persönlicher Standard).

import { PAPER_PRESETS, PRESET_KEYS, PAPER_KEYS, STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';
import type { HandPreset, Prefs } from './prefs';

export type FolderProfileSource = 'subject' | 'preset';

export interface FolderProfile {
  /** 'subject' = Fachvorlage von Scriptavelle, 'preset' = eigenes Schreibprofil */
  source: FolderProfileSource;
  /** Kennung der Fachvorlage bzw. des eigenen Schreibprofils */
  refId: string;
  /** Anzeigename zum Zeitpunkt der Zuweisung */
  label: string;
  /** Kopie der Werte zum Zeitpunkt der Zuweisung (Fallback) */
  values: Partial<Settings>;
  updatedAt: number;
  /** Bevorzugtes Exportformat für Blätter dieses Fachs (2.3): radierbar (.goodnotes) oder PDF */
  exportFormat?: FolderExportFormat;
}

export type FolderExportFormat = 'native' | 'doc';

/**
 * Kennung für „Darstellung eines Blatts als Fachvorgabe übernommen“ (2.3). Bewusst als Quelle
 * 'subject' gespeichert: ältere Versionen kennen die Kennung nicht und verwenden dann die
 * gespeicherten Werte – nichts geht beim Synchronisieren verloren.
 */
export const SHEET_REF = 'sheet';
export const isSheetProfile = (p: FolderProfile | null | undefined) => !!p && p.source === 'subject' && p.refId === SHEET_REF;

const paper = (id: string): Partial<Settings> => ({ ...PAPER_PRESETS.find((p) => p.id === id)?.values, paperPreset: id });
const style = (id: string): Partial<Settings> => ({ ...STYLE_PRESETS.find((p) => p.id === id)?.values, stylePreset: id, handPreset: 'eigen' });

/** Fachvorlagen. Nur Darstellung – keine Inhalte. */
export const SUBJECT_PROFILES: { id: string; label: string; hint: string; values: Partial<Settings> }[] = [
  { id: 'mathe', label: 'Mathematik', hint: 'Kariert · schwarzer Stift · Mathematical Notes', values: { ...paper('kariert5'), ...style('math'), inkColor: '#16161c' } },
  { id: 'nawi', label: 'Naturwissenschaften', hint: 'Kariert · Fineliner · Clean Notes', values: { ...paper('kariert5'), ...style('clean') } },
  { id: 'sprachen', label: 'Sprachen', hint: 'Liniert · blau · Everyday Writing', values: { ...paper('liniert8'), ...style('everyday') } },
  { id: 'geschichte', label: 'Geschichte', hint: 'Liniert · blau · Everyday Writing', values: { ...paper('liniert8'), ...style('everyday') } },
  { id: 'kunst', label: 'Kunst & Musik', hint: 'Blanko · Füller · Fountain Pen', values: { ...paper('blanko'), ...style('fountain') } },
].map((s) => ({ ...s, values: Object.fromEntries(Object.entries(s.values).filter(([, v]) => v !== undefined)) as Partial<Settings> }));

const PROFILE_KEYS = new Set<string>([...PRESET_KEYS, ...PAPER_KEYS, 'paperPreset', 'stylePreset', 'handPreset', 'mathAuto', 'resultDoubleUnderline']);

/** Nur Darstellungs-Schlüssel übernehmen (kein Seed, keine Inhalte). */
export function profileValues(v: Partial<Settings>): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v ?? {})) if (PROFILE_KEYS.has(k) && val !== undefined) out[k] = val;
  return out as Partial<Settings>;
}

export function subjectProfile(id: string, now = Date.now()): FolderProfile | null {
  const s = SUBJECT_PROFILES.find((x) => x.id === id);
  return s ? { source: 'subject', refId: s.id, label: s.label, values: profileValues(s.values), updatedAt: now } : null;
}

/** Vollständige Darstellung eines Blatts (Schrift, Papier, Größe, Tinte, Zeilenabstand, Stil, Ränder) als Fachvorgabe. */
export function sheetProfile(label: string, settings: Partial<Settings>, exportFormat?: FolderExportFormat, now = Date.now()): FolderProfile {
  return { source: 'subject', refId: SHEET_REF, label: label.slice(0, 80), values: profileValues(settings), updatedAt: now, ...(exportFormat ? { exportFormat } : {}) };
}

export function presetProfile(p: HandPreset, now = Date.now()): FolderProfile {
  return { source: 'preset', refId: p.id, label: p.name.slice(0, 80), values: profileValues(p.values), updatedAt: now };
}

export type ProfileState = { profile: FolderProfile; values: Partial<Settings>; missing: boolean };

/** Aktuelle Werte eines Profils: bei eigenen Profilen die heutigen Werte, nach dem Löschen die Kopie. */
export function profileState(profile: FolderProfile, presets: readonly HandPreset[]): ProfileState {
  if (profile.source === 'preset') {
    const p = presets.find((x) => x.id === profile.refId);
    if (p) return { profile, values: { ...profileValues(profile.values), ...profileValues(p.values) }, missing: false };
    return { profile, values: profileValues(profile.values), missing: true };
  }
  const s = SUBJECT_PROFILES.find((x) => x.id === profile.refId);
  return { profile, values: s ? profileValues(s.values) : profileValues(profile.values), missing: false };
}

/** Profil des Ordners oder des nächsten übergeordneten Ordners mit Profil. */
export function effectiveProfile(
  folderId: string | null | undefined,
  prefs: Pick<Prefs, 'folderProfiles' | 'handPresets'>,
  parentOf: (id: string) => string | null | undefined,
): (ProfileState & { folderId: string; inherited: boolean }) | null {
  let id = folderId ?? null;
  for (let depth = 0; id && depth < 20; depth++) {
    const p = prefs.folderProfiles[id];
    if (p) return { ...profileState(p, prefs.handPresets), folderId: id, inherited: id !== folderId };
    id = parentOf(id) ?? null;
  }
  return null;
}

export function sanitizeFolderProfiles(v: unknown): Record<string, FolderProfile> {
  const out: Record<string, FolderProfile> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, p] of Object.entries(v as Record<string, unknown>).slice(0, 300)) {
    if (k.length > 80 || !p || typeof p !== 'object') continue;
    const o = p as Partial<FolderProfile>;
    if ((o.source !== 'subject' && o.source !== 'preset') || typeof o.refId !== 'string' || typeof o.label !== 'string') continue;
    out[k] = {
      source: o.source,
      refId: o.refId.slice(0, 80),
      label: o.label.slice(0, 80),
      values: profileValues((o.values && typeof o.values === 'object' ? o.values : {}) as Partial<Settings>),
      updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : 0,
      ...(o.exportFormat === 'native' || o.exportFormat === 'doc' ? { exportFormat: o.exportFormat } : {}),
    };
  }
  return out;
}
