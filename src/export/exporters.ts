// Erzeugt Exportdateien (PDF, PNG, JPG, ZIP) aus einem fertigen Layout.

import type { DocumentLayout } from '../engine/types';
import { buildPdf } from '../render/pdf';
import { buildSvg } from '../render/svg';
import { renderJpg, renderPng, zipFiles, type Background, type RasterOptions } from './raster';
import { safeFileName } from './deliver';

/** „1-3, 5“ → [0, 1, 2, 4] (0-basiert, nur gültige Seiten). */
export function parsePageList(input: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of input.split(/[,;\s]+/)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let p = Math.min(a, b); p <= Math.max(a, b) && p <= count; p++) if (p >= 1) out.add(p - 1);
  }
  return [...out].sort((x, y) => x - y);
}

export async function makePdf(layout: DocumentLayout, pages: number[], baseName: string, background: Background = 'paper', print = false): Promise<File> {
  const name = safeFileName(baseName, 'pdf');
  const bytes = await buildPdf(layout, { title: baseName, pages, background, print });
  return new File([bytes as BlobPart], name, { type: 'application/pdf' });
}

/** SVG je Seite (mehrere Seiten als ZIP). */
export async function makeSvgs(layout: DocumentLayout, pages: number[], baseName: string, background: Background = 'paper'): Promise<File> {
  const files = pages.map((p) => {
    const suffix = pages.length > 1 || layout.pages.length > 1 ? ` - Seite ${p + 1}` : '';
    const svg = buildSvg(layout, p, { background, title: baseName });
    return { name: safeFileName(`${baseName}${suffix}`, 'svg'), blob: new Blob([svg], { type: 'image/svg+xml' }) };
  });
  if (files.length === 1) return new File([files[0].blob], files[0].name, { type: 'image/svg+xml' });
  const zip = await zipFiles(files);
  return new File([zip], safeFileName(`${baseName} (SVG)`, 'zip'), { type: 'application/zip' });
}

export interface ImageExport extends RasterOptions {
  kind: 'png' | 'jpg';
  quality?: number;
}

/** Ein Bild bzw. bei mehreren Seiten ein ZIP mit allen Bildern. */
export async function makeImages(layout: DocumentLayout, pages: number[], baseName: string, opts: ImageExport): Promise<File> {
  const ext = opts.kind === 'png' ? 'png' : 'jpg';
  const files: { name: string; blob: Blob }[] = [];
  for (const p of pages) {
    const r = opts.kind === 'png' ? await renderPng(layout, p, opts) : await renderJpg(layout, p, { ...opts, quality: opts.quality ?? 0.9 });
    const suffix = pages.length > 1 || layout.pages.length > 1 ? ` - Seite ${p + 1}` : '';
    files.push({ name: safeFileName(`${baseName}${suffix}`, ext), blob: r.blob });
  }
  if (files.length === 1) return new File([files[0].blob], files[0].name, { type: opts.kind === 'png' ? 'image/png' : 'image/jpeg' });
  const zip = await zipFiles(files);
  return new File([zip], safeFileName(`${baseName} (${opts.kind.toUpperCase()})`, 'zip'), { type: 'application/zip' });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
