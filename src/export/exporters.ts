// Erzeugt Exportdateien (PDF, PNG, JPG, ZIP) aus einem fertigen Layout.

import type { DocumentLayout } from '../engine/types';
import { buildPdf } from '../render/pdf';
import { buildSvg } from '../render/svg';
import { renderJpg, renderPng, zipFiles, type Background, type RasterOptions } from './raster';
import { safeFileName } from './deliver';

/** „1-3, 5“ → [0, 1, 2, 4] (0-basiert, nur gültige Seiten). */
export function parsePageList(input: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of input.replace(/\s*[-–—]\s*/g, '-').split(/[,;\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let p = Math.min(a, b); p <= Math.max(a, b) && p <= count; p++) if (p >= 1) out.add(p - 1);
  }
  return [...out].sort((x, y) => x - y);
}

/** Prüft eine Seitenangabe wie „1–3, 5, 8“ und erklärt Fehler direkt am Feld. */
export function checkPageList(input: string, count: number): { pages: number[]; error?: string; note?: string } {
  const text = input.trim();
  if (!text) return { pages: [], error: 'Gib mindestens eine Seite an, zum Beispiel 2, 4.' };
  const seen = new Set<number>();
  const dup = new Set<number>();
  const outside: number[] = [];
  for (const raw of text.replace(/\s*[-–—]\s*/g, '-').split(/[,;\s]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return { pages: [], error: `„${part}“ ist keine Seitenangabe. Beispiel: 1–3, 5` };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let p = Math.min(a, b); p <= Math.max(a, b); p++) {
      if (p < 1 || p > count) {
        if (outside.length < 3 && !outside.includes(p)) outside.push(p);
        continue;
      }
      if (seen.has(p)) dup.add(p);
      seen.add(p);
    }
  }
  if (outside.length) return { pages: [], error: `${count === 1 ? 'Das Dokument hat nur 1 Seite' : `Das Dokument hat ${count} Seiten`} – Seite ${outside.join(', ')} gibt es nicht.` };
  if (!seen.size) return { pages: [], error: 'Gib mindestens eine Seite an, zum Beispiel 2, 4.' };
  const pages = [...seen].sort((x, y) => x - y).map((p) => p - 1);
  return dup.size ? { pages, note: `Seite ${[...dup].sort((x, y) => x - y).join(', ')} doppelt angegeben – wird einmal exportiert.` } : { pages };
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
