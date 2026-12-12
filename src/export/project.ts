// Bearbeitbares Scriptavelle-Projekt (.scriptavelle): Text, Einstellungen und – falls
// verwendet – eigene Schriften und selbst geschriebene Handschriften in einer JSON-Datei.
// Die Datei lässt sich auf jedem Gerät über „Importieren“ wieder öffnen und weiterbearbeiten.
//
// Import ist streng: Größen- und Mengenbegrenzungen, alle Werte werden geprüft und
// bereinigt (Einstellungen über migrateSettings), IDs werden neu vergeben.

import { migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import type { DrawnGlyph, HandwritingSet } from '../fonts/drawn';

export const PROJECT_FORMAT = 'scriptavelle-project';
export const PROJECT_VERSION = 1;
export const PROJECT_EXT = 'scriptavelle';
export const PROJECT_MIME = 'application/json';

/** Obergrenzen für den Import */
export const LIMITS = {
  fileBytes: 40 * 1024 * 1024,
  documents: 500,
  textChars: 2_000_000,
  titleChars: 200,
  fonts: 20,
  fontBytes: 30 * 1024 * 1024,
  hands: 20,
  glyphs: 3000,
  strokesPerGlyph: 80,
  pointsPerStroke: 30_000,
};

export interface ProjectDoc {
  title: string;
  titleLocked: boolean;
  text: string;
  settings: Settings;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectFont {
  id: string;
  name: string;
  fileName: string;
  /** Schriftdatei (TTF/OTF) */
  data: ArrayBuffer;
}

export type ProjectHand = Pick<HandwritingSet, 'id' | 'name' | 'glyphs' | 'thickness' | 'source' | 'createdAt' | 'updatedAt'>;

export interface Project {
  app: string;
  exportedAt: string;
  documents: ProjectDoc[];
  fonts: ProjectFont[];
  hands: ProjectHand[];
}

export class ProjectError extends Error {}

// ---------------------------------------------------------------------------
// Base64 ohne Stapelüberlauf bei großen Dateien

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

// ---------------------------------------------------------------------------
// Schreiben

export function serializeProject(p: Project): string {
  return JSON.stringify({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    app: p.app,
    exportedAt: p.exportedAt,
    documents: p.documents,
    fonts: p.fonts.map((f) => ({ id: f.id, name: f.name, fileName: f.fileName, data: toBase64(f.data) })),
    hands: p.hands,
  });
}

// ---------------------------------------------------------------------------
// Lesen und prüfen

const str = (v: unknown, max: number, d = ''): string => (typeof v === 'string' ? v.slice(0, max) : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown): boolean => v === true;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function cleanGlyphs(raw: unknown): DrawnGlyph[] {
  if (!Array.isArray(raw)) return [];
  const out: DrawnGlyph[] = [];
  for (const g of raw.slice(0, LIMITS.glyphs)) {
    if (!isObj(g) || typeof g.ch !== 'string' || !g.ch || Array.from(g.ch).length > 2) continue;
    const strokes = Array.isArray(g.strokes)
      ? g.strokes
          .slice(0, LIMITS.strokesPerGlyph)
          .filter(isObj)
          .map((s) => ({ pts: Array.isArray(s.pts) ? (s.pts as unknown[]).slice(0, LIMITS.pointsPerStroke).filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : [] }))
          .filter((s) => s.pts.length >= 3)
      : [];
    const contours = Array.isArray(g.contours)
      ? (g.contours as unknown[])
          .slice(0, LIMITS.strokesPerGlyph)
          .filter(Array.isArray)
          .map((c) => (c as unknown[]).slice(0, LIMITS.pointsPerStroke).filter((n): n is number => typeof n === 'number' && Number.isFinite(n)))
          .filter((c) => c.length >= 6)
      : undefined;
    if (!strokes.length && !contours?.length) continue;
    out.push({ ch: g.ch, variant: Math.max(0, Math.min(9, Math.round(num(g.variant, 0)))), strokes, ...(contours?.length ? { contours } : {}) });
  }
  return out;
}

/** Liest und prüft den Inhalt einer Projektdatei. Wirft verständliche Fehler. */
export function parseProject(json: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new ProjectError('Die Datei ist kein gültiges Scriptavelle-Projekt (kein lesbares JSON).');
  }
  if (!isObj(raw) || raw.format !== PROJECT_FORMAT) throw new ProjectError('Die Datei ist kein Scriptavelle-Projekt.');
  const version = num(raw.version, 0);
  if (version < 1) throw new ProjectError('Die Projektdatei ist beschädigt (Version fehlt).');
  if (version > PROJECT_VERSION) throw new ProjectError('Die Projektdatei stammt aus einer neueren Scriptavelle-Version. Bitte die App aktualisieren.');
  const docsRaw = Array.isArray(raw.documents) ? raw.documents : [];
  if (!docsRaw.length) throw new ProjectError('Die Projektdatei enthält keine Dokumente.');
  if (docsRaw.length > LIMITS.documents) throw new ProjectError(`Die Projektdatei enthält mehr als ${LIMITS.documents} Dokumente.`);
  const now = Date.now();
  const documents: ProjectDoc[] = docsRaw.filter(isObj).map((d) => ({
    title: str(d.title, LIMITS.titleChars, 'Importiertes Dokument').trim() || 'Importiertes Dokument',
    titleLocked: bool(d.titleLocked),
    text: str(d.text, LIMITS.textChars),
    settings: migrateSettings(isObj(d.settings) ? d.settings : null),
    favorite: bool(d.favorite),
    createdAt: Math.min(now, num(d.createdAt, now)),
    updatedAt: Math.min(now, num(d.updatedAt, now)),
  }));
  if (!documents.length) throw new ProjectError('Die Projektdatei enthält keine lesbaren Dokumente.');

  const fonts: ProjectFont[] = [];
  for (const f of (Array.isArray(raw.fonts) ? raw.fonts : []).slice(0, LIMITS.fonts)) {
    if (!isObj(f) || typeof f.id !== 'string' || typeof f.data !== 'string') continue;
    if (f.data.length > (LIMITS.fontBytes * 4) / 3 + 8) throw new ProjectError('Eine eingebettete Schrift ist größer als 30 MB.');
    let data: ArrayBuffer;
    try {
      data = fromBase64(f.data);
    } catch {
      throw new ProjectError('Eine eingebettete Schrift ist beschädigt.');
    }
    fonts.push({ id: f.id.slice(0, 80), name: str(f.name, 80, 'Eigene Schrift'), fileName: str(f.fileName, 120, 'schrift.ttf'), data });
  }

  const hands: ProjectHand[] = [];
  for (const h of (Array.isArray(raw.hands) ? raw.hands : []).slice(0, LIMITS.hands)) {
    if (!isObj(h) || typeof h.id !== 'string') continue;
    const glyphs = cleanGlyphs(h.glyphs);
    if (!glyphs.length) continue;
    hands.push({
      id: h.id.slice(0, 80),
      name: str(h.name, 80, 'Eigene Handschrift'),
      glyphs,
      thickness: Math.max(10, Math.min(200, num(h.thickness, 60))),
      source: h.source === 'scan' ? 'scan' : 'drawn',
      createdAt: Math.min(now, num(h.createdAt, now)),
      updatedAt: Math.min(now, num(h.updatedAt, now)),
    });
  }
  return { app: str(raw.app, 20), exportedAt: str(raw.exportedAt, 40), documents, fonts, hands };
}

/** Schriften, die die Dokumente des Projekts verwenden (nur eigene; mitgelieferte sind überall vorhanden). */
export function referencedFontIds(docs: { settings: Settings }[]): string[] {
  return [...new Set(docs.map((d) => d.settings.fontId).filter((id) => id.startsWith('eigene:') || id.startsWith('hand:')))];
}

/** Kurzbeschreibung für die Importbestätigung. */
export function describeProject(p: Project): string {
  const parts = [p.documents.length === 1 ? `„${p.documents[0].title}“` : `${p.documents.length} Dokumente`];
  if (p.fonts.length) parts.push(p.fonts.length === 1 ? '1 eigene Schrift' : `${p.fonts.length} eigene Schriften`);
  if (p.hands.length) parts.push(p.hands.length === 1 ? '1 eigene Handschrift' : `${p.hands.length} eigene Handschriften`);
  return parts.join(', ');
}

export function projectFileName(base: string, safe: (b: string, ext: string) => string): string {
  return safe(base, PROJECT_EXT);
}
