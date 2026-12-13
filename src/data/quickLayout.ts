// Layout außerhalb des Editors (Schnellstart in der Bibliothek, §12).
//
// Rechnet genau wie der Editor: gewählte Schrift mit Strichstärke, Ersatzschrift, Schriftprofil
// samt persönlicher Feinabstimmung. Dadurch sind Vorschau, Goodnotes-Datei und PDF aus dem
// Schnellstart identisch mit dem, was der Editor für dasselbe Dokument zeigt.

import { layoutDocument } from '../engine/layout';
import { PAPER_PRESETS } from '../engine/settings';
import type { DocumentLayout, Settings } from '../engine/types';
import { builtinEntries, listCustomFonts, loadFont, type FontEntry } from '../fonts/manager';
import { DEFAULT_FONT_ID, FALLBACK_FONT_ID } from '../fonts/registry';
import { getPrefs } from './prefs';

export async function fontEntries(): Promise<FontEntry[]> {
  return [...builtinEntries(), ...(await listCustomFonts().catch(() => []))];
}

export async function quickLayout(text: string, settings: Settings): Promise<DocumentLayout> {
  let s = settings;
  const [main, fallback, entries] = await Promise.all([
    loadFont(s.fontId, s.strokeWeight).catch(() => {
      // Schrift nicht verfügbar (z. B. gelöscht): wie im Editor auf die Standardschrift zurückfallen
      s = { ...s, fontId: DEFAULT_FONT_ID };
      return loadFont(DEFAULT_FONT_ID, s.strokeWeight);
    }),
    loadFont(FALLBACK_FONT_ID),
    fontEntries(),
  ]);
  const base = entries.find((e) => e.id === s.fontId)?.profile ?? entries[0].profile;
  const tweak = getPrefs().fontTweaks[s.fontId];
  const profile = tweak ? { ...base, sizeAdjust: (base.sizeAdjust * tweak.size) / 100, wordSpacing: (base.wordSpacing * tweak.wordSpacing) / 100 } : base;
  return layoutDocument(text, s, { main, profile, fallback });
}

const PATTERN_LABEL: Record<string, string> = { lined: 'Liniert', grid: 'Kariert', dots: 'Punktraster', blank: 'Blanko', mm: 'Millimeterpapier', cornell: 'Cornell' };

/** Kurze Papierbezeichnung für die Vorschau, z. B. „Kariert 5 mm“. */
export function paperLabel(s: Settings): string {
  // Vorlagenname nur, wenn das Blatt noch zur Vorlage passt (Muster und Abstände)
  const p = PAPER_PRESETS.find((x) => x.id === s.paperPreset);
  const v = p?.values as Partial<Settings> | undefined;
  if (p && v && (v.pattern === undefined || v.pattern === s.pattern) && (s.pattern !== 'lined' || v.lineSpacing === undefined || v.lineSpacing === s.lineSpacing) && (s.pattern === 'lined' || s.pattern === 'blank' || v.gridSize === undefined || v.gridSize === s.gridSize)) return p.label;
  const base = PATTERN_LABEL[s.pattern] ?? 'Eigenes Papier';
  if (s.pattern === 'lined') return `${base} ${fmtMm(s.lineSpacing)} mm`;
  if (s.pattern === 'grid' || s.pattern === 'dots') return `${base} ${fmtMm(s.gridSize)} mm`;
  return base;
}

const fmtMm = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
