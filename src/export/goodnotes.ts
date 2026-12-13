// Goodnotes-Schnellaktion „Für Goodnotes teilen“ (Scriptavelle 2.1).
//
// Merkt sich pro Gerät das zuletzt gewählte kompatible Format. Beim ersten Mal (ab 2.2):
// ganzes Dokument als radierbare .goodnotes-Datei. Eine Einzelseite oder ein Bereich wird nie ungefragt auf ein
// mehrseitiges Dokument angewendet. Die App beobachtet nur den Systemdialog und behauptet
// deshalb nie eine erfolgreiche Übergabe an eine bestimmte App.

import type { DocumentLayout } from '../engine/types';

export type GnFormat = 'native' | 'doc' | 'page-pdf' | 'page-img' | 'transparent';

// Neuer Schlüssel in 2.2: Die frühere Standardwahl „PDF“ soll nicht weiterwirken – Standard ist jetzt .goodnotes.
const KEY = 'scriptavelle.goodnotes.last.v2';
const FORMATS: GnFormat[] = ['native', 'doc', 'page-pdf', 'page-img', 'transparent'];

export function getLastGnFormat(): GnFormat {
  try {
    const v = localStorage.getItem(KEY) as GnFormat | null;
    return v && FORMATS.includes(v) ? v : 'native';
  } catch {
    return 'native';
  }
}

export function setLastGnFormat(f: GnFormat): void {
  try {
    localStorage.setItem(KEY, f);
  } catch {
    /* ohne Speicher gilt weiter der Standard (.goodnotes) */
  }
}

/** Format für dieses Dokument: Einzelseiten-Formate nur bei einseitigen Dokumenten, sonst das ganze Dokument als .goodnotes. */
export function effectiveGnFormat(last: GnFormat, pageCount: number): GnFormat {
  return pageCount > 1 && last !== 'doc' && last !== 'native' ? 'native' : last;
}

/** Kurzname für die Formatanzeige neben der Schnellaktion. */
export function gnFormatLabel(f: GnFormat): string {
  return { native: 'Radierbar', doc: 'PDF', 'page-pdf': 'Seite als PDF', 'page-img': 'PNG mit Papier', transparent: 'Transparent' }[f];
}

/** Erklärung beim Formatwechsel (Abschnitt 09). */
export function gnFormatHint(f: GnFormat | 'selection'): string {
  if (f === 'native') return 'Goodnotes-Datei mit Stiftstrichen: Der Radierer entfernt einzelne Buchstaben, die Papierlinien bleiben.';
  if (f === 'transparent' || f === 'selection') return 'PNG als verschiebbares Bild. Mit dem Lasso verschieben oder löschen.';
  if (f === 'page-img') return 'PNG als verschiebbares Bild.';
  return 'PDF als Seite.';
}

export async function buildGnFile(layout: DocumentLayout, f: GnFormat, page: number, baseName: string): Promise<File> {
  const { makeImages, makePdf } = await import('./exporters');
  const p = Math.min(Math.max(0, page), layout.pages.length - 1);
  switch (f) {
    case 'native':
      return buildGnNative(layout, baseName);
    case 'doc':
      return makePdf(layout, Array.from({ length: layout.pages.length }, (_, i) => i), baseName);
    case 'page-pdf':
      return makePdf(layout, [p], `${baseName} - Seite ${p + 1}`);
    case 'page-img':
      return makeImages(layout, [p], `${baseName} - Seite ${p + 1}`, { kind: 'png', dpi: 300, background: 'paper', area: 'page' });
    case 'transparent':
      return makeImages(layout, [p], `${baseName} - Handschrift`, { kind: 'png', dpi: 300, background: 'transparent', area: 'crop' });
  }
}

/**
 * Radierbare Handschrift als native .goodnotes-Datei: jede Glyphe als eigene
 * Goodnotes-Stiftstriche, das Papier (Linien, Karos, Rand) als Seitenhintergrund.
 * Alles entsteht lokal auf dem Gerät.
 */
export async function buildGnNative(layout: DocumentLayout, baseName: string, pages?: number[]): Promise<File> {
  const [{ layoutInk }, { writeGoodnotes }, { buildPdf }, { renderJpg }, { safeFileName }] = await Promise.all([
    import('./gnInk'),
    import('./gnNative'),
    import('../render/pdf'),
    import('./raster'),
    import('./deliver'),
  ]);
  const idx = pages ?? layout.pages.map((_, i) => i);
  // Papier ohne Schrift: dieselbe Seite, nur ohne Zeilen
  const paperOnly: DocumentLayout = { ...layout, pages: layout.pages.map((p) => ({ ...p, lines: [] })) };
  const out = [];
  for (const i of idx) {
    // Seite für Seite mit kurzer Pause, damit die Oberfläche bedienbar bleibt
    await new Promise((r) => setTimeout(r, 0));
    out.push({ ink: layoutInk(layout, [i])[0], paperPdf: await buildPdf(paperOnly, { title: baseName, pages: [i] }) });
  }
  let thumbnail: Uint8Array | undefined;
  try {
    const r = await renderJpg(layout, idx[0], { dpi: 48, background: 'paper', area: 'page', quality: 0.8 });
    thumbnail = new Uint8Array(await r.blob.arrayBuffer());
  } catch {
    /* ohne Vorschaubild erzeugt Goodnotes selbst eines */
  }
  const bytes = writeGoodnotes({ title: baseName, pages: out, thumbnail });
  return new File([bytes as BlobPart], safeFileName(baseName, 'goodnotes'), { type: 'application/octet-stream' });
}

/** Satzanfang für „fertig“-Meldungen: „Deine PDF“, „Dein Bild“. */
export function readyText(file: File): string {
  if (/\.goodnotes$/i.test(file.name)) return 'Deine Goodnotes-Datei ist fertig.';
  return /\.pdf$/i.test(file.name) ? 'Deine PDF ist fertig.' : /\.zip$/i.test(file.name) ? 'Deine ZIP-Datei ist fertig.' : 'Dein Bild ist fertig.';
}
