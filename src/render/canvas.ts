import type { DocumentLayout, PathCmd, RGB, Stroke } from '../engine/types';

const pathCache = new Map<string, Path2D>();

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

export const css = (c: RGB) => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;

export interface DrawOptions {
  /** 'paper' = Papier mit Linien, 'white' = weiß ohne Linien, 'transparent' = nur Handschrift */
  background?: 'paper' | 'white' | 'transparent';
  /** Ausschnitt in pt (Seitenkoordinaten); Standard: ganze Seite */
  clip?: { x: number; y: number; w: number; h: number };
  /** Für Streifen-Rendering: senkrechter Versatz in Pixeln */
  offsetY?: number;
  /** Bildschirmvorschau: transparentes Papier mit Schachbrett andeuten */
  checker?: boolean;
}

function strokePath(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.beginPath();
  for (const c of s.cmds) {
    if (c.t === 'M') ctx.moveTo(c.x, c.y);
    else if (c.t === 'L') ctx.lineTo(c.x, c.y);
    else ctx.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
  }
}

/**
 * Zeichnet eine Seite. `k` = Pixel pro pt. Es werden exakt die Matrizen aus dem
 * Layout verwendet, die auch der PDF-Export benutzt.
 */
export function drawPage(ctx: CanvasRenderingContext2D, layout: DocumentLayout, pageIndex: number, k: number, opts: DrawOptions = {}) {
  const { paper } = layout;
  const bg = opts.background ?? 'paper';
  const ox = opts.clip ? -opts.clip.x * k : 0;
  const oy = (opts.clip ? -opts.clip.y * k : 0) - (opts.offsetY ?? 0);
  const T = (a: number, b: number, c: number, d: number, e: number, f: number) => ctx.setTransform(a, b, c, d, e + ox, f + oy);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (bg === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  } else if (bg === 'paper') {
    if (paper.background) {
      ctx.fillStyle = css(paper.background);
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    } else if (opts.checker) {
      const sz = 12;
      for (let y = 0; y < ctx.canvas.height; y += sz)
        for (let x = 0; x < ctx.canvas.width; x += sz) {
          ctx.fillStyle = ((x + y) / sz) % 2 ? '#eeeeee' : '#ffffff';
          ctx.fillRect(x, y, sz, sz);
        }
    }
    T(k, 0, 0, k, 0, 0);
    for (const c of paper.circles) {
      ctx.fillStyle = css(c.color);
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of paper.rules) {
      ctx.strokeStyle = css(r.color);
      ctx.lineWidth = r.round ? r.width : Math.max(r.width, 0.6 / k);
      ctx.lineCap = r.round ? 'round' : 'butt';
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.round ? r.x2 + 0.001 : r.x2, r.y2);
      ctx.stroke();
    }
  }
  const page = layout.pages[pageIndex];
  if (page) {
    ctx.lineJoin = 'round';
    for (const line of page.lines) {
      for (const w of line.words) {
        for (const g of w.glyphs) {
          const m = g.m;
          T(k * m[0], k * m[1], k * m[2], k * m[3], k * m[4], k * m[5]);
          const key = layout.glyphs.key(g);
          let p = pathCache.get(key);
          if (!p) {
            p = toPath2D(layout.glyphs.outline(g).cmds);
            if (pathCache.size > 20000) pathCache.clear();
            pathCache.set(key, p);
          }
          const col = css(g.color);
          ctx.fillStyle = col;
          ctx.fill(p);
          if (g.sw > 0) {
            // Strichstärke in Glyphen-Einheiten (gleich wie im PDF)
            const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
            ctx.lineWidth = g.sw / sc;
            ctx.strokeStyle = col;
            ctx.stroke(p);
          }
        }
      }
      T(k, 0, 0, k, 0, 0);
      ctx.lineCap = 'round';
      for (const s of line.strokes) {
        ctx.strokeStyle = css(s.color);
        ctx.lineWidth = s.width;
        strokePath(ctx, s);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** Begrenzungsrechteck der Handschrift einer Seite in pt (für Zuschnitt). */
export function inkBounds(layout: DocumentLayout, pageIndex: number): { x: number; y: number; w: number; h: number } | null {
  const page = layout.pages[pageIndex];
  if (!page) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const acc = (x: number, y: number) => {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const line of page.lines) {
    for (const w of line.words)
      for (const g of w.glyphs) {
        const b = layout.glyphs.outline(g).bbox;
        if (b[0] > b[2]) continue;
        const m = g.m;
        for (const [px, py] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) acc(m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]);
      }
    for (const s of line.strokes)
      for (const c of s.cmds) {
        acc(c.x - s.width, c.y - s.width);
        acc(c.x + s.width, c.y + s.width);
      }
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
