import { nibSteps } from './canvas';
import {
  PDFDocument,
  PDFName,
  type PDFOperator,
  type PDFRef,
  appendBezierCurve,
  closePath,
  concatTransformationMatrix,
  drawObject,
  fill,
  fillAndStroke,
  lineTo,
  LineCapStyle,
  LineJoinStyle,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setFillingRgbColor,
  setLineCap,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
} from 'pdf-lib';
import type { DocumentLayout, GlyphOutline, Matrix, PlacedGlyph } from '../engine/types';

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r7 = (n: number) => Math.round(n * 1e7) / 1e7;

/** Glyphenumriss als PDF-Pfad (Quadratkurven exakt als kubische). */
function glyphOps(o: GlyphOutline, withStroke: boolean): PDFOperator[] {
  const ops: PDFOperator[] = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  for (const c of o.cmds) {
    switch (c.t) {
      case 'M':
        [cx, cy] = c.v; sx = cx; sy = cy;
        ops.push(moveTo(r2(cx), r2(cy)));
        break;
      case 'L':
        [cx, cy] = c.v;
        ops.push(lineTo(r2(cx), r2(cy)));
        break;
      case 'Q': {
        const [qx, qy, x, y] = c.v;
        const c1x = cx + (2 / 3) * (qx - cx), c1y = cy + (2 / 3) * (qy - cy);
        const c2x = x + (2 / 3) * (qx - x), c2y = y + (2 / 3) * (qy - y);
        ops.push(appendBezierCurve(r2(c1x), r2(c1y), r2(c2x), r2(c2y), r2(x), r2(y)));
        cx = x; cy = y;
        break;
      }
      case 'C': {
        const v = c.v;
        ops.push(appendBezierCurve(r2(v[0]), r2(v[1]), r2(v[2]), r2(v[3]), r2(v[4]), r2(v[5])));
        cx = v[4]; cy = v[5];
        break;
      }
      case 'Z':
        ops.push(closePath());
        cx = sx; cy = sy;
        break;
    }
  }
  ops.push(withStroke ? fillAndStroke() : fill());
  return ops;
}

export interface PdfOptions {
  title?: string;
  /** Seitenindizes (0-basiert); Standard: alle */
  pages?: number[];
  /** Hintergrund: Papier (Standard), weiß ohne Linien, transparent */
  background?: 'paper' | 'white' | 'transparent';
  /** Druckoptimiert: weißer Untergrund (spart Tinte), Papierlinien kräftiger, damit sie im Druck sichtbar bleiben. */
  print?: boolean;
}

/** Erzeugt eine echte, vektorbasierte PDF aus demselben Layout wie die Vorschau. */
export async function buildPdf(layout: DocumentLayout, opts: PdfOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(opts.title || 'Schreibblatt');
  doc.setCreator('Schreibblatt');
  doc.setProducer('Schreibblatt (pdf-lib)');
  doc.setLanguage('de-DE');
  const ctx = doc.context;
  const refs = new Map<string, PDFRef>();
  const { width: W, height: H } = layout.paper;
  const bg = opts.background ?? 'paper';

  const glyphRef = (g: PlacedGlyph): [PDFRef, string] => {
    const withStroke = g.sw > 0;
    const key = `${layout.glyphs.key(g)}|${withStroke ? 's' : 'f'}`;
    let ref = refs.get(key);
    if (!ref) {
      const o = layout.glyphs.outline(g);
      const [x0, y0, x1, y1] = o.bbox;
      const pad = 2 + (withStroke ? 200 : 0);
      const form = ctx.formXObject(glyphOps(o, withStroke), {
        BBox: [Math.floor(x0) - pad, Math.floor(y0) - pad, Math.ceil(x1) + pad, Math.ceil(y1) + pad],
      });
      ref = ctx.register(form);
      refs.set(key, ref);
    }
    return [ref, key];
  };

  // Seitenkoordinaten (y nach unten) → PDF (y nach oben)
  const toPdf = (m: Matrix): Matrix => [m[0], -m[1], m[2], -m[3], m[4], H - m[5]];
  const indices = opts.pages ?? layout.pages.map((_, i) => i);

  for (const pi of indices) {
    const p = layout.pages[pi];
    if (!p) continue;
    const page = doc.addPage([W, H]);
    const names = new Map<string, PDFName>();
    let counter = 0;
    const nameFor = (g: PlacedGlyph) => {
      const [ref, key] = glyphRef(g);
      let n = names.get(key);
      if (!n) {
        n = page.node.newXObject(`G${counter++}_`, ref);
        names.set(key, n);
      }
      return n;
    };
    const ops: PDFOperator[] = [];
    const lineCol = (c: number[]) => (opts.print ? c.map((v) => r4(v * 0.72)) : c);
    if (!opts.print && (bg === 'white' || (bg === 'paper' && layout.paper.background))) {
      const c = bg === 'white' ? [1, 1, 1] : layout.paper.background!;
      if (!(c[0] === 1 && c[1] === 1 && c[2] === 1)) ops.push(setFillingRgbColor(c[0], c[1], c[2]), rectangle(0, 0, W, H), fill());
    }
    if (bg === 'paper') {
      for (const c of layout.paper.circles) {
        // Kreis aus vier Bézierkurven
        const k = 0.5523 * c.r;
        const cx = c.cx, cy = H - c.cy, r = c.r;
        ops.push(
          setFillingRgbColor(c.color[0], c.color[1], c.color[2]),
          moveTo(r4(cx + r), r4(cy)),
          appendBezierCurve(r4(cx + r), r4(cy + k), r4(cx + k), r4(cy + r), r4(cx), r4(cy + r)),
          appendBezierCurve(r4(cx - k), r4(cy + r), r4(cx - r), r4(cy + k), r4(cx - r), r4(cy)),
          appendBezierCurve(r4(cx - r), r4(cy - k), r4(cx - k), r4(cy - r), r4(cx), r4(cy - r)),
          appendBezierCurve(r4(cx + k), r4(cy - r), r4(cx + r), r4(cy - k), r4(cx + r), r4(cy)),
          fill(),
        );
      }
      let lastRound: boolean | null = null;
      for (const r of layout.paper.rules) {
        if (lastRound !== !!r.round) {
          ops.push(setLineCap(r.round ? LineCapStyle.Round : LineCapStyle.Butt));
          lastRound = !!r.round;
        }
        ops.push(
          setStrokingRgbColor(lineCol(r.color)[0], lineCol(r.color)[1], lineCol(r.color)[2]),
          setLineWidth(r4(opts.print ? Math.max(r.width, 0.5) : r.width)),
          moveTo(r4(r.x1), r4(H - r.y1)),
          lineTo(r4(r.round ? r.x2 + 0.001 : r.x2), r4(H - r.y2)),
          stroke(),
        );
      }
    }
    ops.push(setLineJoin(LineJoinStyle.Round));
    for (const line of p.lines) {
      for (const w of line.words) {
        for (const g of w.glyphs) {
          const m = toPdf(g.m);
          ops.push(setFillingRgbColor(r4(g.color[0]), r4(g.color[1]), r4(g.color[2])));
          if (g.sw > 0) {
            const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
            ops.push(setStrokingRgbColor(r4(g.color[0]), r4(g.color[1]), r4(g.color[2])), setLineWidth(r4(g.sw / sc)));
          }
          for (const t of nibSteps(g.nib)) {
            const ex = t ? g.nib![0] * t : 0;
            const ey = t ? -g.nib![1] * t : 0;
            ops.push(
              pushGraphicsState(),
              concatTransformationMatrix(r7(m[0]), r7(m[1]), r7(m[2]), r7(m[3]), r4(m[4] + ex), r4(m[5] + ey)),
              drawObject(nameFor(g)),
              popGraphicsState(),
            );
          }
        }
      }
      if (line.strokes.length) ops.push(setLineCap(LineCapStyle.Round));
      for (const s of line.strokes) {
        if (s.fill) ops.push(setFillingRgbColor(r4(s.color[0]), r4(s.color[1]), r4(s.color[2])));
        else ops.push(setStrokingRgbColor(r4(s.color[0]), r4(s.color[1]), r4(s.color[2])), setLineWidth(r4(s.width)));
        for (const c of s.cmds) {
          if (c.t === 'M') ops.push(moveTo(r4(c.x), r4(H - c.y)));
          else if (c.t === 'L') ops.push(lineTo(r4(c.x), r4(H - c.y)));
          else ops.push(appendBezierCurve(r4(c.x1), r4(H - c.y1), r4(c.x2), r4(H - c.y2), r4(c.x), r4(H - c.y)));
        }
        ops.push(s.fill ? fill() : stroke());
      }
    }
    page.pushOperators(...ops);
  }
  return doc.save({ useObjectStreams: true });
}
