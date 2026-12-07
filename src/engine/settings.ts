import type { PenKind, RGB, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  fontId: 'mynerve',
  handPreset: 'normal',
  sizePct: 100,
  naturalness: 50,
  irregularity: 40,
  slant: 0,
  sizeVariation: 40,
  letterSpacing: 0,
  wordSpacing: 100,
  baselineWobble: 40,
  inkIntensity: 92,
  strokeWeight: 0,
  speed: 50,
  pressure: 50,
  pen: 'kuli',
  inkColor: '#1f3896',
  seed: 1,
  align: 'left',
  stylePreset: '',

  paperPreset: 'liniert8',
  format: 'A4',
  orientation: 'portrait',
  pattern: 'lined',
  lineSpacing: 8,
  gridSize: 5,
  margin: 'right',
  marginWidth: 25,
  paperColor: '#ffffff',
  lineColor: '#9eadc2',
  lineWidth: 0.45,
  marginColor: '#db5454',
  pageMargins: { top: 25, bottom: 15, left: 20, right: 18 },
  holes: false,
  header: false,
  pageNumbers: 'none',

  headingUnderline: true,
  headingLarger: false,
  headingColored: false,
  headingColor: '#c0392b',
  resultDoubleUnderline: true,
  taskSpacing: true,

  mathAuto: true,
  mathIgnore: [],
};

type HandValues = Pick<
  Settings,
  'naturalness' | 'irregularity' | 'slant' | 'sizeVariation' | 'letterSpacing' | 'wordSpacing' | 'baselineWobble' | 'inkIntensity' | 'speed' | 'pressure'
> &
  Partial<Pick<Settings, 'sizePct' | 'strokeWeight'>>;

/** Benannte Voreinstellungen für „Handschrift anpassen“ (Stift und Farbe bleiben). */
export const HAND_PRESETS: { id: string; label: string; hint: string; values: HandValues }[] = [
  {
    id: 'ipad-sauber',
    label: 'Saubere iPad-Mitschrift',
    hint: 'Ruhig, gleichmäßig, gut lesbar',
    values: { naturalness: 28, irregularity: 18, slant: 0, sizeVariation: 18, letterSpacing: 0, wordSpacing: 100, baselineWobble: 18, inkIntensity: 96, speed: 38, pressure: 55, sizePct: 100, strokeWeight: 0 },
  },
  {
    id: 'normal',
    label: 'Normaler Schultag',
    hint: 'Alltägliche Handschrift',
    values: { naturalness: 50, irregularity: 40, slant: 0, sizeVariation: 40, letterSpacing: 0, wordSpacing: 100, baselineWobble: 40, inkIntensity: 92, speed: 50, pressure: 50, sizePct: 100, strokeWeight: 0 },
  },
  {
    id: 'unterricht-schnell',
    label: 'Schnelle Unterrichtsnotizen',
    hint: 'Zügig, leicht geneigt',
    values: { naturalness: 66, irregularity: 55, slant: 4, sizeVariation: 52, letterSpacing: -10, wordSpacing: 95, baselineWobble: 58, inkIntensity: 88, speed: 70, pressure: 45, sizePct: 100, strokeWeight: 0 },
  },
  {
    id: 'hektisch',
    label: 'Hektische Mitschrift',
    hint: 'Unter Zeitdruck geschrieben',
    values: { naturalness: 84, irregularity: 76, slant: 6, sizeVariation: 70, letterSpacing: -10, wordSpacing: 96, baselineWobble: 80, inkIntensity: 84, speed: 92, pressure: 38, sizePct: 100, strokeWeight: 0 },
  },
  {
    id: 'kompakt',
    label: 'Kleine kompakte Handschrift',
    hint: 'Klein, eng, viel pro Zeile',
    values: { naturalness: 40, irregularity: 30, slant: 1, sizeVariation: 25, letterSpacing: -15, wordSpacing: 86, baselineWobble: 28, inkIntensity: 94, speed: 55, pressure: 55, sizePct: 82, strokeWeight: 0 },
  },
  {
    id: 'locker',
    label: 'Lockere Schülerhandschrift',
    hint: 'Rund, entspannt, etwas größer',
    values: { naturalness: 62, irregularity: 52, slant: -2, sizeVariation: 55, letterSpacing: 10, wordSpacing: 112, baselineWobble: 55, inkIntensity: 90, speed: 50, pressure: 48, sizePct: 108, strokeWeight: 0 },
  },
  {
    id: 'mathe-ordentlich',
    label: 'Ordentliche Mathematik',
    hint: 'Klare Ziffern und Formeln',
    values: { naturalness: 26, irregularity: 18, slant: 0, sizeVariation: 15, letterSpacing: 6, wordSpacing: 106, baselineWobble: 15, inkIntensity: 96, speed: 35, pressure: 58, sizePct: 100, strokeWeight: 0 },
  },
  {
    id: 'persoenlich',
    label: 'Persönliche Notizen',
    hint: 'Natürlich mit eigenem Charakter',
    values: { naturalness: 70, irregularity: 60, slant: 3, sizeVariation: 58, letterSpacing: 0, wordSpacing: 100, baselineWobble: 60, inkIntensity: 90, speed: 60, pressure: 52, sizePct: 100, strokeWeight: 0 },
  },
];

/** Alte Kennungen der Sauberkeits-Presets (Version 1.x) → neue Voreinstellung. */
const LEGACY_HAND_PRESETS: Record<string, string> = {
  'sehr-ordentlich': 'eigen',
  ordentlich: 'eigen',
  schnell: 'eigen',
  mitschrift: 'eigen',
  unordentlich: 'eigen',
};

/** Schreibstile: Handschrift-Charakter plus passender Stift. */
export const STYLE_PRESETS: { id: string; label: string; hint: string; values: Partial<Settings> }[] = [
  { id: 'clean', label: 'Clean Notes', hint: 'Ruhig und sauber', values: { naturalness: 22, irregularity: 15, slant: 0, sizeVariation: 15, letterSpacing: 0, wordSpacing: 100, baselineWobble: 15, inkIntensity: 96, strokeWeight: 0, pen: 'fineliner', inkColor: '#16161c' } },
  { id: 'everyday', label: 'Everyday Writing', hint: 'Alltägliche Handschrift', values: { naturalness: 50, irregularity: 40, slant: 2, sizeVariation: 40, letterSpacing: 0, wordSpacing: 100, baselineWobble: 40, inkIntensity: 92, strokeWeight: 0, pen: 'kuli', inkColor: '#1f3896' } },
  { id: 'quick', label: 'Quick Notes', hint: 'Schnell mitgeschrieben', values: { naturalness: 74, irregularity: 62, slant: 6, sizeVariation: 58, letterSpacing: -15, wordSpacing: 88, baselineWobble: 64, inkIntensity: 86, strokeWeight: 0, pen: 'kuli', inkColor: '#1f3896' } },
  { id: 'ipad', label: 'Natural iPad', hint: 'Wie mit dem Apple Pencil', values: { naturalness: 55, irregularity: 42, slant: 1, sizeVariation: 38, letterSpacing: 0, wordSpacing: 100, baselineWobble: 45, inkIntensity: 98, strokeWeight: 0, pen: 'ipad', inkColor: '#1b2a6b' } },
  { id: 'math', label: 'Mathematical Notes', hint: 'Klar, für Formeln', values: { naturalness: 30, irregularity: 22, slant: 0, sizeVariation: 18, letterSpacing: 5, wordSpacing: 105, baselineWobble: 20, inkIntensity: 95, strokeWeight: 0, pen: 'fineliner', inkColor: '#1d2b5c', mathAuto: true, resultDoubleUnderline: true } },
  { id: 'fountain', label: 'Fountain Pen', hint: 'Füller mit Feder', values: { naturalness: 45, irregularity: 32, slant: 4, sizeVariation: 30, letterSpacing: 0, wordSpacing: 100, baselineWobble: 35, inkIntensity: 94, strokeWeight: 0, pen: 'fueller', inkColor: '#1c3fb8' } },
  { id: 'pencil', label: 'Pencil', hint: 'Bleistift, weich', values: { naturalness: 55, irregularity: 45, slant: 2, sizeVariation: 40, letterSpacing: 0, wordSpacing: 100, baselineWobble: 45, inkIntensity: 80, strokeWeight: 0, pen: 'bleistift', inkColor: '#4d4f55' } },
];

/** Schlüssel, die ein eigenes Handschrift-Preset speichert. */
export const PRESET_KEYS = ['fontId', 'sizePct', 'naturalness', 'irregularity', 'slant', 'sizeVariation', 'letterSpacing', 'wordSpacing', 'baselineWobble', 'inkIntensity', 'strokeWeight', 'speed', 'pressure', 'pen', 'inkColor', 'align'] as const;

/** Schlüssel, die eine eigene Papiervorlage speichert. */
export const PAPER_KEYS = ['format', 'orientation', 'pattern', 'lineSpacing', 'gridSize', 'margin', 'marginWidth', 'paperColor', 'lineColor', 'lineWidth', 'marginColor', 'pageMargins', 'holes', 'header', 'pageNumbers'] as const;

export const PENS: { id: PenKind; label: string; color: string }[] = [
  { id: 'kuli', label: 'Kugelschreiber', color: '#1f3896' },
  { id: 'ipad', label: 'Apple Pencil', color: '#1b2a6b' },
  { id: 'fueller', label: 'Füller', color: '#1c3fb8' },
  { id: 'fineliner', label: 'Fineliner', color: '#16161c' },
  { id: 'bleistift', label: 'Bleistift', color: '#4d4f55' },
];

export const INK_COLORS: { color: string; label: string }[] = [
  { color: '#1f3896', label: 'Kuli-Blau' },
  { color: '#1c3fb8', label: 'Königsblau' },
  { color: '#16161c', label: 'Schwarz' },
  { color: '#4d4f55', label: 'Graphit' },
  { color: '#b3261e', label: 'Rot' },
  { color: '#1d6b3a', label: 'Grün' },
];

type PaperValues = Partial<Settings>;

export const PAPER_PRESETS: { id: string; label: string; values: PaperValues }[] = [
  {
    id: 'kariert5',
    label: 'Kariert 5 mm',
    values: { pattern: 'grid', gridSize: 5, lineSpacing: 10, margin: 'right', marginWidth: 25, paperColor: '#ffffff', lineColor: '#a9bccf', lineWidth: 0.4, holes: false, header: false },
  },
  {
    id: 'kariert4',
    label: 'Kariert 4 mm',
    values: { pattern: 'grid', gridSize: 4, lineSpacing: 8, margin: 'right', marginWidth: 25, paperColor: '#ffffff', lineColor: '#a9bccf', lineWidth: 0.35, holes: false, header: false },
  },
  {
    id: 'liniert7',
    label: 'Liniert 7 mm',
    values: { pattern: 'lined', lineSpacing: 7, margin: 'right', marginWidth: 25, paperColor: '#ffffff', lineColor: '#9eadc2', lineWidth: 0.45, holes: false, header: false },
  },
  {
    id: 'liniert8',
    label: 'Liniert 8 mm',
    values: { pattern: 'lined', lineSpacing: 8, margin: 'right', marginWidth: 25, paperColor: '#ffffff', lineColor: '#9eadc2', lineWidth: 0.45, holes: false, header: false },
  },
  {
    id: 'blanko',
    label: 'Blanko',
    values: { pattern: 'blank', lineSpacing: 8, margin: 'none', paperColor: '#ffffff', holes: false, header: false },
  },
  {
    id: 'gepunktet',
    label: 'Gepunktet',
    values: { pattern: 'dots', gridSize: 5, lineSpacing: 10, margin: 'none', paperColor: '#ffffff', lineColor: '#8f9cad', lineWidth: 1.1, holes: false, header: false },
  },
  {
    id: 'college',
    label: 'Collegeblock',
    values: { pattern: 'lined', lineSpacing: 8, margin: 'both', marginWidth: 22, paperColor: '#ffffff', lineColor: '#9eadc2', lineWidth: 0.45, holes: true, header: true },
  },
  {
    id: 'cornell',
    label: 'Cornell-Notizen',
    values: { pattern: 'cornell', lineSpacing: 8, margin: 'none', paperColor: '#ffffff', lineColor: '#9eadc2', lineWidth: 0.45, marginColor: '#db5454', holes: false, header: false },
  },
  {
    id: 'millimeter',
    label: 'Millimeterpapier',
    values: { pattern: 'mm', lineSpacing: 8, margin: 'none', paperColor: '#ffffff', lineColor: '#e39a6b', lineWidth: 0.4, holes: false, header: false },
  },
  {
    id: 'korrektur',
    label: 'Mit Korrekturrand',
    values: { pattern: 'lined', lineSpacing: 9, margin: 'right', marginWidth: 45, paperColor: '#ffffff', lineColor: '#9eadc2', lineWidth: 0.45, holes: false, header: false },
  },
  {
    id: 'goodnotes',
    label: 'Goodnotes Weiß',
    values: { pattern: 'lined', lineSpacing: 8, margin: 'none', paperColor: '#ffffff', lineColor: '#d5dbe3', lineWidth: 0.4, holes: false, header: false },
  },
  {
    id: 'creme',
    label: 'Cremefarben',
    values: { pattern: 'lined', lineSpacing: 8, margin: 'right', marginWidth: 25, paperColor: '#fbf5e6', lineColor: '#b4b9c4', lineWidth: 0.45, holes: false, header: false },
  },
  {
    id: 'transparent',
    label: 'Transparent',
    values: { pattern: 'blank', lineSpacing: 8, margin: 'none', paperColor: 'transparent', holes: false, header: false },
  },
];

export function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0.12, 0.22, 0.59];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(c: RGB): string {
  return '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : d;
  return Math.max(lo, Math.min(hi, n));
};

/** Übernimmt gespeicherte Einstellungen (auch aus der ersten Version) sicher. */
export function migrateSettings(raw: Record<string, unknown> | null | undefined): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, pageMargins: { ...DEFAULT_SETTINGS.pageMargins }, mathIgnore: [] };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  // Version 1
  if (typeof r.variation === 'number' && r.naturalness === undefined) {
    const v = clamp(r.variation, 0, 100, 35);
    s.naturalness = v;
    s.irregularity = Math.round(v * 0.8);
    s.sizeVariation = v;
    s.baselineWobble = v;
    s.handPreset = 'eigen';
  }
  if (r.ink === 'black') s.inkColor = '#16161c';
  if (typeof r.paper === 'string' && r.pattern === undefined) {
    s.pattern = r.paper === 'grid' ? 'grid' : r.paper === 'blank' ? 'blank' : 'lined';
    s.paperPreset = s.pattern === 'grid' ? 'kariert5' : s.pattern === 'blank' ? 'blanko' : 'liniert8';
    if (s.pattern === 'grid') s.lineSpacing = 10;
  }
  if (r.wordSpacing === 'wide') s.wordSpacing = 170;
  if (r.wordSpacing === 'normal') s.wordSpacing = 100;
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const v = r[k];
    if (v === undefined) continue;
    const d = DEFAULT_SETTINGS[k];
    if (typeof d === 'number' && typeof v === 'number' && Number.isFinite(v)) (s as unknown as Record<string, unknown>)[k] = v;
    else if (typeof d === 'string' && typeof v === 'string') (s as unknown as Record<string, unknown>)[k] = v;
    else if (typeof d === 'boolean' && typeof v === 'boolean') (s as unknown as Record<string, unknown>)[k] = v;
  }
  const pm = r.pageMargins as Settings['pageMargins'] | undefined;
  if (pm && typeof pm === 'object') {
    s.pageMargins = {
      top: clamp(pm.top, 5, 60, 25),
      bottom: clamp(pm.bottom, 5, 60, 15),
      left: clamp(pm.left, 5, 60, 20),
      right: clamp(pm.right, 5, 60, 18),
    };
  }
  if (Array.isArray(r.mathIgnore)) s.mathIgnore = (r.mathIgnore as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 500);
  if (!['A3', 'A4', 'A5', 'A6', 'Letter'].includes(s.format)) s.format = 'A4';
  if (!['portrait', 'landscape'].includes(s.orientation)) s.orientation = 'portrait';
  if (!['lined', 'grid', 'dots', 'blank', 'mm', 'cornell'].includes(s.pattern)) s.pattern = 'lined';
  if (!['none', 'bottom-center', 'bottom-right', 'top-right'].includes(s.pageNumbers)) s.pageNumbers = 'none';
  if (!['none', 'left', 'right', 'both'].includes(s.margin)) s.margin = 'right';
  if (!['kuli', 'fueller', 'bleistift', 'fineliner', 'ipad'].includes(s.pen)) s.pen = 'kuli';
  if (!['left', 'center', 'right'].includes(s.align)) s.align = 'left';
  s.sizePct = clamp(s.sizePct, 50, 170, 100);
  s.lineSpacing = clamp(s.lineSpacing, 4, 16, 8);
  s.gridSize = clamp(s.gridSize, 3, 10, 5);
  s.slant = clamp(s.slant, -15, 20, 0);
  s.letterSpacing = clamp(s.letterSpacing, -60, 120, 0);
  s.wordSpacing = clamp(s.wordSpacing, 50, 220, 100);
  s.inkIntensity = clamp(s.inkIntensity, 30, 100, 92);
  s.strokeWeight = clamp(s.strokeWeight, -100, 100, 0);
  s.speed = clamp(s.speed, 0, 100, 50);
  s.pressure = clamp(s.pressure, 0, 100, 50);
  s.naturalness = clamp(s.naturalness, 0, 100, 50);
  s.irregularity = clamp(s.irregularity, 0, 100, 40);
  s.sizeVariation = clamp(s.sizeVariation, 0, 100, 40);
  s.baselineWobble = clamp(s.baselineWobble, 0, 100, 40);
  s.seed = Math.max(1, Math.min(999999, Math.round(clamp(s.seed, 1, 999999, 1))));
  if (s.handPreset in LEGACY_HAND_PRESETS) s.handPreset = LEGACY_HAND_PRESETS[s.handPreset];
  s.lineWidth = clamp(s.lineWidth, 0.1, 2, 0.45);
  s.marginWidth = clamp(s.marginWidth, 8, 70, 25);
  return s;
}
