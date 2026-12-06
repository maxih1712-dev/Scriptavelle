export type PaperKind = 'lined' | 'grid' | 'blank';
export type MarginKind = 'none' | 'left' | 'right' | 'both';
export type InkKind = 'blue' | 'black';
export type WordSpacingKind = 'normal' | 'wide';

export interface Settings {
  fontId: string;
  /** Schriftgröße in Prozent (100 = Standard für den Zeilenabstand). */
  sizePct: number;
  ink: InkKind;
  /** Natürliche Variation 0–100. */
  variation: number;
  paper: PaperKind;
  /** Zeilenabstand in mm. */
  lineSpacing: number;
  margin: MarginKind;
  wordSpacing: WordSpacingKind;
  /** Zufallsvariante: gleiche Zahl → gleiches Schriftbild. */
  seed: number;
}

/** Affine 2D-Matrix [a, b, c, d, e, f] in Seitenkoordinaten (pt, y nach unten). */
export type Matrix = [number, number, number, number, number, number];

export interface PlacedGlyph {
  glyphId: number;
  m: Matrix;
}

export interface PlacedWord {
  glyphs: PlacedGlyph[];
  /** RGB 0–1 */
  color: [number, number, number];
  /** Grobe Begrenzung in pt (für Tests und Hervorhebung). */
  x0: number;
  x1: number;
  baseline: number;
  text: string;
}

export interface Stroke {
  /** Kubische Bézierkurve in pt: Start, Kontrollpunkt 1, Kontrollpunkt 2, Ende. */
  pts: [number, number, number, number, number, number, number, number];
  width: number;
  color: [number, number, number];
}

export interface PlacedLine {
  baseline: number;
  words: PlacedWord[];
  strokes: Stroke[];
  /** Quelltext der Zeile (für Tests). */
  text: string;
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
  color: [number, number, number];
}

export interface PaperGeometry {
  width: number;
  height: number;
  rules: PaperRule[];
  baselines: number[];
  textLeft: number;
  textRight: number;
  pitch: number;
}

export interface DocumentLayout {
  fontKey: string;
  paper: PaperGeometry;
  pages: PageLayout[];
}
