// Kleine Vorschauen (Schriftgalerie, Formeleditor): Layout zeichnen und auf den
// beschriebenen Bereich zuschneiden.

import type { DocumentLayout } from '../engine/types';
import { drawPage, inkBounds } from './canvas';

export function drawSnippet(
  canvas: HTMLCanvasElement,
  layout: DocumentLayout,
  opts: { align?: 'left' | 'center'; maxScale?: number; pad?: number } = {},
): boolean {
  const cssW = canvas.clientWidth || 260;
  const cssH = canvas.clientHeight || 40;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const b = inkBounds(layout, 0);
  if (!b) return false;
  const pad = (opts.pad ?? 4) * dpr;
  let k = Math.min((canvas.width - 2 * pad) / b.w, (canvas.height - 2 * pad) / b.h);
  if (opts.maxScale) k = Math.min(k, opts.maxScale * dpr);
  const w = b.w * k;
  const h = b.h * k;
  const x0 = opts.align === 'center' ? (canvas.width - w) / 2 : pad;
  const y0 = (canvas.height - h) / 2;
  // clip in pt so verschieben, dass der Bereich bei (x0, y0) liegt
  drawPage(ctx, layout, 0, k, { background: 'transparent', clip: { x: b.x - x0 / k, y: b.y - y0 / k, w: canvas.width / k, h: canvas.height / k } });
  return true;
}

/** Maßstab, mit dem ein Layout in eine Fläche passt (größer = besser lesbar). */
export function snippetScale(layout: DocumentLayout, cssW: number, cssH: number, pad = 2): number {
  const b = inkBounds(layout, 0);
  if (!b || b.w <= 0 || b.h <= 0) return 0;
  return Math.min((cssW - 2 * pad) / b.w, (cssH - 2 * pad) / b.h);
}
