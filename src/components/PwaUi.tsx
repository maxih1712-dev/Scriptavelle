// Update-Hinweis, Installationshilfe und Offline-Schriften.

import { useEffect, useState } from 'react';
import { useAuth } from '../backend/auth';
import { applyUpdate, cacheAllFonts, requestFontStatus, safeReload, usePwa } from '../pwa/pwa';
import { isStandalone } from '../start';
import { AppIcon, useInstallGuide } from './InstallGuide';

export function UpdateToast() {
  const pwa = usePwa();
  if (pwa.stale)
    return (
      <div className="toast update-toast" role="alert">
        <span>Scriptavelle wurde aktualisiert. Lade neu, um diesen Bereich zu öffnen. Deine Dokumente sind auf diesem Gerät gespeichert.</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => void safeReload()}>
          Neu laden
        </button>
      </div>
    );
  if (!pwa.updateReady) return null;
  return (
    <div className="toast update-toast" role="status">
      <span>Eine neue Version von Scriptavelle ist bereit.</span>
      <button type="button" className="btn btn-ghost btn-small" onClick={() => void applyUpdate()}>
        Neu laden
      </button>
    </div>
  );
}

export function InstallSection() {
  const pwa = usePwa();
  const auth = useAuth();
  const guide = useInstallGuide();
  const [busy, setBusy] = useState(false);
  const standalone = isStandalone();
  useEffect(() => {
    if (pwa.supported) void requestFontStatus();
  }, [pwa.supported]);
  const fontsDone = pwa.fonts && pwa.fonts.cached >= pwa.fonts.total;
  return (
    <section className="card-section" id="app-offline">
      <h2>App &amp; Offline</h2>
      {standalone ? (
        <>
          <p className="form-msg ok" role="status">
            Als Web-App geöffnet.
          </p>
          <p className="hint">
            Die Web-App auf dem Home-Bildschirm hat einen eigenen Speicher, getrennt von Safari.{' '}
            {auth.status === 'signed-in'
              ? 'Dein Konto synchronisiert die Dokumente zwischen beiden.'
              : auth.status === 'disabled'
                ? 'Dokumente aus Safari holst du mit einer Sicherung hierher.'
                : 'Dokumente aus Safari holst du mit einer Sicherung oder einem kostenlosen Konto hierher.'}
          </p>
        </>
      ) : (
        <div className="install-entry compact">
          <AppIcon size={44} />
          <div>
            <strong>Scriptavelle mit einem Tipp öffnen</strong>
            <p className="hint">Leg Scriptavelle auf den Home-Bildschirm und starte direkt im eigenen Fenster.</p>
            <button type="button" className="btn btn-secondary btn-small" onClick={guide.open} data-action="install-guide-settings">
              So geht’s
            </button>
          </div>
        </div>
      )}
      {pwa.supported ? (
        <>
          <p className="hint">
            Der Editor funktioniert nach dem ersten Laden auch ohne Internet. Handschriften, die du schon benutzt hast, sind offline verfügbar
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
                {busy && pwa.fonts ? `Speichere Handschriften … ${pwa.fonts.cached}/${pwa.fonts.total}` : 'Alle Handschriften offline verfügbar machen (ca. 8 MB)'}
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="hint">In dieser Ansicht ist die Offline-Nutzung nicht verfügbar. Öffne Scriptavelle direkt im Browser, um sie zu nutzen.</p>
      )}
      {guide.sheet}
    </section>
  );
}
