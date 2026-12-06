// Erkennt, ob die App als Artifact auf claude.ai läuft. Dort sind direkte
// Downloads, Web Share, confirm() und Zwischenablage-Lesen gesperrt; Dateien
// werden über die Download-Funktion der Plattform gespeichert.

interface DownloadsNs {
  save(req: { filename: string; data: Blob | ArrayBuffer | ArrayBufferView | string }): Promise<{ status: 'saved' | 'delivered' }>;
}

type ClaudeHost = { use: (name: string) => Promise<unknown> };

function host(): ClaudeHost | null {
  const c = (window as unknown as { claude?: ClaudeHost }).claude;
  return c && typeof c.use === 'function' ? c : null;
}

/** true, wenn die Seite in der abgeschirmten Artifact-Umgebung läuft. */
export const isHosted: boolean = (() => {
  if (host()) return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

let downloadsPromise: Promise<DownloadsNs | null> | null = null;
export function hostDownloads(): Promise<DownloadsNs | null> {
  if (!downloadsPromise) {
    const h = host();
    downloadsPromise = h
      ? h.use('downloads').then((d) => (d as DownloadsNs | null) ?? null, () => null)
      : Promise.resolve(null);
  }
  return downloadsPromise;
}

export function downloadErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string })?.code;
  if (code === 'declined') return null; // Abgebrochen: keine Meldung
  if (code === 'rate_limited') return 'Es ist bereits ein Speichern-Dialog offen. Bitte kurz warten und erneut versuchen.';
  if (code === 'host_unavailable') return 'Diese App-Ansicht kann keine Dateien speichern. Bitte im Browser öffnen.';
  return 'Die PDF konnte hier nicht gespeichert werden.';
}
