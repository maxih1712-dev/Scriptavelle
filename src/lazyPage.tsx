// Bei Bedarf geladene Programmteile. Fehlt ein Teil (Verbindung weg, nach einem
// Update veraltet), liefert Vite wegen des abgefangenen „vite:preloadError“ (siehe
// src/pwa/pwa.ts) ein leeres Ergebnis. Dann einmal erneut laden und sonst eine
// ehrliche Meldung zeigen statt abzustürzen. Die Dokumente sind davon nie betroffen.

import { lazy, type ComponentType } from 'react';
import { safeReload } from './pwa/pwa';

function Unavailable() {
  return (
    <div className="page-empty" role="alert" data-unavailable>
      <h1>Dieser Bereich konnte nicht geladen werden</h1>
      <p>{navigator.onLine === false ? 'Du bist offline. Deine Dokumente sind auf diesem Gerät gespeichert.' : 'Lade Scriptavelle neu. Deine Dokumente sind auf diesem Gerät gespeichert.'}</p>
      <button type="button" className="btn btn-primary" onClick={() => void safeReload()}>
        Neu laden
      </button>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<T | undefined>) {
  return lazy(async () => {
    for (let i = 0; i < 2; i++) {
      try {
        const c = await load();
        if (c) return { default: c };
      } catch {
        /* erneut versuchen */
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    return { default: Unavailable as unknown as T };
  });
}
