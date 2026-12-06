// Bildexport (PNG/JPG) aus demselben Layout wie Vorschau und PDF.
// Große Auflösungen (z. B. 600 dpi) werden in Streifen gezeichnet und mit
// einem eigenen PNG-Encoder zusammengesetzt, damit auch iPads mit ihrer
// Canvas-Größengrenze hochauflösende Bilder erzeugen können.

import { Zlib, zipSync } from 'fflate';
import type { DocumentLayout } from '../engine/types';
import { MM } from '../engine/paper';
import { drawPage, inkBounds } from '../render/canvas';

/** Sichere Canvas-Fläche für iPad/iPhone (Safari begrenzt auf ca. 16,7 Mio. Pixel). */
export const MAX_CANVAS_PIXELS = 16_000_000;

export type Background = 'paper' | 'white' | 'transparent';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RasterOptions {
  dpi: number;
  background: Background;
  /** 'page' = ganze Seite, 'crop' = auf Handschrift zuschneiden, oder ein Rechteck in pt */
  area: 'page' | 'crop' | Rect;
}

export function areaRect(layout: DocumentLayout, page: number, area: RasterOptions['area']): Rect | null {
  const { width: W, height: H } = layout.paper;
  if (area === 'page') return { x: 0, y: 0, w: W, h: H };
  if (area === 'crop') {
    const b = inkBounds(layout, page);
    if (!b) return null;
    const pad = 3 * MM;
    const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
    return { x, y, w: Math.min(W, b.x + b.w + pad) - x, h: Math.min(H, b.y + b.h + pad) - y };
  }
  return area;
}

// ---------- CRC32 / PNG-Chunks ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff;
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC_TABLE[(c ^ p[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  const t = new TextEncoder().encode(type);
  out.set(t, 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32([t, data]));
  return out;
}
function physChunk(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const d = new Uint8Array(9);
  const dv = new DataView(d.buffer);
  dv.setUint32(0, ppm);
  dv.setUint32(4, ppm);
  d[8] = 1;
  return chunk('pHYs', d);
}

/** Fügt einer PNG-Datei die Auflösungsangabe (pHYs) hinzu, damit Goodnotes & Co. die richtige Größe kennen. */
async function withDpi(blob: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // nach IHDR (8 Byte Signatur + 25 Byte IHDR) einfügen
  const at = 8 + 25;
  const out = new Uint8Array(bytes.length + 21);
  out.set(bytes.subarray(0, at), 0);
  out.set(physChunk(dpi), at);
  out.set(bytes.subarray(at), at + 21);
  return new Blob([out], { type: 'image/png' });
}

function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht erzeugt werden (zu groß für dieses Gerät?).'))), type, quality);
  });
}

function pixelSize(rect: Rect, dpi: number) {
  return { w: Math.max(1, Math.round((rect.w / 72) * dpi)), h: Math.max(1, Math.round((rect.h / 72) * dpi)) };
}

/** Zeichnet in einen Canvas (bis zur sicheren Größe). */
export function renderCanvas(layout: DocumentLayout, page: number, rect: Rect, dpi: number, background: Background): HTMLCanvasElement {
  const { w, h } = pixelSize(rect, dpi);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  drawPage(ctx, layout, page, dpi / 72, { background, clip: rect });
  return c;
}

/** PNG in Streifen (für sehr große Bilder). */
async function stripedPng(layout: DocumentLayout, page: number, rect: Rect, dpi: number, background: Background): Promise<Blob> {
  const { w, h } = pixelSize(rect, dpi);
  const stripH = Math.max(16, Math.min(1024, Math.floor(MAX_CANVAS_PIXELS / 4 / w)));
  const parts: Uint8Array[] = [];
  const z = new Zlib({ level: 6 });
  z.ondata = (d) => parts.push(d);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = stripH;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const k = dpi / 72;
  for (let y = 0; y < h; y += stripH) {
    const rows = Math.min(stripH, h - y);
    drawPage(ctx, layout, page, k, { background, clip: rect, offsetY: y });
    const img = ctx.getImageData(0, 0, w, rows).data;
    const raw = new Uint8Array(rows * (w * 4 + 1));
    for (let r = 0; r < rows; r++) {
      raw[r * (w * 4 + 1)] = 0; // Filter: keiner
      raw.set(img.subarray(r * w * 4, (r + 1) * w * 4), r * (w * 4 + 1) + 1);
    }
    z.push(raw, y + rows >= h);
    // dem Browser Luft lassen
    await new Promise((res) => setTimeout(res, 0));
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8; // Bittiefe
  ihdr[9] = 6; // RGBA
  const idatLen = parts.reduce((a, p) => a + p.length, 0);
  const idat = new Uint8Array(idatLen);
  let o = 0;
  for (const p of parts) {
    idat.set(p, o);
    o += p.length;
  }
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Blob([sig, chunk('IHDR', ihdr), physChunk(dpi), chunk('IDAT', idat), chunk('IEND', new Uint8Array())] as BlobPart[], { type: 'image/png' });
}

export interface RasterResult {
  blob: Blob;
  width: number;
  height: number;
  dpi: number;
}

export async function renderPng(layout: DocumentLayout, page: number, opts: RasterOptions): Promise<RasterResult> {
  const rect = areaRect(layout, page, opts.area);
  if (!rect) throw new Error('Auf dieser Seite ist noch nichts geschrieben.');
  const { w, h } = pixelSize(rect, opts.dpi);
  if (w * h > MAX_CANVAS_PIXELS) {
    const blob = await stripedPng(layout, page, rect, opts.dpi, opts.background);
    return { blob, width: w, height: h, dpi: opts.dpi };
  }
  const c = renderCanvas(layout, page, rect, opts.dpi, opts.background);
  const blob = await withDpi(await canvasToBlob(c, 'image/png'), opts.dpi);
  c.width = c.height = 0;
  return { blob, width: w, height: h, dpi: opts.dpi };
}

export async function renderJpg(layout: DocumentLayout, page: number, opts: RasterOptions & { quality: number }): Promise<RasterResult> {
  const rect = areaRect(layout, page, opts.area);
  if (!rect) throw new Error('Auf dieser Seite ist noch nichts geschrieben.');
  let dpi = opts.dpi;
  const px = pixelSize(rect, dpi);
  if (px.w * px.h > MAX_CANVAS_PIXELS) dpi = Math.floor(dpi * Math.sqrt(MAX_CANVAS_PIXELS / (px.w * px.h)));
  const bg = opts.background === 'transparent' ? 'white' : opts.background;
  const c = renderCanvas(layout, page, rect, dpi, bg);
  // JPG kennt keine Transparenz: Untergrund weiß, falls das Papier transparent ist
  if (bg === 'paper' && !layout.paper.background) {
    const ctx = c.getContext('2d')!;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  const blob = await canvasToBlob(c, 'image/jpeg', opts.quality);
  const out = { blob, width: c.width, height: c.height, dpi };
  c.width = c.height = 0;
  return out;
}

export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  const data = zipSync(entries, { level: 0 });
  return new Blob([data as BlobPart], { type: 'application/zip' });
}
