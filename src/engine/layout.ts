// Seitenlayout: verteilt Text und Formeln auf Papierzeilen und berechnet für
// jede Glyphe eine Matrix. Vorschau (Canvas) und Export (PDF/PNG) zeichnen
// exakt dieselben Daten.

import { ALWAYS_DRAWN, layoutFormula, type MathEnv, type MBox } from '../math/layout';
import type { GlyphFont, ShapedRun } from './hb';
import { parseText, type Block, type Inline, type Style } from './parse';
import { buildPaper, MM } from './paper';
import { hashString, mix, Rng } from './rng';
import { HandModel, wordNoise, type LineModel, type ParagraphModel } from './handmodel';
import { hexToRgb } from './settings';
import type {
  DocumentLayout,
  GlyphOutline,
  GlyphProvider,
  Matrix,
  PageLayout,
  PlacedGlyph,
  PlacedLine,
  PlacedWord,
  RGB,
  Settings,
  Stroke,
  StrokeCmd,
} from './types';
import { VARIANTS, warpedOutline, warpTransform } from './warp';
import { parseFigure, type FigureSpec } from '../figures/spec';
import { drawFigure, measureFigure, type FigureMetrics } from '../figures/draw';

export interface FontProfile {
  /** Faktor auf die Leerzeichenbreite der Schrift. */
  wordSpacing: number;
  /** Verbundene Schreibschrift: Buchstaben eines Wortes bleiben zusammen. */
  connected: boolean;
  /** Feinkorrektur der Größe. */
  sizeAdjust: number;
}

export const DEFAULT_PROFILE: FontProfile = { wordSpacing: 1.1, connected: false, sizeAdjust: 1 };

export interface LayoutFonts {
  main: GlyphFont;
  profile: FontProfile;
  /** Ersatzschrift für fehlende Zeichen (griechische Buchstaben, ∞ …). */
  fallback: GlyphFont | null;
}

const DEG = Math.PI / 180;

export function mul(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const rotate = (a: number): Matrix => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
const scale = (sx: number, sy: number): Matrix => [sx, 0, 0, sy, 0, 0];
const shear = (t: number): Matrix => [1, 0, -t, 1, 0, 0];

export function fontUnitScale(font: GlyphFont, sizePct: number, profile: FontProfile, pitch: number): number {
  const m = font.metrics;
  const mid = 0.5 * (m.xHeight + m.ascender);
  const target = 0.46 * pitch * (sizePct / 100) * profile.sizeAdjust;
  return target / mid;
}

/** Ein gesetztes Glyph relativ zum Wortanfang (pt, y nach unten). */
interface SGlyph {
  font: GlyphFont;
  id: number;
  x: number;
  y: number;
  /** pt pro Schrifteinheit */
  s: number;
  ch: string;
  adv: number;
}

interface WordShape {
  glyphs: SGlyph[];
  width: number;
}

/** Ein Element einer Zeile (Wort, Formel oder Aufzählungszeichen). */
interface Piece {
  kind: 'word' | 'math';
  text: string;
  shape?: WordShape;
  box?: MBox;
  width: number;
  a: number;
  d: number;
  gap: number;
  style: Style;
  seed: number;
  /** Größenfaktor (Überschriften) */
  f: number;
  color?: RGB;
  /** feste x-Position (Tabellen), sonst fortlaufend */
  x?: number;
}

interface VLine {
  blockKey: string;
  lineNo: number;
  pieces: Piece[];
  startX: number;
  kind: 'text' | 'blank' | 'rule' | 'table' | 'figure';
  heading: number;
  result: boolean;
  resultFrom: number;
  keepWithNext: boolean;
  /** Leerzeile davor (Aufgabenabstand) */
  spaceBefore: boolean;
  text: string;
  marker?: Piece;
  markerX?: number;
  a: number;
  d: number;
  table?: { id: string; colX: number[]; colW: number[]; row: number; rows: number; scale: number; sub: number; subs: number };
  mathResult?: boolean;
  figure?: { spec: FigureSpec; m: FigureMetrics };
  /** Anzahl folgender Zeilen (inkl. dieser), die zusammen auf eine Seite gehören */
  keepGroup?: number;
}

const extentCache = new WeakMap<GlyphFont, { ascent: number; descent: number }>();
/** Ober-/Unterlänge aus den Umrissen typischer Buchstaben (in Schrifteinheiten). */
function measureExtents(font: GlyphFont): { ascent: number; descent: number } {
  const hit = extentCache.get(font);
  if (hit) return hit;
  const top = (t: string) => {
    let m = 0;
    for (const g of font.shape(t).glyphs) {
      const b = font.outline(g.id).bbox;
      if (b[0] <= b[2]) m = Math.max(m, b[3] + g.y);
    }
    return m;
  };
  const bottom = (t: string) => {
    let m = 0;
    for (const g of font.shape(t).glyphs) {
      const b = font.outline(g.id).bbox;
      if (b[0] <= b[2]) m = Math.max(m, -(b[1] + g.y));
    }
    return m;
  };
  const declaredA = Math.max(font.metrics.ascender, font.metrics.capHeight);
  const declaredD = Math.max(0, -font.metrics.descender);
  let ascent = top('bdfhklABDEFHKLMNT0123456789');
  let descent = bottom('gjpqy');
  if (!(ascent > font.metrics.xHeight)) ascent = declaredA;
  if (!(descent > 0)) descent = declaredD;
  const r = { ascent: Math.min(ascent, declaredA * 1.2), descent: Math.min(descent, declaredD * 1.2 || descent) };
  extentCache.set(font, r);
  return r;
}

export function layoutDocument(rawText: string, settings: Settings, fonts: LayoutFonts): DocumentLayout {
  const { main, profile, fallback } = fonts;
  const paper = buildPaper(settings);
  const { blocks, detected } = parseText(rawText, { mathAuto: settings.mathAuto, mathIgnore: settings.mathIgnore });
  const pitch = paper.pitch;
  const s = fontUnitScale(main, settings.sizePct, profile, pitch);
  const fbScale = fallback ? (s * main.metrics.xHeight) / Math.max(1, fallback.metrics.xHeight) : 0;
  const nat = clamp01(settings.naturalness / 100);
  const irrLin = clamp01(settings.irregularity / 100);
  // Wurzelkurve: mittlere Einstellungen erzeugen sichtbare, ruhige Unterschiede
  const irr = Math.sqrt(irrLin);
  const sizeVar = clamp01(settings.sizeVariation / 100);
  // Schreibtempo und Stiftdruck: −1 (langsam/leicht) … 0 (normal) … +1 (schnell/fest)
  const speedF = Math.max(-1, Math.min(1, ((settings.speed ?? 50) - 50) / 50));
  const pressF = Math.max(-1, Math.min(1, ((settings.pressure ?? 50) - 50) / 50));
  // Tempo verstärkt (schnell) bzw. beruhigt (langsam) die Schwankungen von Wortlage und Abständen
  const tempo = 1 + speedF * 0.45;
  const wob = clamp01((settings.baselineWobble / 100) * (1 + Math.max(0, speedF) * 0.3));
  const pitchFactor = pitch / (8 * MM);
  const seed = mix((settings.seed >>> 0) ^ 0x51ed270b);
  const connected = profile.connected;
  const xh = main.metrics.xHeight * s;
  const paperTone: RGB = paper.background ?? [1, 1, 1];
  const ink = hexToRgb(settings.inkColor);
  const pen = settings.pen;
  const intensity = Math.max(0.3, Math.min(1, settings.inkIntensity / 100));
  const baseLight = (1 - intensity) * 0.85 + (pen === 'bleistift' ? 0.1 : 0);
  const inkVar = (pen === 'fueller' ? 0.13 : pen === 'bleistift' ? 0.12 : pen === 'fineliner' ? 0.03 : 0.06) * (0.3 + nat);
  // Strichstärke: variable Schriften regeln das über die wght-Achse (beim Laden)
  const weightByAxis = !!main.weightAxis;
  const swUser = settings.strokeWeight > 0 && !weightByAxis ? (settings.strokeWeight / 100) * xh * 0.09 : 0;
  const swPen = pen === 'fineliner' ? xh * 0.035 : pen === 'fueller' ? xh * 0.018 : 0;
  // Druck: fester aufgedrückt = etwas kräftiger (leichter Druck macht Striche nicht dünner als die Schrift)
  const swPress = Math.max(0, pressF) * xh * 0.022;
  const baseStroke = swUser + swPen + swPress;
  const boldStroke = xh * 0.075;
  const rule = Math.max(0.42, xh * 0.085) + baseStroke * 0.8;
  const spaceBase = main.metrics.space * s * profile.wordSpacing * (settings.wordSpacing / 100);
  const letterSp = connected ? 0 : (settings.letterSpacing / 1000) * main.metrics.upem;
  // schneller geschrieben → etwas stärker nach rechts geneigt
  const slantT = Math.tan(settings.slant * DEG + Math.max(0, speedF) * 2.2 * DEG);
  const indentStep = 6 * MM;
  const safety = 1 * MM;
  const textWidth = paper.textRight - paper.textLeft;
  const headingColor = settings.headingColored ? hexToRgb(settings.headingColor) : null;
  const mathErrors: string[] = [];
  const hand = new HandModel({ seed, fontKey: main.key, naturalness: nat, irregularity: irr, wobble: wob, mm: MM, pitchFactor, variants: VARIANTS });
  const paraCache = new Map<string, ParagraphModel>();
  const paraOf = (key: string) => {
    const k = key.split('|r')[0];
    let pm = paraCache.get(k);
    if (!pm) paraCache.set(k, (pm = hand.paragraph(k)));
    return pm;
  };
  // Stiftmodell
  const nibAngle = 38 * DEG;
  const pressureWidth = (pen === 'ipad' ? xh * 0.022 : pen === 'fueller' ? xh * 0.016 : pen === 'kuli' ? xh * 0.01 : 0) * (1 + pressF * 0.6);
  // Tinte: mehr Druck → dunkler, schneller → heller
  const pressLight = -pressF * 0.07 + Math.max(0, speedF) * 0.04;
  const nibWidth = pen === 'fueller' ? xh * 0.032 : 0;

  const fontsByKey = new Map<string, GlyphFont>([[main.key, main]]);
  if (fallback) fontsByKey.set(fallback.key, fallback);

  // ---------- Wörter formen ----------
  const UMLAUT_BASE: Record<string, string> = { ä: 'a', ö: 'o', ü: 'u', Ä: 'A', Ö: 'O', Ü: 'U' };
  /** `track`: zusätzlicher Abstand je Zeichen (pt), z. B. für kräftiger geschriebene Wörter. */
  const shapeWord = (text: string, f: number, key: string, track = 0): WordShape => {
    const chars = Array.from(text);
    const out: SGlyph[] = [];
    let x = 0;
    let i = 0;
    const r = new Rng(mix(hashString(key) ^ seed ^ 0x2545f491));
    while (i < chars.length) {
      let font: GlyphFont | null = main.has(chars[i]) ? main : fallback && fallback.has(chars[i]) ? fallback : null;
      if (!font) {
        const ch = chars[i];
        const baseCh = UMLAUT_BASE[ch];
        if (ch === 'ß' && main.has('s')) {
          // Notlösung ohne ß: „ss“
          const run = main.shape('ss');
          const sc = s * f;
          for (const g of run.glyphs) out.push({ font: main, id: g.id, x: x + g.x * sc, y: -g.y * sc, s: sc, ch: 's', adv: 0 });
          x += run.advance * sc;
          i++;
          continue;
        }
        if (baseCh && main.has(baseCh)) {
          // Umlaut aus Grundbuchstabe und zwei Punkten zusammensetzen
          const run = main.shape(baseCh);
          const sc = s * f;
          const g0 = run.glyphs[0];
          out.push({ font: main, id: g0.id, x, y: 0, s: sc, ch: baseCh, adv: run.advance * sc });
          if (main.has('.')) {
            const dot = main.shape('.').glyphs[0];
            const o = main.outline(dot.id).bbox;
            const ob = main.outline(g0.id).bbox;
            const ds = sc * 0.75;
            const top = (ob[3] + main.metrics.upem * 0.08) * sc + (ch === ch.toUpperCase() ? main.metrics.upem * 0.02 * sc : 0);
            const cxg = ((ob[0] + ob[2]) / 2) * sc;
            const dw = (o[2] - o[0]) * ds;
            for (const dx of [-0.22, 0.22]) out.push({ font: main, id: dot.id, x: x + cxg + dx * xh * 1.2 * f - dw / 2 - o[0] * ds, y: -top, s: ds, ch: '.', adv: 0 });
          }
          x += run.advance * sc;
          i++;
          continue;
        }
        font = main;
      }
      let j = i + 1;
      while (j < chars.length) {
        const c = chars[j];
        const fj = main.has(c) ? main : fallback && fallback.has(c) ? fallback : null;
        if (fj !== font) break;
        j++;
      }
      const runText = chars.slice(i, j).join('');
      const sc = (font === main ? s : fbScale) * f;
      // Stilsets mit Buchstabenalternativen (z. B. Caveat ss01/ss02)
      let feats: { tag: string; start: number; end: number }[] | undefined;
      if (font === main && main.altFeatures.length && !connected && irr > 0.05) {
        feats = [];
        let u16 = 0;
        for (const c of chars.slice(i, j)) {
          if (/\p{L}/u.test(c) && r.next() < 0.18 + irr * 0.4) {
            feats.push({ tag: main.altFeatures[Math.floor(r.next() * main.altFeatures.length)], start: u16, end: u16 + c.length });
          }
          u16 += c.length;
        }
      }
      const run: ShapedRun = font.shape(runText, feats);
      const runChars = runText;
      // Buchstabenvarianten: Die Schrift wählt schon nach dem Zusammenhang (calt); zusätzlich
      // nimmt der „Schreiber“ manchmal eine andere seiner Formen – reproduzierbar pro Wort.
      // Gleiche Buchstaben in einem Wort (ss in „Wasser“) bekommen nie zweimal dieselbe Form.
      const swapP = connected ? 0 : Math.min(0.5, 0.12 + irr * 0.38);
      const lastForm = new Map<string, number>();
      let shift = 0;
      for (let gi = 0; gi < run.glyphs.length; gi++) {
        const g = run.glyphs[gi];
        let id = g.id;
        const ch = String.fromCodePoint(runChars.codePointAt(g.cluster) ?? 32);
        const alts = swapP > 0 || !font.advance ? font.alternates?.(id) : undefined;
        if (alts && alts.length > 1) {
          if (!font.advance) id = alts[Math.floor(r.next() * alts.length)];
          else {
            const prev = lastForm.get(ch);
            if (r.next() < swapP || id === prev) {
              const pool = alts.filter((a) => a !== prev && a !== id);
              if (pool.length) id = pool[Math.floor(r.next() * pool.length)];
            }
          }
        }
        lastForm.set(ch, id);
        const nextX = gi + 1 < run.glyphs.length ? run.glyphs[gi + 1].x : run.advance;
        const delta = id !== g.id && font.advance ? (font.advance(id) - font.advance(g.id)) * sc : 0;
        out.push({ font, id, x: x + g.x * sc + shift + (font === main ? letterSp * gi * sc + track * gi : 0), y: -g.y * sc, s: sc, ch, adv: (nextX - g.x) * sc + delta });
        shift += delta;
      }
      x += run.advance * sc + shift + (font === main ? letterSp * run.glyphs.length * sc + track * run.glyphs.length : 0);
      i = j;
    }
    return { glyphs: out, width: x };
  };

  // Tatsächliche Ober- und Unterlängen der Buchstaben (die Angaben in den
  // Schriftdateien sind oft viel größer als die gezeichneten Formen).
  const measured = measureExtents(main);
  const ascentOf = (f: number) => measured.ascent * s * f;
  const descentOf = (f: number) => measured.descent * s * f;

  const mathEnv = (key: string, f = 1, boxedAsUnderline = settings.resultDoubleUnderline): MathEnv => ({
    main,
    mainScale: s,
    fallback,
    fallbackScale: fbScale,
    xh,
    rule,
    pitch,
    wobble: 0.35 + nat * 0.9,
    seed: mix(hashString(key) ^ seed ^ Math.round(f * 100)),
    boxedAsUnderline,
  });

  const makeWord = (text: string, key: string, style: Style, f: number, gapAllowed: boolean, space: boolean, color?: RGB, para?: ParagraphModel): Piece => {
    const pSeed = mix(hashString(key) ^ seed);
    const r = new Rng(pSeed);
    const sizeJ = 1 + r.gauss() * 0.03 * sizeVar;
    // Wortabstand: Grundwert des Absatzes (jemand schreibt einen Absatz etwas enger oder weiter)
    // plus kleine, begrenzte Abweichung je Wort – keine Löcher, keine zusammenklebenden Wörter.
    const gapJ = Math.max(0.78, Math.min(1.3, 1 + (para?.spacing ?? 0) + r.gauss() * 0.11 * nat));
    // Fett = mit mehr Druck: dickere Striche brauchen etwas mehr Abstand zwischen den Buchstaben
    const shape = shapeWord(text, f * sizeJ, key, style.bold ? boldStroke * 0.55 * f : 0);
    return {
      kind: 'word',
      text,
      shape,
      width: shape.width,
      a: ascentOf(f),
      d: descentOf(f),
      gap: gapAllowed && space ? Math.max(spaceBase * 0.7, spaceBase * gapJ * f) : gapAllowed ? 0 : 0,
      style,
      seed: pSeed,
      f,
      color,
    };
  };

  /** Zeichen, die im Fließtext gezeichnet werden müssen (fehlen in den Schriften oder sind mehrdeutig, z. B. α). */
  const drawnChar = (c: string) => !/\s/.test(c) && (ALWAYS_DRAWN.has(c) || (!main.has(c) && !(fallback?.has(c) ?? false)));
  const wordAsTex = (t: string): string | null => {
    const cs = [...t];
    if (!cs.some(drawnChar)) return null;
    let out = '';
    let run = '';
    const flush = () => {
      if (run) out += `\\text{${run.replace(/[{}\\]/g, '')}}`;
      run = '';
    };
    for (const c of cs) {
      if (drawnChar(c)) {
        flush();
        out += c;
      } else run += c;
    }
    flush();
    return out;
  };

  const makeMath = (tex: string, key: string, display: boolean, maxW: number, space: boolean, f = 1): Piece[] => {
    let res = layoutFormula(tex, mathEnv(key, f), display, maxW, f);
    if (!display && res.lines.length === 1 && !res.error) {
      // Formeln im Fließtext etwas kleiner schreiben, wenn sie sonst eine Leerzeile bräuchten
      const bx = res.lines[0];
      const k = Math.min(1, (0.7 * pitch) / Math.max(1e-6, bx.a), (0.36 * pitch) / Math.max(1e-6, bx.d));
      if (k < 1 && k >= 0.78) {
        const f2 = f * k * 0.99;
        res = layoutFormula(tex, mathEnv(key, f2), display, maxW, f2);
      }
    }
    if (res.error) mathErrors.push(res.error);
    return res.lines.map((box, i) => ({
      kind: 'math' as const,
      text: tex,
      box,
      width: box.w,
      a: box.a,
      d: box.d,
      gap: space || i > 0 ? spaceBase * 1.0 : 0,
      style: {},
      seed: mix(hashString(`${key}|${i}`) ^ seed),
      f,
    }));
  };

  // ---------- Zeilen bilden ----------
  const lines: VLine[] = [];
  const pushBlank = (key: string) => lines.push({ blockKey: key, lineNo: 0, pieces: [], startX: paper.textLeft, kind: 'blank', heading: 0, result: false, resultFrom: 0, keepWithNext: false, spaceBefore: false, text: '', a: 0, d: 0 });

  let tableCounter = 0;
  const wrapBlock = (b: Block, bi: number) => {
    if (b.kind === 'blank') {
      pushBlank(b.key);
      return;
    }
    if (b.kind === 'rule') {
      lines.push({ blockKey: b.key, lineNo: 0, pieces: [], startX: paper.textLeft, kind: 'rule', heading: 0, result: false, resultFrom: 0, keepWithNext: false, spaceBefore: false, text: '---', a: 0, d: 0 });
      return;
    }
    if (b.kind === 'figure') {
      const { spec, errors } = parseFigure(b.fig, b.body);
      for (const e of errors.slice(0, 3)) mathErrors.push(`Grafik – ${e}`);
      const maxH = Math.max(4 * pitch, (paper.baselines.length - 2) * pitch);
      const m = measureFigure(spec, textWidth - safety, maxH, paper.grid?.step ?? null, xh);
      lines.push({
        blockKey: b.key, lineNo: 0, pieces: [], startX: paper.textLeft, kind: 'figure', heading: 0, result: false, resultFrom: 0,
        keepWithNext: false, spaceBefore: false, text: `[${b.fig}]`, a: 0, d: 0, figure: { spec, m },
      });
      return;
    }
    if (b.kind === 'math') {
      const x0 = paper.textLeft + b.indent * indentStep;
      const maxW = paper.textRight - x0 - safety;
      const ps = makeMath(b.tex, b.key, true, maxW, false);
      ps.forEach((p, i) => {
        p.gap = 0;
        lines.push({
          keepGroup: i === 0 && ps.length > 1 ? ps.length : undefined,
          blockKey: b.key, lineNo: i, pieces: [p], startX: x0 + (i > 0 ? 4 * MM : 0), kind: 'text', heading: 0,
          result: b.result && i === ps.length - 1, resultFrom: 0, keepWithNext: i < ps.length - 1, spaceBefore: false,
          text: b.tex, a: p.a, d: p.d, mathResult: b.result,
        });
      });
      return;
    }
    if (b.kind === 'table') {
      const id = `t${tableCounter++}`;
      const ncol = Math.max(...b.rows.map((r) => r.length));
      const pad = 2.2 * MM;
      const avail = textWidth - safety;
      const measure = (cell: Inline[], f: number, key: string): Piece[] => {
        const ps: Piece[] = [];
        cell.forEach((inl, k) => {
          const asTex = inl.t === 'word' ? wordAsTex(inl.text) : null;
          if (inl.t === 'word' && asTex) ps.push(...makeMath(asTex, `${key}|m${k}`, false, 0, inl.space && ps.length > 0, f));
          else if (inl.t === 'word') ps.push(makeWord(inl.text, `${key}|${k}`, inl.style, f, ps.length > 0, inl.space));
          else ps.push(...makeMath(inl.tex, `${key}|m${k}`, false, 0, inl.space && ps.length > 0, f));
        });
        if (ps.length) ps[0].gap = 0;
        return ps;
      };
      const lineW = (ps: Piece[]) => ps.reduce((w, p, i) => w + (i ? p.gap : 0) + p.width, 0);
      // Tinte ragt durch Neigung und kräftigeren Strich etwas über die gemessene Breite hinaus
      const inkReserve = Math.max(0, slantT) * ascentOf(1) * 0.5 + boldStroke * 0.6 + 0.4 * MM;
      // Untrennbare Einheiten: Teile ohne Leerzeichen dazwischen (z. B. fettes Wort + Komma) bleiben zusammen
      const unitsOf = (ps: Piece[]): Piece[][] => {
        const us: Piece[][] = [];
        ps.forEach((p, i) => {
          if (i === 0 || p.gap > 0) us.push([p]);
          else us[us.length - 1].push(p);
        });
        return us;
      };
      // Schrift wie im Fließtext; nur wenn schon die längsten Wörter nicht nebeneinander passen, etwas kleiner (höchstens auf 85 %).
      let f = 1;
      let cellPieces: Piece[][][] = [];
      let natural: number[] = [];
      let minW: number[] = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        cellPieces = b.rows.map((r, ri) => Array.from({ length: ncol }, (_, ci) => measure(r[ci] ?? [], f, `${b.key}|${ri}|${ci}`)));
        natural = Array.from({ length: ncol }, (_, ci) => Math.max(8 * MM, ...cellPieces.map((r) => lineW(r[ci]) + 2 * pad + inkReserve)));
        // Mindestbreite: längstes Wort der Spalte (sehr lange Wörter werden notfalls getrennt)
        minW = Array.from({ length: ncol }, (_, ci) =>
          Math.min(natural[ci], Math.max(8 * MM, ...cellPieces.map((r) => Math.max(0, ...unitsOf(r[ci]).map((u) => Math.min(lineW(u), avail * 0.4))) + 2 * pad + inkReserve))),
        );
        if (minW.reduce((a2, w) => a2 + w, 0) <= avail || f <= 0.86) break;
        f = Math.max(0.85, f * 0.93);
      }
      // Spaltenbreiten: passt alles in eine Zeile, natürliche Breite; sonst bekommt jede Spalte ihre
      // Mindestbreite und der übrige Platz wird nach Bedarf verteilt (kurze Formelspalten bleiben schmal).
      let colW = natural.slice();
      const sumNat = natural.reduce((a2, w) => a2 + w, 0);
      if (sumNat > avail) {
        const sumMin = minW.reduce((a2, w) => a2 + w, 0);
        if (sumMin >= avail) colW = minW.map((w) => (w * avail) / sumMin);
        else {
          const demand = natural.map((w, ci) => w - minW[ci]);
          const totalDemand = demand.reduce((a2, w) => a2 + w, 0) || 1;
          colW = minW.map((w, ci) => w + ((avail - sumMin) * demand[ci]) / totalDemand);
        }
      }
      // Feinabstimmung: Platz zwischen den Spalten so verschieben, dass die Tabelle insgesamt
      // möglichst wenige Zeilen braucht (z. B. nicht viel Leerraum in einer Spalte, während die
      // Nachbarspalte jede Zelle fünfmal umbricht).
      if (sumNat > avail && ncol > 1) {
        const linesOf = (ps: Piece[], maxW: number) => {
          let n = 1;
          let w = 0;
          unitsOf(ps).forEach((u, i) => {
            const uw = lineW(u);
            const add = (w > 0 && i ? u[0].gap : 0) + uw;
            if (w > 0 && w + add > maxW) {
              n++;
              w = uw;
            } else w += add;
            if (uw > maxW) n += Math.ceil(uw / maxW) - 1;
          });
          return n;
        };
        // Ziel: zuerst möglichst wenige Tabellenzeilen, dann möglichst wenig Leerraum in den Zellen
        const cost = (ws: number[]) =>
          cellPieces.reduce((h, row) => {
            const ls = row.map((ps, ci) => linesOf(ps, ws[ci] - 2 * pad - inkReserve + 0.01));
            const m = Math.max(...ls);
            return h + m * 1000 + ls.reduce((e, l) => e + (m - l), 0);
          }, 0);
        let best = cost(colW);
        for (let it = 0; it < 200; it++) {
          let cand: number[] | null = null;
          let candC = best;
          for (const step of [2 * MM, 6 * MM, 15 * MM]) {
            for (let from = 0; from < ncol; from++) {
              if (colW[from] - step < minW[from]) continue;
              for (let to = 0; to < ncol; to++) {
                if (to === from || colW[to] >= natural[to]) continue;
                const ws = colW.slice();
                ws[from] -= step;
                ws[to] = Math.min(natural[to], ws[to] + step);
                ws[from] += colW[to] + step - ws[to];
                const c = cost(ws);
                if (c < candC) {
                  candC = c;
                  cand = ws;
                }
              }
            }
          }
          if (!cand) break;
          colW = cand;
          best = candC;
        }
      }
      const colX: number[] = [];
      let cx = paper.textLeft;
      for (const w of colW) {
        colX.push(cx);
        cx += w;
      }
      // Zellen umbrechen: jede Zelle mit ihrer eigenen Innenbreite
      const wrapCell = (ps: Piece[], maxW: number, key: string): Piece[][] => {
        const out: Piece[][] = [];
        let cur: Piece[] = [];
        let curW = 0;
        const push = (p: Piece) => {
          const g = cur.length ? p.gap : 0;
          cur.push({ ...p, gap: g });
          curW += g + p.width;
        };
        ps.forEach((p, pi) => {
          if (pi === 0 || p.gap > 0) {
            // ganze Einheit passt nicht mehr in die Zeile → vorher umbrechen
            let end = pi + 1;
            while (end < ps.length && ps[end].gap === 0) end++;
            const uw = lineW(ps.slice(pi, end));
            if (cur.length && curW + p.gap + uw > maxW) {
              out.push(cur);
              cur = [];
              curW = 0;
            }
          }
          if (cur.length && curW + p.gap + p.width > maxW && p.gap > 0) {
            out.push(cur);
            cur = [];
            curW = 0;
          }
          if (p.kind === 'word' && p.width > maxW) {
            const parts = splitLongWord(p.text, maxW, maxW, (t) => shapeWord(t, p.f, 'm').width * 1.05);
            parts.forEach((part, k) => {
              if (k > 0) {
                out.push(cur);
                cur = [];
                curW = 0;
              }
              push(makeWord(part, `${key}|${pi}|part${k}`, p.style, p.f, false, false));
            });
            return;
          }
          push(p);
        });
        if (cur.length || !out.length) out.push(cur);
        return out;
      };
      b.rows.forEach((_, ri) => {
        const cells = cellPieces[ri].map((ps, ci) => wrapCell(ps, colW[ci] - 2 * pad - inkReserve + 0.01, `${b.key}|${ri}|${ci}`));
        const n = Math.max(1, ...cells.map((c) => c.length));
        const nextN = ri === 0 && b.rows.length > 1 ? Math.max(1, ...cellPieces[1].map((ps, ci) => wrapCell(ps, colW[ci] - 2 * pad - inkReserve + 0.01, `${b.key}|1|${ci}`).length)) : 0;
        for (let li = 0; li < n; li++) {
          const pieces: Piece[] = [];
          cells.forEach((cell, ci) => {
            let x = colX[ci] + pad;
            (cell[li] ?? []).forEach((p) => {
              x += p.gap;
              pieces.push({ ...p, x });
              x += p.width;
            });
          });
          const a = Math.max(ascentOf(f), ...pieces.map((p) => p.a));
          const d = Math.max(descentOf(f), ...pieces.map((p) => p.d));
          lines.push({
            blockKey: `${b.key}|r${ri}`, lineNo: li, pieces, startX: paper.textLeft, kind: 'table', heading: 0, result: false, resultFrom: 0,
            // eine Tabellenzeile nie über zwei Seiten verteilen; den Kopf mit der ersten Zeile zusammenhalten
            keepWithNext: li < n - 1 || ri === 0, keepGroup: li === 0 ? n + nextN : undefined,
            spaceBefore: false, text: '', a, d, table: { id, colX, colW, row: ri, rows: b.rows.length, scale: f, sub: li, subs: n },
          });
        }
      });
      // Abstand zum folgenden Absatz, falls im Text keine Leerzeile folgt
      const next = blocks[bi + 1];
      if (next && next.kind !== 'blank') pushBlank(`${b.key}|after`);
      return;
    }
    // Absatz
    const hf = b.heading && settings.headingLarger ? (b.heading <= 1 ? 1.32 : b.heading === 2 ? 1.22 : 1.12) : 1;
    const color = b.heading && headingColor ? headingColor : undefined;
    const baseX = paper.textLeft + b.indent * indentStep;
    let contentX = baseX;
    let markerPiece: Piece | undefined;
    if (b.marker) {
      const m = b.marker === '•' && !main.has('•') ? '–' : b.marker;
      markerPiece = makeWord(m, `${b.key}|marker`, {}, 1, false, false);
      contentX = baseX + Math.max(5.5 * MM, markerPiece.width + spaceBase * 1.1);
    }
    // Breite für den Umbruch: die Größenschwankung der Wörter (placeWord) schon einrechnen
    const pmWrap = paraOf(b.key);
    const kEst = 1 + Math.max(0, pmWrap.size * (0.5 + sizeVar)) + 0.05 * sizeVar;
    const fullWidth = (paper.textRight - contentX - safety) / kEst;
    const pieces: Piece[] = [];
    b.inlines.forEach((inl, k) => {
      const key = `${b.key}|${k}|${inl.t === 'word' ? inl.text : inl.tex}`;
      if (inl.t === 'word') {
        const f = hf * (inl.style.code ? 0.95 : 1);
        const asTex = wordAsTex(inl.text);
        if (asTex) pieces.push(...makeMath(asTex, key, false, fullWidth, inl.space, hf));
        else pieces.push(makeWord(inl.text, key, inl.style, f, true, inl.space, color, paraOf(b.key)));
      } else {
        pieces.push(...makeMath(inl.tex, key, false, fullWidth, inl.space, hf));
      }
    });
    // Ergebnis: alles nach dem ersten Doppelpunkt
    let resultFrom = 0;
    if (b.result) {
      const ci = b.inlines.findIndex((x) => x.t === 'word' && /:$/.test(x.text));
      resultFrom = ci >= 0 ? ci + 1 : 0;
    }
    let cur: Piece[] = [];
    let curW = 0;
    let lineNo = 0;
    let consumed = 0;
    const flush = (last: boolean) => {
      const a = Math.max(ascentOf(hf), ...cur.map((p) => p.a));
      const d = Math.max(descentOf(hf), ...cur.map((p) => p.d));
      const rf = Math.max(0, resultFrom - consumed);
      lines.push({
        blockKey: b.key, lineNo, pieces: cur, startX: contentX, kind: 'text', heading: b.heading, result: b.result, resultFrom: rf,
        keepWithNext: !last, spaceBefore: lineNo === 0 && b.task && settings.taskSpacing, text: cur.map((p) => p.text).join(' '),
        marker: lineNo === 0 ? markerPiece : undefined, markerX: baseX, a, d,
      });
      consumed += cur.length;
      lineNo++;
      cur = [];
      curW = 0;
    };
    pieces.forEach((p0, wi) => {
      let p = p0;
      if (cur.length && curW + p.gap + p.width > fullWidth && (p.gap > 0 || p.width > fullWidth * 0.3)) {
        const remaining = fullWidth - curW - p.gap;
        if (!(p.kind === 'word' && p.width > fullWidth && remaining > fullWidth * 0.3)) {
          flush(false);
          p = { ...p, gap: 0 };
        }
      }
      if (!cur.length) p = { ...p, gap: 0 };
      // überlanges Wort trennen – aber nie ein angehängtes Satzzeichen (z. B. „.“ nach einem fetten Wort)
      if (p.kind === 'word' && p.width > fullWidth - (cur.length ? curW + p.gap : 0) && (p.gap > 0 || !cur.length)) {
        // überlanges Wort trennen
        const firstLimit = cur.length ? fullWidth - curW - p.gap : fullWidth;
        const parts = splitLongWord(p.text, firstLimit, fullWidth, (t) => shapeWord(t, p.f, 'm').width * 1.05);
        parts.forEach((part, pi) => {
          const pp = makeWord(part, `${b.key}|${wi}|part${pi}`, p.style, p.f, cur.length > 0, cur.length > 0 && pi === 0 ? p.gap > 0 : false, color);
          cur.push(pp);
          curW += pp.gap + pp.width;
          if (pi < parts.length - 1) flush(false);
        });
        return;
      }
      cur.push(p);
      curW += p.gap + p.width;
    });
    if (cur.length || lineNo === 0) flush(true);
  };
  blocks.forEach(wrapBlock);

  // ---------- Seitenaufteilung ----------
  // Wie weit darf etwas über/unter die eigene Linie ragen? Wörter dürfen (wie
  // echte Schleifen) etwas in die Nachbarzeile reichen, Formeln nicht.
  const over = (v: number, allowed: number) => Math.max(0, Math.ceil((v - allowed * pitch) / pitch - 0.001));
  const rowsAbove = (ln: VLine) =>
    ln.pieces.length ? Math.max(...ln.pieces.map((p) => over(p.a, p.kind === 'math' ? 0.7 : 1.0))) : over(ln.a, 1.0);
  const rowsBelow = (ln: VLine) =>
    ln.pieces.length ? Math.max(...ln.pieces.map((p) => over(p.d, p.kind === 'math' ? 0.36 : 0.62))) : over(ln.d, 0.62);

  const pages: PageLayout[] = [];
  let page: PageLayout = { index: 0, lines: [] };
  let slot = 0;
  const slots = paper.baselines.length;
  let freeAbove = 0; // leere Zeilen direkt davor
  let pendingBelow = 0; // reservierte Zeilen unter der letzten Zeile
  const tableRows: { id: string; page: number; baseline: number; ln: VLine; placed: PlacedLine }[] = [];
  const newPage = () => {
    pages.push(page);
    page = { index: pages.length, lines: [] };
    slot = 0;
    freeAbove = 0;
    pendingBelow = 0;
  };
  // Tabellenkopf (alle umbrochenen Zeilen der Kopfzeile) je Tabelle – wird auf Folgeseiten wiederholt
  const headers = new Map<string, VLine[]>();
  for (const l of lines) if (l.kind === 'table' && l.table!.row === 0) headers.set(l.table!.id, [...(headers.get(l.table!.id) ?? []), l]);
  const tablePage = new Map<string, number>();
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.kind === 'blank') {
      if (pendingBelow > 0) {
        // Die Leerzeile fällt mit der Zeile zusammen, in die die Formel hineinragt.
        pendingBelow--;
        slot++;
        continue;
      }
      if (slot === 0 && page.index > 0) continue; // keine Leerzeile oben auf neuer Seite
      if (slot >= slots) newPage();
      if (slot === 0 && page.index > 0) continue;
      page.lines.push({ baseline: paper.baselines[slot], words: [], strokes: [], text: '', top: paper.baselines[slot], bottom: paper.baselines[slot] });
      slot++;
      freeAbove++;
      continue;
    }
    slot += pendingBelow;
    pendingBelow = 0;
    if (ln.kind === 'figure') {
      // Grafiken werden nie über zwei Seiten verteilt
      let fp = figurePlacement(ln, slot);
      if (slot > 0 && fp.end > slots) {
        newPage();
        fp = figurePlacement(ln, 0);
      }
      page.lines.push(placeFigure(ln, fp));
      slot = Math.min(fp.end, slots);
      freeAbove = 0;
      continue;
    }
    if (ln.keepGroup && slot > 0) {
      // Mehrzeilige Formeln zusammenhalten
      let need = 0;
      for (let k = i; k < Math.min(lines.length, i + ln.keepGroup); k++) need += 1 + rowsAbove(lines[k]) + rowsBelow(lines[k]);
      if (need <= slots && slot + need > slots) newPage();
    }
    if (ln.spaceBefore && slot > 0 && freeAbove === 0) {
      slot++;
      freeAbove++;
    }
    let above = Math.max(0, rowsAbove(ln) - freeAbove);
    const below = rowsBelow(ln);
    if (slot > 0 && (slot + above >= slots || slot + above + below > slots)) {
      newPage();
      above = rowsAbove(ln);
    }
    // Überschrift nicht allein am Seitenende
    if (ln.heading && ln.lineNo === 0 && slot + above >= slots - 1 && slot > 0 && i < lines.length - 1) {
      newPage();
      above = rowsAbove(ln);
    }
    // Tabellenkopf nicht allein
    if (ln.kind === 'table' && ln.table!.row === 0 && slot + above >= slots - 1 && slot > 0) {
      newPage();
      above = rowsAbove(ln);
    }
    slot += above;
    if (slot >= slots) {
      newPage();
      slot = Math.min(rowsAbove(ln), slots - 1);
    }
    // Tabelle läuft auf einer neuen Seite weiter: Kopfzeile wiederholen
    if (ln.kind === 'table' && ln.table!.row > 0) {
      const id = ln.table!.id;
      const head = headers.get(id) ?? [];
      const prev = tablePage.get(id);
      if (prev !== undefined && prev !== page.index && head.length && slot + head.length < slots - 1 && head.length <= Math.floor(slots / 3)) {
        for (const h of head) {
          const copy: VLine = { ...h, blockKey: `${h.blockKey}|wdh${page.index}` };
          const hb = paper.baselines[slot];
          const hp = placeLine(copy, hb);
          page.lines.push(hp);
          tableRows.push({ id, page: page.index, baseline: hb, ln: copy, placed: hp });
          slot++;
        }
      }
      tablePage.set(id, page.index);
    } else if (ln.kind === 'table') tablePage.set(ln.table!.id, page.index);
    const baseline = paper.baselines[slot];
    let placed: PlacedLine;
    if (ln.kind === 'rule') {
      const r = new Rng(mix(hashString(ln.blockKey) ^ seed));
      const y = baseline - pitch * 0.35;
      placed = { baseline, words: [], strokes: [wobblyLine(paper.textLeft, y, paper.textRight - safety, y + r.gauss() * 0.3 * nat, r, rule * 0.9, ink, nat)], text: '---', top: y - 1, bottom: y + 1 };
    } else {
      placed = placeLine(ln, baseline);
    }
    page.lines.push(placed);
    if (ln.kind === 'table') tableRows.push({ id: ln.table!.id, page: page.index, baseline, ln, placed });
    slot++;
    freeAbove = 0;
    pendingBelow = Math.min(below, slots);
  }
  pages.push(page);

  // Tabellenlinien je Seite
  const groups = new Map<string, typeof tableRows>();
  for (const t of tableRows) {
    const k = `${t.id}|${t.page}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(t);
  }
  for (const rows of groups.values()) {
    const tb = rows[0].ln.table!;
    const r = new Rng(mix(hashString(tb.id) ^ seed));
    const w = rule * 0.9;
    const x0 = tb.colX[0];
    const x1 = tb.colX[tb.colX.length - 1] + tb.colW[tb.colW.length - 1];
    // Trennlinie mitten in die Lücke zwischen Unterlängen dieser und Oberlängen der nächsten Zeile
    const gapY = (ln: VLine) => (pitch - ascentOf(ln.table!.scale) + descentOf(ln.table!.scale)) / 2;
    const top = Math.min(rows[0].baseline - rows[0].ln.a - pitch * 0.06, rows[0].baseline - pitch + gapY(rows[0].ln));
    // Unterkante jeder Tabellenzeile: unter ihrer letzten umbrochenen Zeile auf dieser Seite
    const bottoms = new Map<number, number>();
    for (const t of rows) {
      const y = t.baseline + Math.max(gapY(t.ln), t.ln.d * 0.7, pitch * 0.24);
      bottoms.set(t.ln.table!.row, Math.max(bottoms.get(t.ln.table!.row) ?? -Infinity, y));
    }
    const ys = [top, ...[...bottoms.keys()].sort((p1, p2) => p1 - p2).map((k) => bottoms.get(k)!)];
    const headerHere = bottoms.has(0);
    const strokes: Stroke[] = [];
    ys.forEach((y, k) => {
      strokes.push(wobblyLine(x0, y, x1, y + r.gauss() * 0.25 * nat, r, k === 1 && headerHere ? w * 1.15 : w, ink, nat));
    });
    const yb = ys[ys.length - 1];
    for (let c = 0; c <= tb.colX.length; c++) {
      const x = c < tb.colX.length ? tb.colX[c] : x1;
      strokes.push(wobblyLine(x, top, x + r.gauss() * 0.25 * nat, yb, r, w, ink, nat));
    }
    rows[rows.length - 1].placed.strokes.push(...strokes);
  }

  for (const p of pages) {
    while (p.lines.length && p.lines[p.lines.length - 1].words.length === 0 && p.lines[p.lines.length - 1].strokes.length === 0) p.lines.pop();
  }
  const nonEmpty = pages.filter((p, i) => i === 0 || p.lines.length > 0);
  nonEmpty.forEach((p, i) => (p.index = i));

  // Handschriftliche Seitenzahlen
  if (settings.pageNumbers !== 'none') {
    const H = paper.height;
    const bottomY = H - Math.max(5, Math.min(12, settings.pageMargins.bottom * 0.55)) * MM;
    const topY = 9 * MM + xh;
    nonEmpty.forEach((pg, i) => {
      const piece = makeWord(String(i + 1), `pn|${i}`, {}, 0.9, false, false);
      const y = settings.pageNumbers === 'top-right' ? topY : bottomY;
      const x =
        settings.pageNumbers === 'bottom-center' ? paper.width / 2 - piece.width / 2 : paper.textRight - safety - piece.width;
      const para = paraOf(`pn|${i}`);
      const lm = hand.line(`pn|${i}`, x, para);
      const word = placeWord(piece, x, y + lm.dy(x), lm, para);
      pg.lines.push({ baseline: y, words: [word], strokes: [], text: String(i + 1), top: y - piece.a, bottom: y + piece.d, decor: true });
    });
  }

  const amtQ = Math.round(irr * 0.85 * 20) / 20;
  const warpAmount = connected ? amtQ * 0.85 : amtQ;
  const glyphs: GlyphProvider = {
    key: (g) => (g.v ? `${g.f}|${g.glyphId}|${g.v}|${warpAmount}` : `${g.f}|${g.glyphId}`),
    outline: (g): GlyphOutline => {
      const font = fontsByKey.get(g.f)!;
      const base = font.outline(g.glyphId);
      if (!g.v) return base;
      const adv = base.bbox[2];
      return warpedOutline(`${g.f}|${g.glyphId}|${g.v}|${warpAmount}`, base, g.v, warpAmount, font.metrics.upem, font.metrics.xHeight, adv, connected && font === main, hashString(`${g.f}|${g.glyphId}`));
    },
    pen: (g) => {
      const font = fontsByKey.get(g.f)!;
      const paths = font.pen?.(g.glyphId);
      if (!paths?.length) return null;
      if (!g.v || warpAmount <= 0) return paths;
      const base = font.outline(g.glyphId);
      const T = warpTransform(base, g.v, warpAmount, font.metrics.upem, font.metrics.xHeight, base.bbox[2], connected && font === main, hashString(`${g.f}|${g.glyphId}`));
      return paths.map((p) => {
        const pts: number[] = [];
        for (let i = 0; i + 1 < p.pts.length; i += 2) pts.push(...T(p.pts[i], p.pts[i + 1]));
        return { pts, width: p.width };
      });
    },
  };

  return { fontKey: main.key, paper, pages: nonEmpty, glyphs, detected, mathErrors, texture: pen === 'bleistift' ? 'graphite' : undefined };

  // ---------- Platzierung ----------

  /** Wo eine Grafik ab Zeile `slot` liegt: oberer Rand der Zeichenfläche und erste freie Zeile danach. */
  function figurePlacement(ln: VLine, slot: number): { left: number; top: number; end: number } {
    const m = ln.figure!.m;
    const g = paper.grid?.step;
    const ref = slot < slots ? paper.baselines[slot] : paper.baselines[slots - 1] + (slot - slots + 1) * pitch;
    // oberste Datenlinie (y1) auf eine Kästchenlinie legen
    let yTop = ref - pitch + m.padTop;
    if (g && paper.grid) yTop = paper.grid.y0 + Math.ceil((yTop - paper.grid.y0) / g - 1e-6) * g;
    const bottom = yTop + m.h + m.padBottom;
    let end = slot;
    while ((end < slots ? paper.baselines[end] : paper.baselines[slots - 1] + (end - slots + 1) * pitch) < bottom + pitch * 0.35) end++;
    let xLeft = paper.textLeft + (textWidth - safety - (m.w + m.padLeft + m.padRight)) / 2 + m.padLeft;
    if (g && paper.grid) xLeft = paper.grid.x0 + Math.round((xLeft - paper.grid.x0) / g) * g;
    return { left: xLeft - m.padLeft, top: yTop - m.padTop, end };
  }

  function placeFigure(ln: VLine, fp: { left: number; top: number }): PlacedLine {
    const { spec, m } = ln.figure!;
    const r = new Rng(mix(hashString(ln.blockKey) ^ seed));
    const color = colorFor(r);
    const { strokes, labels } = drawFigure(spec, m, fp.left, fp.top, { width: rule * 0.85, color, nat, seed, xh }, ln.blockKey);
    const words: PlacedWord[] = [];
    labels.forEach((lb, k) => {
      if (!lb.text) return;
      const key = `${ln.blockKey}|lab${k}|${lb.text}`;
      const asTex = wordAsTex(lb.text);
      const piece = asTex ? makeMath(asTex, key, false, textWidth, false, lb.size)[0] : makeWord(lb.text, key, {}, lb.size, false, false);
      const x = lb.align === 'l' ? lb.x : lb.align === 'r' ? lb.x - piece.width : lb.x - piece.width / 2;
      const y = lb.middle ? lb.y + (xh * lb.size) / 2 : lb.y;
      const para = paraOf(key);
      const lm = hand.line(key, x, para);
      if (piece.kind === 'math') {
        const res = placeMath(piece, x, y, lm.tan(x), color, lm);
        words.push(res.word);
        strokes.push(...res.strokes);
      } else words.push(placeWord(piece, x, y + lm.dy(x) * 0.25, lm, para));
    });
    const top = fp.top;
    const bottom = fp.top + m.padTop + m.h + m.padBottom;
    return { baseline: bottom, words, strokes, text: ln.text, top, bottom };
  }

  function colorFor(r: Rng, extra = 0, custom?: RGB): RGB {
    const base = custom ?? ink;
    const l = Math.max(0, Math.min(0.75, baseLight + Math.abs(r.gauss()) * inkVar * 0.6 + extra));
    return base.map((c, k) => c + (paperTone[k] - c) * l) as RGB;
  }

  function placeLine(ln: VLine, baseline: number): PlacedLine {
    const r = new Rng(mix(hashString(`${ln.blockKey}|L${ln.lineNo}`) ^ seed));
    const para = paraOf(ln.blockKey);
    const xJ = ln.kind === 'table' ? 0 : Math.max(-0.4 * MM, Math.min(0.9 * MM, r.gauss() * 0.45 * MM)) * nat;
    const words: PlacedWord[] = [];
    const strokes: Stroke[] = [];
    let startX = ln.startX + xJ;
    if (settings.align !== 'left' && ln.kind === 'text' && !ln.marker && ln.pieces.length && ln.pieces.every((p) => p.x === undefined)) {
      // zentriert / rechtsbündig: freie Breite der Zeile verteilen
      const w = ln.pieces.reduce((acc, p) => acc + p.width + p.gap, 0);
      const free = paper.textRight - safety - startX - w;
      if (free > 0) startX += settings.align === 'center' ? free / 2 : free;
    }
    const lm = hand.line(`${ln.blockKey}|${ln.lineNo}`, startX, para);
    const tan = lm.tan(startX);
    const lineDy = lm.dy(startX);
    const yAt = (x: number) => baseline + lm.dy(x);
    let top = baseline - ln.a;
    let bottom = baseline + ln.d;
    if (ln.marker) {
      const mx = ln.markerX! + xJ;
      words.push(placeWord(ln.marker, mx, yAt(mx), lm, para));
    }
    let x = startX;
    const spans: { x0: number; x1: number; kind: 'u' | 'r'; y: number }[] = [];
    ln.pieces.forEach((p, idx) => {
      const px = p.x !== undefined ? p.x + xJ : x + p.gap;
      const y = yAt(px);
      if (p.kind === 'math') {
        const res = placeMath(p, px, y, lm.tan(px + p.width / 2), ln.mathResult ? ink : p.color, lm);
        words.push(res.word);
        strokes.push(...res.strokes);
        top = Math.min(top, y - p.a);
        bottom = Math.max(bottom, y + p.d);
      } else {
        // In Tabellen darf ein Wort durch die Größenschwankung nicht breiter als gemessen werden
        const pw = placeWord(p, px, y, lm, para, ln.kind === 'table' ? 1 : Infinity);
        words.push(pw);
        // im Fließtext mit der tatsächlich geschriebenen Breite weiter (keine Überlappung)
        if (p.x === undefined) {
          x = pw.x1;
          if (p.style.underline) spans.push({ x0: px, x1: pw.x1, kind: 'u', y });
          if (ln.result && !ln.mathResult && idx >= ln.resultFrom) spans.push({ x0: px, x1: pw.x1, kind: 'r', y });
          return;
        }
      }
      if (p.style.underline) spans.push({ x0: px, x1: px + p.width, kind: 'u', y });
      if (ln.result && !ln.mathResult && idx >= ln.resultFrom && !(p.kind === 'math' && p.box?.result)) spans.push({ x0: px, x1: px + p.width, kind: 'r', y });
      x = px + p.width;
    });
    // Unterstreichungen zusammenfassen
    const merged: typeof spans = [];
    for (const sp of spans) {
      const last = merged[merged.length - 1];
      if (last && last.kind === sp.kind && sp.x0 - last.x1 < spaceBase * 3) last.x1 = sp.x1;
      else merged.push({ ...sp });
    }
    const ulY = (y: number, deep: number) => y + Math.max(1.1 * MM * pitchFactor, deep * 0.55, descentOf(1) * 0.55);
    for (const sp of merged) {
      const deep = ln.pieces.filter((p) => p.kind === 'math').reduce((m, p) => Math.max(m, p.d), 0);
      const y0 = ulY(sp.y, deep);
      const ex = sp.x1 + 0.6 * MM;
      strokes.push(wobblyLine(sp.x0 - 0.5 * MM, y0, ex, y0 + (ex - sp.x0) * tan, r, rule, ink, nat));
      if (sp.kind === 'r' && settings.resultDoubleUnderline) {
        const g = Math.max(0.9 * MM, xh * 0.3);
        strokes.push(wobblyLine(sp.x0 - 0.3 * MM, y0 + g, ex + 0.3 * MM, y0 + g + (ex - sp.x0) * tan, r, rule, ink, nat));
      }
      bottom = Math.max(bottom, y0 + 2 * MM);
    }
    // Abgesetzte Ergebnisformel ohne \boxed: doppelt unterstreichen
    if (ln.result && ln.mathResult && ln.pieces.length === 1 && ln.pieces[0].kind === 'math' && !ln.pieces[0].box?.result && settings.resultDoubleUnderline) {
      const p = ln.pieces[0];
      const px = p.x !== undefined ? p.x : startX;
      const y0 = baseline + Math.max(p.d + 0.8 * MM, 1.2 * MM * pitchFactor);
      const g = Math.max(0.9 * MM, xh * 0.3);
      strokes.push(wobblyLine(px - 0.5 * MM, y0, px + p.width + 0.6 * MM, y0 + p.width * tan, r, rule, ink, nat));
      strokes.push(wobblyLine(px - 0.3 * MM, y0 + g, px + p.width + 0.9 * MM, y0 + g + p.width * tan, r, rule, ink, nat));
      bottom = Math.max(bottom, y0 + g + 1);
    }
    if (ln.heading && settings.headingUnderline && ln.pieces.length) {
      const x0 = startX - 0.6 * MM;
      const x1 = x + 0.8 * MM;
      const y0 = baseline + lineDy + Math.max(1.2 * MM * pitchFactor, descentOf(1) * 0.55);
      strokes.push(wobblyLine(x0, y0, x1, y0 + (x1 - x0) * tan, r, Math.max(0.5, rule), ln.pieces[0].color ?? ink, Math.max(0.25, nat)));
    }
    return { baseline, words, strokes, text: ln.text, top, bottom };
  }

  function placeWord(p: Piece, x: number, y: number, lm: LineModel, para: ParagraphModel, maxK = Infinity): PlacedWord {
    const r = new Rng(p.seed);
    const width = p.width;
    const xMid = x + width / 2;
    const sp = lm.speed(xMid);
    // Wort folgt der Grundlinienkurve; nur ein kleiner eigener Anteil
    const k = Math.min(maxK, (1 + r.gauss() * 0.025 * sizeVar + para.size * (0.5 + sizeVar) - sp * 0.01 * nat * tempo) * (1 - Math.max(0, speedF) * 0.02));
    const dy = r.gauss() * 0.1 * MM * wob * pitchFactor;
    const rot = Math.atan(lm.tan(xMid)) + r.gauss() * 0.5 * DEG * nat * tempo;
    const localSlant = slantT + para.slant + sp * 0.03 * nat * tempo + (p.style.italic ? Math.tan(9 * DEG) : 0);
    const wordLight = Math.abs(r.gauss()) * inkVar * 0.4 + Math.max(0, sp) * 0.035 * nat * tempo + pressLight;
    const base = mul(mul(mul(translate(x, y + dy), rotate(rot)), shear(localSlant)), scale(k, k));
    const glyphs: PlacedGlyph[] = [];
    const gr = new Rng(p.seed ^ 0xa5a5a5a5);
    const wn = wordNoise(p.seed);
    const shape = p.shape!;
    const n = shape.glyphs.length;
    // Zeichenabstände: mit den Nachbarn korreliert, in der Summe neutral (Zeilenumbruch bleibt gültig)
    const gaps: number[] = [];
    if (!connected && n > 1) {
      // glatte Verschiebung, an Wortanfang und -ende null: Wortbreite bleibt gleich
      for (let i = 0; i < n; i++) gaps.push(wn.gap(i * 0.9) * 0.02 * xh * (0.3 + nat) * tempo);
      const g0 = gaps[0];
      const g1 = gaps[n - 1];
      for (let i = 0; i < n; i++) gaps[i] -= g0 + ((g1 - g0) * i) / (n - 1);
    }
    let prevId = -1;
    let prevV: number | null = null;
    shape.glyphs.forEach((g, gi) => {
      const t = g.x / Math.max(1e-6, xh);
      let gx = g.x + (gaps[gi] ?? 0);
      let gy = g.y;
      let m: Matrix;
      const punct = /[.,;:!?'"„“”‚‘’]/.test(g.ch);
      const digit = /\d/.test(g.ch);
      const hb = hand.habit(g.ch);
      if (!connected || g.font !== main) {
        // Höhe: glatter Verlauf im Wort, kaum unabhängiges Zittern einzelner Zeichen
        gy += wn.dy(t) * 0.055 * xh * (0.3 + wob) + gr.gauss() * 0.004 * xh * wob + hb.dy * xh;
        if (punct) {
          gx += gr.gauss() * 0.22 * MM * nat;
          gy += gr.gauss() * 0.16 * MM * nat;
        }
        let jr = wn.rot(t) * 1.3 * DEG * irr + gr.gauss() * 0.1 * DEG * irr;
        let js = 1 + wn.size(t) * 0.035 * sizeVar + gr.gauss() * 0.004 * sizeVar;
        js *= hb.scale;
        let sh = hb.shear;
        if (digit) {
          // Ziffern: etwas größer, aufrechter und ruhiger als Buchstaben
          js *= 1.025;
          sh -= localSlant * 0.3;
          jr *= 0.6;
        }
        const cx = g.adv / 2;
        m = mul(base, mul(translate(gx + cx, gy), mul(rotate(jr), mul(shear(sh), mul(scale(js, js), translate(-cx, 0))))));
      } else {
        // Verbundene Schrift: Anschlüsse nicht aufbrechen – nur sanfte, korrelierte Höhenänderung
        const jsy = 1 + wn.size(t) * 0.02 * sizeVar + (hb.scale - 1) * 0.6;
        gy += wn.dy(t) * 0.02 * xh * wob;
        m = mul(base, mul(translate(gx, gy), scale(1, jsy)));
      }
      m = mul(m, scale(g.s, -g.s));
      const v = hand.variant(g.ch, gr, g.id === prevId ? prevV : null);
      prevId = g.id;
      prevV = v;
      const gxPage = x + gx;
      const pr = lm.pressure(gxPage);
      // Fett: mehr Druck – kräftiger und dunkler, im Verlauf des Wortes leicht schwankend
      const boldW = p.style.bold ? boldStroke * (0.9 + Math.max(-1, Math.min(1, pr)) * 0.18 * (0.4 + nat)) : 0;
      const sw = baseStroke + boldW + Math.max(0, 0.6 + pr * 0.45) * pressureWidth * (0.4 + nat * 0.6);
      const extra = wordLight - (p.style.bold ? 0.06 : 0) - pr * 0.025 * nat + (pen === 'bleistift' ? Math.abs(gr.gauss()) * 0.07 : 0) + (pen === 'fueller' ? (gi / Math.max(1, n)) * 0.07 * nat : 0);
      const glyph: PlacedGlyph = { f: g.font.key, glyphId: g.id, v, m, sw: Math.max(0, sw), color: colorFor(gr, extra, p.color) };
      if (nibWidth) {
        const w = nibWidth * (0.85 + Math.max(-0.5, Math.min(0.5, pr)) * 0.3) * k;
        glyph.nib = [Math.cos(nibAngle) * w, -Math.sin(nibAngle) * w];
      }
      glyphs.push(glyph);
    });
    return { glyphs, x0: x, x1: x + width * k, baseline: y, text: p.text };
  }

  function placeMath(p: Piece, x: number, y: number, tan: number, color?: RGB, lm?: LineModel): { word: PlacedWord; strokes: Stroke[] } {
    const r = new Rng(p.seed);
    const box = p.box!;
    const glyphs: PlacedGlyph[] = [];
    const strokes: Stroke[] = [];
    const sl = slantT * 0.6;
    const X = (bx: number, by: number) => x + bx - by * sl;
    const Y = (bx: number, by: number) => y + by + bx * tan;
    const wordLight = Math.abs(r.gauss()) * inkVar * 0.4 + pressLight;
    const wn = wordNoise(p.seed);
    let prevId = -1;
    let prevV: number | null = null;
    for (const it of box.items) {
      if (it.k === 'g') {
        const t = it.x / Math.max(1e-6, xh);
        const jx = r.gauss() * 0.008 * xh * 2 * nat;
        const jy = wn.dy(t) * 0.035 * xh * (0.3 + wob) + r.gauss() * 0.03 * MM * wob;
        const jr = wn.rot(t) * 0.8 * DEG * irr + r.gauss() * 0.35 * DEG * irr;
        const gm = mul(mul(translate(X(it.x, it.y) + jx, Y(it.x, it.y) + jy), mul(rotate(jr + Math.atan(tan)), shear(sl))), scale(it.s, -it.s));
        const v = hand.variant(`m${it.id}`, r, it.id === prevId ? prevV : null);
        prevId = it.id;
        prevV = v;
        const pr = lm ? lm.pressure(X(it.x, it.y)) : 0;
        const glyph: PlacedGlyph = {
          f: it.font.key, glyphId: it.id, v, m: gm,
          sw: baseStroke + (it.bold ? boldStroke : 0) + Math.max(0, 0.6 + pr * 0.45) * pressureWidth * (0.4 + nat * 0.6),
          color: colorFor(r, wordLight - pr * 0.02 * nat, color),
        };
        if (nibWidth) glyph.nib = [Math.cos(nibAngle) * nibWidth * 0.85, -Math.sin(nibAngle) * nibWidth * 0.85];
        glyphs.push(glyph);
      } else {
        const cmds: StrokeCmd[] = it.cmds.map((c) =>
          c.t === 'C'
            ? { t: 'C', x1: X(c.x1, c.y1), y1: Y(c.x1, c.y1), x2: X(c.x2, c.y2), y2: Y(c.x2, c.y2), x: X(c.x, c.y), y: Y(c.x, c.y) }
            : { t: c.t, x: X(c.x, c.y), y: Y(c.x, c.y) },
        );
        strokes.push({ cmds, width: it.w + baseStroke * 0.8 + pressureWidth * 0.5, color: colorFor(r, wordLight, color) });
      }
    }
    return { word: { glyphs, x0: x, x1: x + box.w, baseline: y, text: p.text }, strokes };
  }
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

/** Leicht unruhige, gezogene Linie. */
function wobblyLine(x0: number, y0: number, x1: number, y1: number, r: Rng, width: number, color: RGB, nat: number): Stroke {
  const j = () => r.gauss() * 0.22 * MM * Math.max(0.25, nat);
  const w = (x1 - x0) / 3;
  const h = (y1 - y0) / 3;
  return {
    cmds: [
      { t: 'M', x: x0, y: y0 + j() * 0.5 },
      { t: 'C', x1: x0 + w, y1: y0 + h + j(), x2: x0 + 2 * w, y2: y0 + 2 * h + j(), x: x1, y: y1 + j() * 0.5 },
    ],
    width,
    color,
  };
}

/** Teilt ein überlanges Wort so, dass jedes Stück (mit Trennstrich) passt. */
function splitLongWord(word: string, firstWidth: number, fullWidth: number, measure: (t: string) => number): string[] {
  const chars = Array.from(word);
  const out: string[] = [];
  let start = 0;
  let limit = firstWidth;
  while (start < chars.length) {
    const rest = chars.slice(start).join('');
    if (measure(rest) <= limit) {
      out.push(rest);
      break;
    }
    let lo = 1;
    let hi = chars.length - start - 1;
    let best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (measure(chars.slice(start, start + mid).join('') + '-') <= limit) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    out.push(chars.slice(start, start + best).join('') + '-');
    start += best;
    limit = fullWidth;
  }
  return out;
}
