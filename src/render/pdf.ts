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
  lineTo,
  LineCapStyle,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  setFillingRgbColor,
  setLineCap,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
} from 'pdf-lib';
import type { HandFont } from '../engine/hb';
import type { DocumentLayout, Matrix } from '../engine/types';

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r7 = (n: number) => Math.round(n * 1e7) / 1e7;

/** Glyphenumriss als PDF-Pfad in Schrifteinheiten (Quadratkurven exakt als kubische). */
function glyphOps(font: HandFont, id: number): PDFOperator[] {
  const ops: PDFOperator[] = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  for (const c of font.outline(id).cmds) {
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
  ops.push(fill());
  return ops;
}

export interface PdfOptions {
  title?: string;
}

/** Erzeugt eine echte mehrseitige A4-PDF aus demselben Layout wie die Vorschau. */
export async function buildPdf(layout: DocumentLayout, font: HandFont, opts: PdfOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(opts.title || 'Schreibblatt');
  doc.setCreator('Schreibblatt');
  doc.setProducer('Schreibblatt (pdf-lib)');
  doc.setLanguage('de-DE');
  const ctx = doc.context;
  const glyphRefs = new Map<number, PDFRef>();
  const { width: W, height: H } = layout.paper;

  const glyphRef = (id: number): PDFRef => {
    let ref = glyphRefs.get(id);
    if (!ref) {
      const [x0, y0, x1, y1] = font.outline(id).bbox;
      const form = ctx.formXObject(glyphOps(font, id), {
        BBox: [Math.floor(x0) - 2, Math.floor(y0) - 2, Math.ceil(x1) + 2, Math.ceil(y1) + 2],
      });
      ref = ctx.register(form);
      glyphRefs.set(id, ref);
    }
    return ref;
  };

  // Seitenkoordinaten (y nach unten) → PDF (y nach oben)
  const toPdf = (m: Matrix): Matrix => [m[0], -m[1], m[2], -m[3], m[4], H - m[5]];

  for (const p of layout.pages) {
    const page = doc.addPage([W, H]);
    const names = new Map<number, PDFName>();
    const nameFor = (id: number) => {
      let n = names.get(id);
      if (!n) {
        n = page.node.newXObject(`G${id}_`, glyphRef(id));
        names.set(id, n);
      }
      return n;
    };
    const ops: PDFOperator[] = [];
    // Papier
    for (const r of layout.paper.rules) {
      ops.push(
        setStrokingRgbColor(r.color[0], r.color[1], r.color[2]),
        setLineWidth(r.width),
        moveTo(r4(r.x1), r4(H - r.y1)),
        lineTo(r4(r.x2), r4(H - r.y2)),
        stroke(),
      );
    }
    // Schrift
    for (const line of p.lines) {
      for (const w of line.words) {
        ops.push(setFillingRgbColor(r4(w.color[0]), r4(w.color[1]), r4(w.color[2])));
        for (const g of w.glyphs) {
          const m = toPdf(g.m);
          ops.push(
            pushGraphicsState(),
            concatTransformationMatrix(r7(m[0]), r7(m[1]), r7(m[2]), r7(m[3]), r4(m[4]), r4(m[5])),
            drawObject(nameFor(g.glyphId)),
            popGraphicsState(),
          );
        }
      }
      for (const s of line.strokes) {
        const q = s.pts;
        ops.push(
          setStrokingRgbColor(s.color[0], s.color[1], s.color[2]),
          setLineWidth(r4(s.width)),
          setLineCap(LineCapStyle.Round),
          moveTo(r4(q[0]), r4(H - q[1])),
          appendBezierCurve(r4(q[2]), r4(H - q[3]), r4(q[4]), r4(H - q[5]), r4(q[6]), r4(H - q[7])),
          stroke(),
        );
      }
    }
    page.pushOperators(...ops);
  }
  return doc.save({ useObjectStreams: true });
}
