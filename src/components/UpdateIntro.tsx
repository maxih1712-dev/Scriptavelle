// „Neu in Scriptavelle 2.3“ – kompakter, leicht schließbarer Hinweis (§16).
// Im Dashboard an der Stelle der Empfehlung (nie beides gleichzeitig), in den Einstellungen
// als Dialog erneut aufrufbar.

import { UPDATE_INTRO_VERSION } from '../data/updateIntro';

/** Kleine Abbildung aus der vorhandenen Bedienung: die Seitenauswahl des Goodnotes-Dialogs. */
function PagesFigure() {
  return (
    <span className="upd-figure" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className={`upd-page${n === 2 || n === 4 ? ' on' : ''}`}>
          {n}
        </span>
      ))}
    </span>
  );
}

export function UpdateIntroBody() {
  return (
    <>
      <p className="upd-lead">Wähle die Seiten aus, die du in Goodnotes weiterbearbeiten möchtest.</p>
      <p className="upd-text">
        Die radierbare Handschrift bleibt die Grundlage: Jeder Buchstabe ist in Goodnotes ein eigener Stiftstrich. Neu ist, dass du dafür einzelne Seiten wählen kannst – etwa „2, 4“ oder „1–3“.
      </p>
      <p className="upd-more">Außerdem neu: Smart Paste, Schnellstart nach dem Einfügen, Fachvorgaben und sinnvolle Dokumentnamen.</p>
    </>
  );
}

export function UpdateIntroCard({ onTry, onClose }: { onTry: (() => void) | null; onClose: () => void }) {
  return (
    <aside className="dash-reco upd-card" data-update-intro aria-labelledby="upd-title">
      <PagesFigure />
      <div className="dash-reco-text">
        <strong id="upd-title">Neu in Scriptavelle {UPDATE_INTRO_VERSION}</strong>
        <UpdateIntroBody />
      </div>
      <div className="dash-reco-actions">
        {onTry && (
          <button type="button" className="btn btn-primary btn-small" onClick={onTry} data-action="update-try">
            Ausprobieren
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose} data-action="update-close">
          Schließen
        </button>
      </div>
    </aside>
  );
}
