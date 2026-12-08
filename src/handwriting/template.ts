// Druckvorlage für die eigene Handschrift: A4-Seiten mit Feldern für jedes
// Zeichen, Hilfslinien in heller Blindfarbe und vier schwarzen Eckmarken, an
// denen ein Foto oder Scan später automatisch entzerrt wird.


export const TEMPLATE_CHARS: string[] = [
  ...'abcdefghijklmnopqrstuvwxyzäöüß',
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ',
  ...'0123456789',
  ...'.,;:!?-()+=/%"\'€&*<>[]',
];

/** Maße in mm */
export const T = {
  pageW: 210,
  pageH: 297,
  marker: 8,
  /** Mittelpunkte der Eckmarken: oben links, oben rechts, unten rechts, unten links */
  markers: [
    [14, 14],
    [196, 14],
    [196, 283],
    [14, 283],
  ] as [number, number][],
  cols: 7,
  rows: 11,
  cellW: 25,
  cellH: 21,
  x0: 17.5,
  y0: 36,
  /** Schrifteinheiten je mm (x-Höhe 500 Einheiten = 6,25 mm) */
  unitsPerMm: 80,
  /** Grundlinie ab Oberkante des Feldes (mm) */
  baseline: 15.3,
  /** Bereich der Feldbeschriftung oben links (mm) */
  labelW: 7,
  labelH: 3.4,
};

export const PER_PAGE = T.cols * T.rows;
export const TEMPLATE_PAGES = Math.ceil(TEMPLATE_CHARS.length / PER_PAGE);

export function cellRect(i: number): { x: number; y: number; w: number; h: number } {
  const col = i % T.cols;
  const row = Math.floor(i / T.cols);
  return { x: T.x0 + col * T.cellW, y: T.y0 + row * T.cellH, w: T.cellW, h: T.cellH };
}

export function charsOnPage(page: number): string[] {
  return TEMPLATE_CHARS.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
}

/** Zeichnet eine Vorlagenseite (Koordinaten in mm × k). */
export function drawTemplatePage(ctx: CanvasRenderingContext2D, page: number, k: number) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, T.pageW * k, T.pageH * k);
  // Eckmarken
  ctx.fillStyle = '#000000';
  for (const [mx, my] of T.markers) ctx.fillRect((mx - T.marker / 2) * k, (my - T.marker / 2) * k, T.marker * k, T.marker * k);
  // Seitenkennung: kleine Quadrate oben in der Mitte (1 = Seite 1, 2 = Seite 2 …)
  for (let i = 0; i <= page; i++) ctx.fillRect((99 + i * 6) * k, 11 * k, 3 * k, 3 * k);
  // Kopf
  ctx.fillStyle = '#555555';
  ctx.font = `600 ${4.2 * k}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillText(`Handschrift-Vorlage · Seite ${page + 1} von ${TEMPLATE_PAGES}`, 24 * k, 25 * k);
  ctx.font = `${2.9 * k}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillStyle = '#777777';
  ctx.fillText('Mit dunklem Stift schreiben. Jedes Zeichen auf die durchgezogene Grundlinie, nicht über den Feldrand.', 24 * k, 30 * k);
  ctx.fillText('Zum Hochladen flach fotografieren oder scannen – alle vier schwarzen Ecken müssen sichtbar sein.', 24 * k, 33.6 * k);

  const chars = charsOnPage(page);
  chars.forEach((ch, i) => {
    const r = cellRect(i);
    // Feldrand
    ctx.strokeStyle = '#cfcfcf';
    ctx.lineWidth = 0.2 * k;
    ctx.setLineDash([]);
    ctx.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
    // Hilfslinien in Blindfarbe
    const base = r.y + T.baseline;
    const xh = base - 500 / T.unitsPerMm;
    const asc = base - 720 / T.unitsPerMm;
    ctx.strokeStyle = '#a7dcec';
    ctx.lineWidth = 0.25 * k;
    ctx.beginPath();
    ctx.moveTo((r.x + 1) * k, base * k);
    ctx.lineTo((r.x + r.w - 1) * k, base * k);
    ctx.stroke();
    ctx.setLineDash([1.2 * k, 1 * k]);
    ctx.lineWidth = 0.18 * k;
    for (const y of [xh, asc]) {
      ctx.beginPath();
      ctx.moveTo((r.x + 1) * k, y * k);
      ctx.lineTo((r.x + r.w - 1) * k, y * k);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Beschriftung
    ctx.fillStyle = '#b5b5b5';
    ctx.font = `${2.7 * k}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    ctx.fillText(ch, (r.x + 1) * k, (r.y + 2.9) * k);
  });
  ctx.restore();
}

/** Druckfertige PDF mit allen Vorlagenseiten (300 dpi Raster, exakte A4-Maße). */
export async function buildTemplatePdf(): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle('Handschrift-Vorlage');
  const k = 12; // px je mm ≈ 305 dpi
  for (let p = 0; p < TEMPLATE_PAGES; p++) {
    const c = document.createElement('canvas');
    c.width = Math.round(T.pageW * k);
    c.height = Math.round(T.pageH * k);
    drawTemplatePage(c.getContext('2d')!, p, k);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Vorlage konnte nicht erzeugt werden.'))), 'image/png'));
    const img = await doc.embedPng(new Uint8Array(await blob.arrayBuffer()));
    const pg = doc.addPage([(T.pageW / 25.4) * 72, (T.pageH / 25.4) * 72]);
    pg.drawImage(img, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() });
  }
  return doc.save();
}
