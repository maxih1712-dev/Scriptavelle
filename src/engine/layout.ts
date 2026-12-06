import type { HandFont, ShapedRun } from './hb';
import { parseText, type Block } from './parse';
import { buildPaper, MM } from './paper';
import { hashString, mix, Rng } from './rng';
import type {
  DocumentLayout,
  Matrix,
  PageLayout,
  PlacedGlyph,
  PlacedLine,
  PlacedWord,
  Settings,
  Stroke,
} from './types';

export interface FontProfile {
  /** Faktor auf die Leerzeichenbreite der Schrift. */
  wordSpacing: number;
  /** Verbundene Schreibschrift: Buchstaben eines Wortes bleiben zusammen. */
  connected: boolean;
  /** Feinkorrektur der Größe. */
  sizeAdjust: number;
}

export const DEFAULT_PROFILE: FontProfile = { wordSpacing: 1, connected: true, sizeAdjust: 1 };

export const INK: Record<Settings['ink'], [number, number, number]> = {
  blue: [0.1, 0.2, 0.6],
  black: [0.09, 0.09, 0.11],
};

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

/** Ein Wortstück vor der Platzierung. */
interface Piece {
  text: string;
  run: ShapedRun;
  /** Breite in pt inklusive Größenvariation. */
  width: number;
  /** Abstand vor diesem Wort in pt (0 am Zeilenanfang). */
  gap: number;
  sizeJitter: number;
  dy: number;
  rot: number;
  ink: number;
  seed: number;
}

interface VisualLine {
  blockKey: string;
  lineNo: number;
  pieces: Piece[];
  startX: number;
  heading: boolean;
  blank: boolean;
  /** Folgezeile gehört zum selben Block (für Überschriften am Seitenende). */
  keepWithNext: boolean;
  text: string;
  /** Aufzählungszeichen/Nummer der ersten Zeile eines Listenpunkts. */
  marker?: { piece: Piece; x: number };
}

export function fontUnitScale(font: HandFont, settings: Settings, profile: FontProfile, pitch: number): number {
  const m = font.metrics;
  const mid = 0.5 * (m.xHeight + m.ascender);
  const target = 0.46 * pitch * (settings.sizePct / 100) * profile.sizeAdjust;
  return target / mid;
}

export function layoutDocument(
  rawText: string,
  settings: Settings,
  font: HandFont,
  profile: FontProfile = DEFAULT_PROFILE,
): DocumentLayout {
  const paper = buildPaper(settings.paper, settings.lineSpacing, settings.margin);
  const blocks = parseText(rawText);
  const s = fontUnitScale(font, settings, profile, paper.pitch);
  const v = Math.max(0, Math.min(1, settings.variation / 100));
  const pitchFactor = paper.pitch / (8 * MM);
  const seed = mix((settings.seed >>> 0) ^ 0x51ed270b);
  const spaceBase = font.metrics.space * s * profile.wordSpacing * (settings.wordSpacing === 'wide' ? 1.7 : 1);
  const xHeightPt = font.metrics.xHeight * s;
  const indentStep = 6 * MM;
  const safety = 1 * MM;

  const makePiece = (text: string, key: string, first: boolean): Piece => {
    const pSeed = mix(hashString(key) ^ seed);
    const r = new Rng(pSeed);
    const sizeJitter = 1 + r.gauss() * 0.022 * v;
    const gapJ = 1 + r.gauss() * 0.22 * v;
    const dy = r.gauss() * 0.22 * MM * v * pitchFactor;
    const rot = r.gauss() * 0.55 * DEG * v;
    const ink = Math.abs(r.gauss()) * 0.07 * v;
    const run = font.shape(text);
    return {
      text,
      run,
      width: run.advance * s * sizeJitter,
      gap: first ? 0 : Math.max(spaceBase * 0.55, spaceBase * gapJ),
      sizeJitter,
      dy,
      rot,
      ink,
      seed: pSeed,
    };
  };

  /** Teilt ein überlanges Wort so, dass jedes Stück (mit Trennstrich) passt. */
  const splitLongWord = (word: string, firstWidth: number, fullWidth: number): string[] => {
    const chars = Array.from(word);
    const out: string[] = [];
    let start = 0;
    let limit = firstWidth;
    while (start < chars.length) {
      const rest = chars.slice(start).join('');
      if (font.shape(rest).advance * s * 1.05 <= limit) {
        out.push(rest);
        break;
      }
      let lo = 1;
      let hi = chars.length - start - 1;
      let best = 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const w = font.shape(chars.slice(start, start + mid).join('') + '-').advance * s * 1.05;
        if (w <= limit) {
          best = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      out.push(chars.slice(start, start + best).join('') + '-');
      start += best;
      limit = fullWidth;
    }
    return out;
  };

  const lines: VisualLine[] = [];
  const wrapBlock = (b: Block) => {
    if (b.kind === 'blank') {
      lines.push({ blockKey: b.key, lineNo: 0, pieces: [], startX: paper.textLeft, heading: false, blank: true, keepWithNext: false, text: '' });
      return;
    }
    const baseX = paper.textLeft + b.indent * indentStep;
    let contentX = baseX;
    let markerPiece: Piece | null = null;
    if (b.marker) {
      const m = b.marker === '•' && !font.has('•') ? '–' : b.marker;
      markerPiece = makePiece(m, `${b.key}|marker`, true);
      const minOffset = 5.5 * MM;
      contentX = baseX + Math.max(minOffset, markerPiece.width + spaceBase * 1.1);
    }
    const fullWidth = paper.textRight - contentX - safety;
    const words = b.text.split(' ').filter(Boolean);
    let cur: Piece[] = [];
    let curW = 0;
    let lineNo = 0;
    const flush = (last: boolean) => {
      lines.push({
        blockKey: b.key,
        lineNo,
        pieces: cur,
        startX: contentX,
        heading: b.heading,
        blank: false,
        keepWithNext: !last,
        text: cur.map((p) => p.text).join(' '),
        marker: lineNo === 0 && markerPiece ? { piece: markerPiece, x: baseX } : undefined,
      });
      lineNo++;
      cur = [];
      curW = 0;
    };
    words.forEach((word, wi) => {
      const key = `${b.key}|${wi}|${word}`;
      let p = makePiece(word, key, cur.length === 0);
      if (cur.length && curW + p.gap + p.width > fullWidth) {
        // Passt nicht mehr in die Zeile.
        const remaining = fullWidth - curW - p.gap;
        if (p.width > fullWidth && remaining > fullWidth * 0.3) {
          // Überlanges Wort: Rest der Zeile auffüllen.
        } else {
          flush(false);
          p = makePiece(word, key, true);
        }
      }
      if (p.width > fullWidth - (cur.length ? curW + p.gap : 0)) {
        const firstLimit = cur.length ? fullWidth - curW - p.gap : fullWidth;
        const parts = splitLongWord(word, firstLimit, fullWidth);
        parts.forEach((part, pi) => {
          const pk = `${key}|part${pi}`;
          const pp = makePiece(part, pk, cur.length === 0);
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

  // Seitenaufteilung
  const pages: PageLayout[] = [];
  let page: PageLayout = { index: 0, lines: [] };
  let slot = 0;
  const slots = paper.baselines.length;
  const newPage = () => {
    pages.push(page);
    page = { index: pages.length, lines: [] };
    slot = 0;
  };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (slot >= slots) newPage();
    if (ln.blank && slot === 0 && page.index > 0) continue; // keine Leerzeile oben auf neuer Seite
    if (ln.heading && ln.lineNo === 0 && slot >= slots - 1 && i < lines.length - 1 && slot > 0) {
      newPage(); // Überschrift nicht allein am Seitenende
    }
    if (ln.blank) {
      page.lines.push({ baseline: paper.baselines[slot], words: [], strokes: [], text: '' });
      slot++;
      continue;
    }
    page.lines.push(placeLine(ln, paper.baselines[slot]));
    slot++;
  }
  pages.push(page);

  // Leerzeilen am Seitenende entfernen (keine sichtbare Wirkung, aber saubere Daten)
  for (const p of pages) {
    while (p.lines.length && p.lines[p.lines.length - 1].words.length === 0) p.lines.pop();
  }
  const nonEmpty = pages.filter((p, i) => i === 0 || p.lines.length > 0);
  nonEmpty.forEach((p, i) => (p.index = i));

  return { fontKey: font.key, paper, pages: nonEmpty };

  function placeLine(ln: VisualLine, baseline: number): PlacedLine {
    const r = new Rng(mix(hashString(`${ln.blockKey}|L${ln.lineNo}`) ^ seed));
    const slope = r.gauss() * 0.1 * DEG * v;
    const lineDy = r.gauss() * 0.12 * MM * v * pitchFactor;
    const xJ = Math.max(-0.3 * MM, Math.min(0.6 * MM, r.gauss() * 0.35 * MM)) * v;
    const words: PlacedWord[] = [];
    const strokes: Stroke[] = [];
    const startX = ln.startX + xJ;
    const tan = Math.tan(slope);
    const marker = ln.marker;
    if (marker) {
      words.push(placeWord(marker.piece, marker.x + xJ, baseline + lineDy + (marker.x - startX) * tan));
    }
    let x = startX;
    for (const p of ln.pieces) {
      x += p.gap;
      words.push(placeWord(p, x, baseline + lineDy + (x - startX) * tan));
      x += p.width;
    }
    if (ln.heading && ln.pieces.length) {
      const x0 = startX - 0.6 * MM;
      const x1 = x + 0.8 * MM;
      const y = baseline + Math.max(1.2 * MM, -font.metrics.descender * s * 0.55);
      const w = (x1 - x0) / 3;
      const j = () => r.gauss() * 0.25 * MM * Math.max(0.25, v);
      const yEnd = y + (x1 - x0) * tan + j();
      strokes.push({
        pts: [x0, y + j(), x0 + w, y + j() + w * tan, x0 + 2 * w, y + j() + 2 * w * tan, x1, yEnd],
        width: Math.max(0.5, xHeightPt * 0.085),
        color: INK[settings.ink],
      });
    }
    return { baseline, words, strokes, text: ln.text };
  }

  function placeWord(p: Piece, x: number, y: number): PlacedWord {
    const k = s * p.sizeJitter;
    const base = mul(mul(translate(x, y + p.dy), rotate(p.rot)), scale(k, -k));
    const glyphs: PlacedGlyph[] = [];
    const gr = new Rng(p.seed ^ 0xa5a5a5a5);
    for (const g of p.run.glyphs) {
      let m = mul(base, translate(g.x, g.y));
      if (!profile.connected && v > 0) {
        const jy = (gr.gauss() * 0.09 * MM * v) / k;
        const jr = gr.gauss() * 1.6 * DEG * v;
        const js = 1 + gr.gauss() * 0.025 * v;
        m = mul(m, mul(translate(0, jy), mul(rotate(jr), scale(js, js))));
      }
      glyphs.push({ glyphId: g.id, m });
    }
    const baseInk = INK[settings.ink];
    const color = baseInk.map((c) => c + (1 - c) * p.ink) as [number, number, number];
    return { glyphs, color, x0: x, x1: x + p.width, baseline: y, text: p.text };
  }
}
