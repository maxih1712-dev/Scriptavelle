// Dateien ausliefern: Teilen-Menü (iPadOS/iOS), Download oder – auf claude.ai –
// die Speicherfunktion der Plattform.

import { downloadErrorMessage, hostDownloads, isHosted } from '../platform';

export type DeliverResult =
  | { kind: 'shared' }
  | { kind: 'downloaded'; url: string }
  | { kind: 'saved' }
  | { kind: 'cancelled' }
  /** Das Teilen-Menü braucht einen erneuten Tipp (Safari verlangt eine direkte Nutzeraktion). */
  | { kind: 'needs-tap'; file: File }
  | { kind: 'error'; message: string };

export function canShareFiles(file?: File): boolean {
  if (isHosted || typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    const probe = file ?? new File([new Uint8Array([37, 80, 68, 70])], 'probe.pdf', { type: 'application/pdf' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareFile(file: File): Promise<DeliverResult> {
  try {
    await navigator.share({ files: [file], title: file.name });
    return { kind: 'shared' };
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'AbortError') return { kind: 'cancelled' };
    if (name === 'NotAllowedError') return { kind: 'needs-tap', file };
    return { kind: 'error', message: `Teilen ist fehlgeschlagen: ${(e as Error).message}` };
  }
}

export async function downloadFile(file: File): Promise<DeliverResult> {
  if (isHosted) {
    const d = await hostDownloads();
    if (!d) return { kind: 'error', message: 'Speichern ist in dieser Ansicht nicht verfügbar. Bitte die Seite neu laden.' };
    try {
      await d.save({ filename: file.name, data: file });
      return { kind: 'saved' };
    } catch (e) {
      const msg = downloadErrorMessage(e);
      return msg ? { kind: 'error', message: msg } : { kind: 'cancelled' };
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { kind: 'downloaded', url };
}

/** Teilen, wenn möglich – sonst herunterladen. */
export async function shareOrDownload(file: File): Promise<DeliverResult> {
  if (canShareFiles(file)) return shareFile(file);
  return downloadFile(file);
}

export function clipboardImageSupported(): boolean {
  return typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard && typeof navigator.clipboard.write === 'function';
}

/**
 * Kopiert ein Bild in die Zwischenablage. Muss direkt aus einem Klick heraus
 * aufgerufen werden; das Bild darf noch entstehen (Promise) – so verlangt es Safari.
 */
export async function copyImage(blob: Promise<Blob>): Promise<void> {
  if (!clipboardImageSupported()) throw new Error('Dieser Browser kann keine Bilder in die Zwischenablage kopieren.');
  const item = new ClipboardItem({ 'image/png': blob });
  try {
    await navigator.clipboard.write([item]);
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new Error(
        isHosted
          ? 'Die Zwischenablage ist in dieser eingebetteten Ansicht gesperrt. Bitte „Teilen“ bzw. „Bild speichern“ nutzen.'
          : 'Der Browser hat das Kopieren nicht erlaubt. Bitte erneut tippen oder „Bild teilen“ verwenden.',
      );
    }
    throw new Error(`Kopieren fehlgeschlagen: ${(e as Error).message}`);
  }
}

/** Dateiname nur aus ASCII (manche Browser verwerfen sonst den Namen). */
export function safeFileName(base: string, ext: string): string {
  const clean = (base || 'Schreibblatt')
    .replace(/[äÄöÖüÜß]/g, (c) => ({ ä: 'ae', Ä: 'Ae', ö: 'oe', Ö: 'Oe', ü: 'ue', Ü: 'Ue', ß: 'ss' })[c] ?? c)
    .replace(/[–—]/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\/:*?"<>|$`{}^]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 60)
    .trim();
  return `${clean || 'Schreibblatt'}.${ext}`;
}
