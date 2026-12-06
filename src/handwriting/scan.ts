// Liest eine ausgefüllte, fotografierte oder gescannte Handschrift-Vorlage:
// Eckmarken finden → perspektivisch entzerren → Felder ausschneiden →
// Tinte vom Papier trennen → Umrisse nachzeichnen → Glyphen in Schrifteinheiten.
//
// Grenzen (bewusst einfach gehalten, siehe PROJECT_STATUS.md): dunkler Stift
// nötig, gleichmäßige Beleuchtung, Vorlage darf nicht stark gewölbt sein.

import { charsOnPage, cellRect, T, TEMPLATE_PAGES } from './template';

export interface ScannedGlyph {
  ch: string;
  /** Umrisse in Schrifteinheiten (Grundlinie y = 0, y nach oben), je [x0, y0, x1, y1, …] */
  contours: number[][];
  /** Vorschaubild (Data-URL) */
  preview: string;
}

export interface ScanResult {
  page: number;
  glyphs: ScannedGlyph[];
  empty: string[];
  warnings: string[];
}

interface Gray {
  w: number;
  h: number;
  d: Float32Array;
}

// ---------- Bild laden ----------

export async function loadGray(file: Blob, maxSide = 3200): Promise<Gray> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  } catch {
    throw new Error('Das Bild konnte nicht gelesen werden. Bitte ein JPG- oder PNG-Foto verwenden.');
  }
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return grayFromCanvas(ctx, w, h);
}

export function grayFromCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): Gray {
  const px = ctx.getImageData(0, 0, w, h).data;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
  return { w, h, d };
}

function downscale(g: Gray, maxSide: number): { g: Gray; f: number } {
  const f = Math.min(1, maxSide / Math.max(g.w, g.h));
  if (f === 1) return { g, f };
  const w = Math.round(g.w * f), h = Math.round(g.h * f);
  const d = new Float32Array(w * h);
  const step = 1 / f;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Box-Mittelwert
      const x0 = Math.floor(x * step), y0 = Math.floor(y * step);
      const x1 = Math.min(g.w, Math.floor((x + 1) * step)), y1 = Math.min(g.h, Math.floor((y + 1) * step));
      let s = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) (s += g.d[yy * g.w + xx]), n++;
      d[y * w + x] = n ? s / n : 1;
    }
  return { g: { w, h, d }, f };
}

function otsu(d: Float32Array): number {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i++) hist[Math.max(0, Math.min(255, Math.round(d[i] * 255)))]++;
  const total = d.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      th = t;
    }
  }
  return th / 255;
}

interface Blob2 {
  cx: number;
  cy: number;
  w: number;
  h: number;
  area: number;
}

function components(mask: Uint8Array, w: number, h: number, minArea: number): Blob2[] {
  const seen = new Uint8Array(w * h);
  const out: Blob2[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let area = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w, y = (p - x) / w;
      area++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) (seen[p - 1] = 1), stack.push(p - 1);
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) (seen[p + 1] = 1), stack.push(p + 1);
      if (y > 0 && mask[p - w] && !seen[p - w]) (seen[p - w] = 1), stack.push(p - w);
      if (y < h - 1 && mask[p + w] && !seen[p + w]) (seen[p + w] = 1), stack.push(p + w);
    }
    if (area >= minArea) out.push({ cx: sx / area, cy: sy / area, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
  }
  return out;
}

/** Findet die vier Eckmarken (Bildkoordinaten in voller Auflösung): oben links, oben rechts, unten rechts, unten links. */
export function findMarkers(img: Gray): [number, number][] {
  const { g, f } = downscale(img, 1100);
  const th = Math.min(0.45, otsu(g.d));
  const mask = new Uint8Array(g.w * g.h);
  for (let i = 0; i < mask.length; i++) mask[i] = g.d[i] < th ? 1 : 0;
  const short = Math.min(g.w, g.h);
  const blobs = components(mask, g.w, g.h, Math.max(12, (short * 0.012) ** 2)).filter((b) => {
    const fill = b.area / (b.w * b.h);
    const asp = b.w / b.h;
    return fill > 0.72 && asp > 0.6 && asp < 1.65 && b.w < short * 0.12;
  });
  if (blobs.length < 4) throw new Error('Die vier schwarzen Eckmarken wurden nicht gefunden. Bitte die ganze Seite mit allen Ecken fotografieren.');
  // Größte quadratische Flecken; Marken sind alle etwa gleich groß
  blobs.sort((a, b) => b.area - a.area);
  const ref = blobs.slice(0, 4).reduce((s, b) => s + b.area, 0) / 4;
  const cands = blobs.filter((b) => b.area > ref * 0.35 && b.area < ref * 2.5);
  const pick = (score: (b: Blob2) => number) => cands.reduce((best, b) => (score(b) < score(best) ? b : best));
  const tl = pick((b) => b.cx + b.cy);
  const tr = pick((b) => -b.cx + b.cy);
  const br = pick((b) => -b.cx - b.cy);
  const bl = pick((b) => b.cx - b.cy);
  const pts = [tl, tr, br, bl];
  if (new Set(pts).size < 4) throw new Error('Die Eckmarken sind nicht eindeutig. Bitte die Seite gerade und vollständig fotografieren.');
  // Plausibilität: konvexes Viereck mit nennenswerter Fläche
  const quad = pts.map((p) => [p.cx, p.cy] as [number, number]);
  let area = 0;
  for (let i = 0; i < 4; i++) area += quad[i][0] * quad[(i + 1) % 4][1] - quad[(i + 1) % 4][0] * quad[i][1];
  if (Math.abs(area) / 2 < g.w * g.h * 0.12) throw new Error('Die Vorlage ist zu klein im Bild. Bitte näher herangehen.');
  return quad.map(([x, y]) => [x / f, y / f]);
}

// ---------- Homographie ----------

/** Löst H mit H·(x, y, 1) ≈ (u, v, 1) für vier Punktpaare. */
export function homography(src: [number, number][], dst: [number, number][]): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  // Gauß-Elimination mit Pivotsuche
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('Entzerrung nicht möglich.');
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < n; j++) A[r][j] -= k * A[c][j];
      b[r] -= k * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [...h, 1];
}

const apply = (H: number[], x: number, y: number): [number, number] => {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};

function sample(img: Gray, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= img.w - 1 || y >= img.h - 1) return 1;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const i = y0 * img.w + x0;
  const d = img.d;
  return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + img.w] * (1 - fx) + d[i + img.w + 1] * fx) * fy;
}

// ---------- Umrisse ----------

/** Pixelränder zu geschlossenen Konturen verbinden (Tinte jeweils rechts der Laufrichtung im y-unten-System). */
function traceContours(mask: Uint8Array, w: number, h: number): [number, number][][] {
  const W1 = w + 1;
  const next = new Map<number, number[]>();
  const add = (ax: number, ay: number, bx: number, by: number) => {
    const k = ay * W1 + ax;
    const v = by * W1 + bx;
    const l = next.get(k);
    if (l) l.push(v);
    else next.set(k, [v]);
  };
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (!at(x, y - 1)) add(x, y, x + 1, y);
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops: [number, number][][] = [];
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop: [number, number][] = [];
      let cur = start;
      let guard = 0;
      do {
        const l = next.get(cur)!;
        const v = l.pop()!;
        if (!l.length) next.delete(cur);
        loop.push([cur % W1, Math.floor(cur / W1)]);
        cur = v;
        if (++guard > 400000) break;
      } while (cur !== start && next.has(cur));
      if (loop.length >= 8) loops.push(loop);
    }
  }
  return loops;
}

function rdp(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let best = -1, bd = eps;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > bd) {
        bd = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function simplifyLoop(loop: [number, number][], eps: number): [number, number][] {
  // geschlossene Schleife an zwei weit entfernten Punkten teilen
  let far = 0, fd = 0;
  for (let i = 1; i < loop.length; i++) {
    const d = (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2;
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const a = rdp(loop.slice(0, far + 1), eps);
  const b = rdp([...loop.slice(far), loop[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// ---------- Seite auswerten ----------

const PX_PER_MM = 12;

/** Erkennt die Seitennummer an den kleinen Quadraten oben in der Mitte. */
function detectPage(img: Gray, H: number[]): number | null {
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const [x, y] = apply(H, 99 + i * 6 + 1.5, 12.5);
    let s = 0;
    for (const [dx, dy] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
      const [px, py] = apply(H, 99 + i * 6 + 1.5 + dx, 12.5 + dy);
      s += sample(img, px, py);
    }
    void x;
    void y;
    if (s / 5 < 0.4) n++;
    else break;
  }
  return n >= 1 && n <= TEMPLATE_PAGES ? n - 1 : null;
}

export function scanTemplate(img: Gray, expectedPage: number | null = null): ScanResult {
  const markers = findMarkers(img);
  const H = homography(T.markers, markers);
  const warnings: string[] = [];
  let page = detectPage(img, H);
  if (page === null) {
    if (expectedPage === null) throw new Error('Die Seitenkennung der Vorlage wurde nicht erkannt.');
    page = expectedPage;
    warnings.push('Seitenkennung nicht erkannt – es wird die gewählte Seite angenommen.');
  } else if (expectedPage !== null && page !== expectedPage) {
    warnings.push(`Das Foto zeigt Seite ${page + 1} der Vorlage.`);
  }
  const chars = charsOnPage(page);
  const glyphs: ScannedGlyph[] = [];
  const empty: string[] = [];
  const inset = 0.9;
  for (let i = 0; i < chars.length; i++) {
    const r = cellRect(i);
    const wmm = r.w - 2 * inset, hmm = r.h - 2 * inset;
    const w = Math.round(wmm * PX_PER_MM), h = Math.round(hmm * PX_PER_MM);
    const cell = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const mx = r.x + inset + (x + 0.5) / PX_PER_MM;
        const my = r.y + inset + (y + 0.5) / PX_PER_MM;
        const [px, py] = apply(H, mx, my);
        cell[y * w + x] = sample(img, px, py);
      }
    // Papierhelligkeit schätzen (oberes Quantil), Tinte = deutlich dunkler
    const sorted = Float32Array.from(cell).sort();
    const paper = sorted[Math.floor(sorted.length * 0.85)];
    const th = Math.min(paper * 0.58, paper - 0.2);
    const mask = new Uint8Array(w * h);
    const lw = Math.round((T.labelW - inset) * PX_PER_MM), lh = Math.round((T.labelH - inset) * PX_PER_MM);
    let ink = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (x < lw && y < lh) continue; // Feldbeschriftung
        if (cell[y * w + x] < th) {
          mask[y * w + x] = 1;
          ink++;
        }
      }
    // Krümel entfernen
    const blobs = componentsWithPixels(mask, w, h);
    for (const b of blobs) if (b.px.length < 22) for (const p of b.px) (mask[p] = 0), ink--;
    if (ink < 40) {
      empty.push(chars[i]);
      continue;
    }
    const loops = traceContours(mask, w, h);
    const k = T.unitsPerMm / PX_PER_MM;
    const baseY = (T.baseline - inset) * PX_PER_MM;
    const contours = loops
      .map((l) => simplifyLoop(l, 0.75))
      .filter((l) => l.length >= 3)
      .map((l) => l.flatMap(([x, y]) => [Math.round(x * k), Math.round((baseY - y) * k)]));
    glyphs.push({ ch: chars[i], contours, preview: previewOf(mask, w, h) });
  }
  return { page, glyphs, empty, warnings };
}

function componentsWithPixels(mask: Uint8Array, w: number, h: number): { px: number[] }[] {
  const seen = new Uint8Array(w * h);
  const out: { px: number[] }[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    const px: number[] = [];
    const st = [i];
    seen[i] = 1;
    while (st.length) {
      const p = st.pop()!;
      px.push(p);
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w])
        if (q >= 0 && q < w * h && mask[q] && !seen[q]) {
          seen[q] = 1;
          st.push(q);
        }
    }
    out.push({ px });
  }
  return out;
}

function previewOf(mask: Uint8Array, w: number, h: number): string {
  const c = document.createElement('canvas');
  const s = 0.25;
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const big = document.createElement('canvas');
  big.width = w;
  big.height = h;
  const bctx = big.getContext('2d')!;
  const id = bctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = mask[i] ? 30 : 255;
    id.data[i * 4] = v;
    id.data[i * 4 + 1] = v;
    id.data[i * 4 + 2] = mask[i] ? 70 : 255;
    id.data[i * 4 + 3] = 255;
  }
  bctx.putImageData(id, 0, 0);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(big, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
