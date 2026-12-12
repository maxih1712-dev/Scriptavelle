export type PatternKind = 'lined' | 'grid' | 'dots' | 'blank' | 'mm' | 'cornell';
export type PageNumberPos = 'none' | 'bottom-center' | 'bottom-right' | 'top-right';
export type MarginKind = 'none' | 'left' | 'right' | 'both';
export type PenKind = 'kuli' | 'fueller' | 'bleistift' | 'fineliner' | 'ipad';
export type PageFormat = 'A3' | 'A4' | 'A5' | 'A6' | 'Letter';
export type Orientation = 'portrait' | 'landscape';

export interface Settings {
  fontId: string;
  /** Voreinstellung für „Handschrift anpassen“ ('eigen' = frei eingestellt). */
  handPreset: string;
  /** Schriftgröße in Prozent (100 = Standard für den Zeilenabstand). */
  sizePct: number;
  /** Natürlichkeit 0–100: Schwankungen ganzer Wörter, Tempo, Tinte. */
  naturalness: number;
  /** Unregelmäßigkeit 0–100: Buchstabenformen, Einzelzeichen. */
  irregularity: number;
  /** Zusätzliche Schriftneigung in Grad (positiv = nach rechts). */
  slant: number;
  /** Größenvariation 0–100. */
  sizeVariation: number;
  /** Buchstabenabstand in Promille der Schriftgröße (-60 … +120). */
  letterSpacing: number;
  /** Wortabstand in Prozent (50 … 220). */
  wordSpacing: number;
  /** Schwankung der Grundlinie 0–100. */
  baselineWobble: number;
  /** Tintenintensität 30–100. */
  inkIntensity: number;
  /** Strichstärke -100 … +100 (0 = Original). */
  strokeWeight: number;
  /** Schreibtempo 0–100 (50 = normal): schneller = flüchtiger, geneigter, heller. */
  speed: number;
  /** Stiftdruck 0–100 (50 = normal): mehr Druck = dunklere, kräftigere Striche. */
  pressure: number;
  pen: PenKind;
  /** Tintenfarbe als #rrggbb. */
  inkColor: string;
  /** Zufallsvariante: gleiche Zahl → gleiches Schriftbild. */
  seed: number;
  /** Textausrichtung für normale Absätze. */
  align: 'left' | 'center' | 'right';
  /** Gewählter Schreibstil (Clean Notes …) oder '' */
  stylePreset: string;

  // Papier
  paperPreset: string;
  format: PageFormat;
  orientation: Orientation;
  pattern: PatternKind;
  /** Zeilenabstand (Abstand der Schreiblinien) in mm. */
  lineSpacing: number;
  /** Kästchen- bzw. Punktabstand in mm. */
  gridSize: number;
  margin: MarginKind;
  /** Abstand der roten Randlinie vom Blattrand in mm (Korrekturrand). */
  marginWidth: number;
  /** '#rrggbb' oder 'transparent'. */
  paperColor: string;
  lineColor: string;
  /** Linienstärke in pt. */
  lineWidth: number;
  marginColor: string;
  /** Seitenränder des Schreibbereichs in mm. */
  pageMargins: { top: number; bottom: number; left: number; right: number };
  /** Lochung (Collegeblock). */
  holes: boolean;
  /** Kopfzeile (Collegeblock). */
  header: boolean;
  /** Handschriftliche Seitenzahlen. */
  pageNumbers: PageNumberPos;

  // Darstellung von Formatierungen
  headingUnderline: boolean;
  headingLarger: boolean;
  headingColored: boolean;
  headingColor: string;
  resultDoubleUnderline: boolean;
  taskSpacing: boolean;

  // Mathematik
  mathAuto: boolean;
  /** Automatisch erkannte Ausdrücke, die als normaler Text bleiben sollen. */
  mathIgnore: string[];
}

export type RGB = [number, number, number];

/** Affine 2D-Matrix [a, b, c, d, e, f] in Seitenkoordinaten (pt, y nach unten). */
export type Matrix = [number, number, number, number, number, number];

export interface PlacedGlyph {
  /** Schlüssel der Schrift (siehe DocumentLayout.fonts). */
  f: string;
  glyphId: number;
  /** Formvariante (0 = Original). */
  v: number;
  m: Matrix;
  /** Zusätzliche Strichstärke in pt (0 = nur füllen). */
  sw: number;
  color: RGB;
  /** Breite Füllerfeder: Versatz in pt, entlang dem die Glyphe „gezogen“ wird. */
  nib?: [number, number];
}

export interface PlacedWord {
  glyphs: PlacedGlyph[];
  x0: number;
  x1: number;
  baseline: number;
  text: string;
}

/** Pfadbefehle in Seitenkoordinaten (pt). */
export type StrokeCmd =
  | { t: 'M'; x: number; y: number }
  | { t: 'L'; x: number; y: number }
  | { t: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface Stroke {
  cmds: StrokeCmd[];
  width: number;
  color: RGB;
  /** Gefüllte Form statt Linie (z. B. Pfeilspitzen, Punkte). */
  fill?: boolean;
}

export interface PlacedLine {
  baseline: number;
  words: PlacedWord[];
  strokes: Stroke[];
  /** Quelltext der Zeile (für Tests). */
  text: string;
  /** Senkrechte Ausdehnung (für Zuschnitt). */
  top: number;
  bottom: number;
  /** Seitenschmuck (Seitenzahl): nicht Teil des Inhalts, z. B. beim Zuschnitt. */
  decor?: boolean;
}

export interface PageLayout {
  index: number;
  lines: PlacedLine[];
}

export interface PaperRule {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: RGB;
  /** Runde Enden (für Punktraster). */
  round?: boolean;
}

export interface PaperCircle {
  cx: number;
  cy: number;
  r: number;
  color: RGB;
}

export interface PaperGeometry {
  width: number;
  height: number;
  /** null = transparent */
  background: RGB | null;
  rules: PaperRule[];
  circles: PaperCircle[];
  baselines: number[];
  textLeft: number;
  textRight: number;
  pitch: number;
  /** Untere Grenze des Schreibbereichs (pt), z. B. über dem Cornell-Zusammenfassungsfeld. */
  textBottom: number;
  /** Raster (Karo-/Millimeterpapier): Ursprung und Abstand in pt, für Grafiken. */
  grid?: { x0: number; y0: number; step: number };
}

export interface GlyphOutline {
  cmds: PathCmd[];
  bbox: [number, number, number, number];
}

export type PathCmd =
  | { t: 'M'; v: [number, number] }
  | { t: 'L'; v: [number, number] }
  | { t: 'Q'; v: [number, number, number, number] }
  | { t: 'C'; v: [number, number, number, number, number, number] }
  | { t: 'Z' };

/** Liefert die (ggf. leicht verformten) Umrisse für platzierte Glyphen. */
export interface GlyphProvider {
  key(g: PlacedGlyph): string;
  outline(g: PlacedGlyph): GlyphOutline;
  /** Originale Stiftpfade (selbst gezeichnete Handschrift) in Schrifteinheiten, sonst null. */
  pen?(g: PlacedGlyph): { pts: number[]; width: number }[] | null;
}

export interface DetectedMath {
  /** Originaltext im Eingabefeld. */
  src: string;
  tex: string;
}

export interface DocumentLayout {
  /** Oberflächenstruktur der Tinte (nur Rasterausgabe): Bleistift-Körnung. */
  texture?: 'graphite';
  fontKey: string;
  paper: PaperGeometry;
  pages: PageLayout[];
  glyphs: GlyphProvider;
  /** Automatisch erkannte Formeln (für die Korrekturliste). */
  detected: DetectedMath[];
  /** Fehlermeldungen beim Formelsatz. */
  mathErrors: string[];
}
