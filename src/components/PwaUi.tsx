// Update-Hinweis, Installationshilfe und Offline-Schriften.

import { useEffect, useState } from 'react';
import { applyUpdate, cacheAllFonts, isIos, promptInstall, requestFontStatus, usePwa } from '../pwa/pwa';

export function UpdateToast() {
  const pwa = usePwa();
  if (!pwa.updateReady) return null;
  return (
    <div className="toast update-toast" role="status">
      <span>Eine neue Version von Scriptavelle ist bereit.</span>
      <button type="button" className="btn btn-ghost btn-small" onClick={applyUpdate}>
        Neu laden
      </button>
    </div>
  );
}

export function InstallSection() {
  const pwa = usePwa();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (pwa.supported) void requestFontStatus();
  }, [pwa.supported]);
  const fontsDone = pwa.fonts && pwa.fonts.cached >= pwa.fonts.total;
  return (
    <section className="card-section">
      <h2>App &amp; offline</h2>
      {pwa.installed ? (
        <p>Scriptavelle ist als App installiert.</p>
      ) : pwa.canPrompt ? (
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={() => void promptInstall()}>
            Als App installieren
          </button>
        </div>
      ) : isIos() ? (
        <p>
          Auf dem iPad oder iPhone: In Safari auf <strong>Teilen</strong> tippen und <strong>„Zum Home-Bildschirm“</strong> wählen. Dann startet Scriptavelle wie eine App im Vollbild.
        </p>
      ) : (
        <p>Du kannst Scriptavelle über das Menü deines Browsers installieren („App installieren“ bzw. „Zum Startbildschirm hinzufügen“).</p>
      )}
      {pwa.supported ? (
        <>
          <p className="hint">
            Der Editor funktioniert nach dem ersten Besuch auch ohne Internet. Schriften, die du schon benutzt hast, sind offline verfügbar
            {pwa.fonts ? ` (${pwa.fonts.cached} von ${pwa.fonts.total} gespeichert)` : ''}.
          </p>
          {!fontsDone && (
            <div className="button-row">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await cacheAllFonts();
                }}
              >
                {busy && pwa.fonts ? `Speichere Schriften … ${pwa.fonts.cached}/${pwa.fonts.total}` : 'Alle Schriften offline verfügbar machen (ca. 8 MB)'}
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="hint">In dieser Ansicht ist die Offline-Nutzung nicht verfügbar. Öffne Scriptavelle direkt im Browser, um sie zu nutzen.</p>
      )}
    </section>
  );
}
