// Home-Bildschirm: eine gemeinsame Anleitung für Landingpage, Übersicht und Einstellungen.
//
// Regeln (Masterprompt 2.1, Abschnitt 05/06):
// • Keine Installation behaupten: Nur display-mode: standalone bzw. navigator.standalone zählen.
// • iPad-Anleitung nur auf iPad/iPhone (inkl. Desktop-Kennung von iPadOS); sonst echte
//   Installationsaufforderung (beforeinstallprompt, nur nach Tippen) oder allgemeine Hilfe.
// • Gastdaten liegen in Safari und der Web-App getrennt → vorher Hinweis auf Sicherung/Konto.
// • Kleine lokale Symbole, keine nachgebauten Systemdialoge, keine Pfeile auf Browserleisten.

import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../backend/auth';
import { useSync } from '../backend/sync';
import { allDocs } from '../data/docs';
import { isIos, promptInstall, usePwa } from '../pwa/pwa';
import { consumeReopen, goToAccount } from '../data/authReturn';
import { isStandalone } from '../start';
import { useBackup } from './BackupUi';
import { Dialog } from './ui';

const ICON = './icons/icon-192.png';

export function AppIcon({ size = 44 }: { size?: number }) {
  return <img className="app-icon" src={ICON} width={size} height={size} alt="" aria-hidden decoding="async" />;
}

const Step = ({ n, icon, children }: { n: number; icon: ReactNode; children: ReactNode }) => (
  <li className="ig-step">
    <span className="ig-num" aria-hidden>
      {n}
    </span>
    <span className="ig-icon" aria-hidden>
      {icon}
    </span>
    <span className="ig-text">{children}</span>
  </li>
);

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);
export const ShareIcon = () =>
  svg(
    <>
      <path d="M12 15V3m0 0L8 7m4-4l4 4" />
      <path d="M8 10H6.5A1.5 1.5 0 005 11.5v8A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5v-8a1.5 1.5 0 00-1.5-1.5H16" />
    </>,
  );
const CompassIcon = () =>
  svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>,
  );
const AddIcon = () =>
  svg(
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>,
  );
const ToggleIcon = () =>
  svg(
    <>
      <rect x="3" y="7" width="18" height="10" rx="5" />
      <circle cx="16" cy="12" r="3" fill="currentColor" stroke="none" />
    </>,
  );

/** Gast mit eigenen Dokumenten in Safari? Dann vorher auf getrennte Speicher hinweisen. */
function guestWork(): number {
  return allDocs().filter((d) => !d.sample && !d.deletedAt && d.ownerId === null).length;
}

function IpadSteps() {
  return (
    <>
      <ol className="ig-steps">
        <Step n={1} icon={<CompassIcon />}>
          Öffne Scriptavelle in Safari.
        </Step>
        <Step n={2} icon={<ShareIcon />}>
          Tippe auf <strong>Teilen</strong> – das Quadrat mit dem Pfeil nach oben.
        </Step>
        <Step n={3} icon={<AddIcon />}>
          Wähle <strong>„Zum Home-Bildschirm“</strong>. Je nach Version findest du die Aktion unter „Mehr“ oder „Mehr anzeigen“.
        </Step>
        <Step n={4} icon={<ToggleIcon />}>
          Aktiviere <strong>„Als Web-App öffnen“</strong>, falls die Option angezeigt wird. Tippe auf <strong>„Hinzufügen“</strong>.
        </Step>
      </ol>
      <p className="ig-done">Öffne jetzt das Scriptavelle-Symbol auf deinem Home-Bildschirm.</p>
      <p className="hint ig-school">
        Fehlt „Zum Home-Bildschirm“? Auf iPads, die von der Schule verwaltet werden, kann die Aktion gesperrt sein. Scriptavelle funktioniert in Safari trotzdem weiter.
      </p>
    </>
  );
}

/** Die Anleitung als Sheet. */
export function InstallGuideSheet({ onClose }: { onClose: () => void }) {
  const pwa = usePwa();
  const auth = useAuth();
  const sync = useSync();
  const standalone = isStandalone();
  const ios = isIos();
  const [showIpad, setShowIpad] = useState(ios);
  const work = guestWork();
  const [stage, setStage] = useState<'prep' | 'steps'>(() => (!standalone && work > 0 && auth.status !== 'signed-in' ? 'prep' : 'steps'));
  const backup = useBackup();
  const [installMsg, setInstallMsg] = useState<string | null>(null);

  return (
    <Dialog title="Scriptavelle auf den Home-Bildschirm" onClose={onClose} className="install-guide">
      <div className="ig-head">
        <AppIcon size={52} />
        <div>
          <strong>Scriptavelle mit einem Tipp öffnen</strong>
          <p className="hint">Direkt vom Home-Bildschirm starten – im eigenen Fenster, ohne Browserleiste.</p>
        </div>
      </div>

      {standalone ? (
        <p className="form-msg ok" role="status">
          Als Web-App geöffnet. Du nutzt Scriptavelle bereits vom Home-Bildschirm.
        </p>
      ) : stage === 'prep' ? (
        <div className="ig-prep" data-stage="prep">
          <h3 className="ig-prep-title">Deine Dokumente mitnehmen</h3>
          <p>
            {auth.status === 'disabled'
              ? 'Deine lokalen Dokumente können in Safari bleiben. Nimm sie per Sicherung mit.'
              : 'Deine lokalen Dokumente können in Safari bleiben. Nimm sie per Sicherung mit oder synchronisiere sie mit einem kostenlosen Konto.'}
          </p>
          <p className="hint">
            Safari und die Web-App auf dem Home-Bildschirm haben getrennte Speicher. {work === 1 ? '1 Dokument liegt' : `${work} Dokumente liegen`} derzeit nur hier in
            Safari.
          </p>
          <div className="button-row">
            <button type="button" className="btn btn-secondary" onClick={() => void backup.save()} disabled={!!backup.busy} data-action="ig-backup">
              {backup.busy === 'save' ? 'Sicherung wird erstellt …' : 'Sicherung speichern'}
            </button>
            {auth.status === 'signed-out' && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  onClose();
                  goToAccount('registrieren', { reopen: 'install-guide' });
                }}
              >
                Mit Konto synchronisieren
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setStage('steps')} data-action="ig-continue">
              Zur Anleitung
            </button>
          </div>
          {backup.msg && <p className={`form-msg ${backup.msg.kind}`}>{backup.msg.text}</p>}
          {backup.ui}
        </div>
      ) : (
        <div data-stage="steps">
          {auth.status === 'signed-in' && (
            <p className={`form-msg ${sync.pending > 0 || sync.status === 'error' ? 'error' : 'ok'}`}>
              {sync.pending > 0 || sync.status === 'error'
                ? `Noch nicht alles ist synchronisiert (${sync.pending} ${sync.pending === 1 ? 'Änderung' : 'Änderungen'} ausstehend). Lass Scriptavelle geöffnet, bis der Speicherstatus „synchronisiert“ zeigt.`
                : 'Deine Dokumente sind mit deinem Konto synchronisiert.'}{' '}
              In der Web-App meldest du dich einmal erneut mit demselben Konto an.
            </p>
          )}
          {pwa.canPrompt && !ios ? (
            <>
              <p>Dein Browser kann Scriptavelle direkt als App hinzufügen.</p>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    const ok = await promptInstall();
                    // Ehrlich bleiben: „angenommen“ heißt nur, dass der Browser es übernimmt
                    setInstallMsg(ok ? 'Der Browser fügt Scriptavelle hinzu. Öffne die App anschließend über ihr Symbol.' : 'Nicht hinzugefügt. Du kannst es jederzeit erneut versuchen.');
                  }}
                >
                  App hinzufügen
                </button>
              </div>
              {installMsg && (
                <p className="hint" role="status">
                  {installMsg}
                </p>
              )}
            </>
          ) : showIpad ? (
            <IpadSteps />
          ) : (
            <>
              <p>Öffne das Menü deines Browsers und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“. Nicht jeder Browser bietet das an – Scriptavelle funktioniert dann einfach weiter im Browser.</p>
              <div className="button-row">
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setShowIpad(true)}>
                  Anleitung für iPad anzeigen
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="ig-foot">
        <button type="button" className="btn btn-primary" onClick={onClose} data-action="ig-ok">
          Verstanden
        </button>
      </div>
    </Dialog>
  );
}

/** Knopf + Sheet in einem (für Einstiege, die nur „So geht’s“ brauchen). */
export function useInstallGuide() {
  const [open, setOpen] = useState(false);
  // Nach Anmeldung aus der Anleitung heraus: dort weitermachen (erst, wenn kein anderer Dialog offen ist)
  useEffect(() => {
    if (!consumeReopen('install-guide')) return;
    let n = 0;
    const t = window.setInterval(() => {
      if (document.querySelector('.modal-backdrop, [role="dialog"]') && n++ < 240) return;
      window.clearInterval(t);
      setOpen(true);
    }, 500);
    return () => window.clearInterval(t);
  }, []);
  return { open: () => setOpen(true), sheet: open ? <InstallGuideSheet onClose={() => setOpen(false)} /> : null };
}

/** Einstieg auf der Landingpage direkt bei der Startaktion (A). */
export function InstallPromoInline() {
  const g = useInstallGuide();
  if (isStandalone()) return null;
  return (
    <div className="install-promo" data-promo="landing">
      <AppIcon size={40} />
      <div className="install-promo-text">
        <strong>Scriptavelle aufs iPad holen</strong>
        <span>Direkt vom Home-Bildschirm starten.</span>
      </div>
      <button type="button" className="btn btn-secondary btn-small" onClick={g.open} data-action="install-guide">
        So geht’s
      </button>
      {g.sheet}
    </div>
  );
}
