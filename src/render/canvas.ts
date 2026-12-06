import type { HandFont, PathCmd } from '../engine/hb';
import type { DocumentLayout } from '../engine/types';

const pathCache = new WeakMap<HandFont, Map<number, Path2D>>();

function toPath2D(cmds: PathCmd[]): Path2D {
  const p = new Path2D();
  for (const c of cmds) {
    switch (c.t) {
      case 'M': p.moveTo(c.v[0], c.v[1]); break;
      case 'L': p.lineTo(c.v[0], c.v[1]); break;
      case 'Q': p.quadraticCurveTo(c.v[0], c.v[1], c.v[2], c.v[3]); break;
      case 'C': p.bezierCurveTo(c.v[0], c.v[1], c.v[2], c.v[3], c.v[4], c.v[5]); break;
      case 'Z': p.closePath(); break;
    }
  }
  return p;
}

function glyphPath(font: HandFont, id: number): Path2D {
  let m = pathCache.get(font);
  if (!m) {
    m = new Map();
    pathCache.set(font, m);
  }
  let p = m.get(id);
  if (!p) {
    p = toPath2D(font.outline(id).cmds);
    m.set(id, p);
  }
  return p;
}

const css = (c: [number, number, number]) =>
  `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;

/**
 * Zeichnet eine Seite. `k` = Pixel pro pt. Es werden exakt die Matrizen aus dem
 * Layout verwendet, die auch der PDF-Export benutzt.
 */
export function drawPage(
  ctx: CanvasRenderingContext2D,
  layout: DocumentLayout,
  pageIndex: number,
  font: HandFont,
  k: number,
  opts: { paper?: boolean } = {},
) {
  const { paper } = layout;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (opts.paper !== false) {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.lineCap = 'butt';
    for (const r of paper.rules) {
      ctx.strokeStyle = css(r.color);
      ctx.lineWidth = Math.max(r.width, 0.6 / k);
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();
    }
  }
  const page = layout.pages[pageIndex];
  if (page) {
    for (const line of page.lines) {
      for (const w of line.words) {
        ctx.fillStyle = css(w.color);
        for (const g of w.glyphs) {
          const m = g.m;
          ctx.setTransform(k * m[0], k * m[1], k * m[2], k * m[3], k * m[4], k * m[5]);
          ctx.fill(glyphPath(font, g.glyphId));
        }
      }
      for (const s of line.strokes) {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.strokeStyle = css(s.color);
        ctx.lineWidth = s.width;
        ctx.lineCap = 'round';
        const p = s.pts;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
