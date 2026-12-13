import { useCallback, useState } from 'react';
import { UpdateIntroBody } from '../components/UpdateIntro';
import { dismissUpdateIntro, UPDATE_INTRO_VERSION } from '../data/updateIntro';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { Dialog, Segmented, Toggle } from '../components/ui';
import { clearLocalLibrary } from '../data/docs';
import { BackupControls } from '../components/BackupUi';
import { DEFAULT_PREFS, setPrefs, usePrefs, type IntroMode, type ThemePref } from '../data/prefs';
import { navigate, routes } from '../router';
import { goToAccount } from '../data/authReturn';
import { useAuth } from '../backend/auth';
import { InstallSection } from '../components/PwaUi';
import { germanError } from '../backend/client';
import { sendFeedback } from '../backend/errors';
import { useRemoteConfig } from '../backend/remoteConfig';
import { forgetCursor, syncNow } from '../backend/sync';
import { replayIntro } from '../intro/introControl';

export function SettingsPage() {
  const prefs = usePrefs();
  const [confirmClear, setConfirmClear] = useState(false);
  const [whatsNew, setWhatsNew] = useState(false);
  const closeWhatsNew = useCallback(() => {
    setWhatsNew(false);
    dismissUpdateIntro();
  }, []);
  const [msg, setMsg] = useState<string | null>(null);
  const auth = useAuth();
  const cfg = useRemoteConfig();
  const [feedback, setFeedback] = useState('');
  const [fbState, setFbState] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [fbBusy, setFbBusy] = useState(false);


  return (
    <div className="simple-page">
      <header className="simple-top">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.dashboard())}>
          ‹ Bibliothek
        </button>
        <BrandLogo size={26} />
      </header>
      <main className="simple-main">
        <h1>Einstellungen</h1>
        <section className="card-section">
          <h2>Darstellung</h2>
          <Segmented<ThemePref>
            label="Farbschema"
            value={prefs.theme}
            onChange={(theme) => setPrefs({ theme })}
            options={[
              { value: 'system', label: 'Wie System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
          />
          <Segmented<IntroMode>
            label="Startanimation"
            className="intro-mode"
            value={prefs.introMode}
            onChange={(introMode) => setPrefs({ introMode, introSet: true })}
            options={[
              { value: 'auto', label: 'Einmalig', title: 'Nur beim ersten Besuch auf diesem Gerät' },
              { value: 'full', label: 'Vollständig', title: 'Vollständige Startanimation bei jedem neuen Besuch der Startseite' },
              { value: 'short', label: 'Kurz', title: 'Kurze Startanimation bei jedem neuen Besuch der Startseite' },
              ...(prefs.introMode === 'first' ? [{ value: 'first' as IntroMode, label: 'Erster Besuch', title: 'Nur beim ersten Besuch auf diesem Gerät' }] : []),
              { value: 'off', label: 'Aus', title: 'Animation deaktivieren' },
            ]}
          />
          <p className="hint">
            {
              {
                auto: 'Die Startanimation läuft nur beim ersten Besuch auf diesem Gerät. Danach startest du direkt in der Übersicht. Mit „Überspringen“ oder Esc jederzeit abbrechbar.',
                full: 'Vollständige Startanimation bei jedem neuen Besuch der Startseite im Browser, höchstens einmal pro Sitzung. Nicht in der Web-App und nicht beim direkten Öffnen eines Dokuments.',
                short: 'Kurze Startanimation (rund 2,5 Sekunden) bei jedem neuen Besuch der Startseite im Browser, höchstens einmal pro Sitzung.',
                first: 'Die Startanimation läuft nur beim allerersten Besuch auf diesem Gerät.',
                off: 'Keine Startanimation.',
              }[prefs.introMode]
            }
          </p>
          <div className="button-row">
            <button type="button" className="btn" onClick={() => replayIntro(prefs.introMode === 'short' ? 'short' : 'full')}>
              Intro erneut abspielen
            </button>
          </div>
          <Toggle label="Ton zur Startanimation" hint="Standardmäßig aus" checked={prefs.introSound} onChange={(introSound) => setPrefs({ introSound })} />
          <Toggle
            label="Weihnachtsmodus"
            hint={
              cfg.seasonal === 'off'
                ? 'Derzeit zentral ausgeschaltet.'
                : 'Leichter Schnee auf Startseite und Bibliothek (automatisch vom 1. Dezember bis 6. Januar). Nie im Editor und nie in Exporten.'
            }
            checked={!prefs.seasonalOff}
            onChange={(on) => setPrefs({ seasonalOff: !on })}
          />
        </section>
        <section className="card-section">
          <h2>Datenschutz</h2>
          <Toggle
            label="Technische Fehlerberichte senden"
            hint="Nur mit Konto: Fehlermeldung, App-Version und Browser – nie Dokumentinhalte"
            checked={prefs.errorReports}
            onChange={(errorReports) => setPrefs({ errorReports })}
          />
          <p className="hint">
            {BRAND.product} verwendet keine Werbe- oder Analyse-Tracker. Ohne Konto bleiben alle Dokumente ausschließlich auf diesem Gerät.{' '}
            <a href={`#/${routes.legal('datenschutz')}`}>Datenschutzerklärung</a>
          </p>
        </section>
        <section className="card-section">
          <h2>Konto</h2>
          {auth.status === 'disabled' && <p>Diese Installation läuft ohne Konto-Server. Alles bleibt auf diesem Gerät.</p>}
          {auth.status === 'signed-out' && (
            <>
              <p>Ohne Konto bleiben deine Dokumente auf diesem Gerät. Mit Konto synchronisierst du sie zwischen iPad, Laptop und Handy.</p>
              <div className="button-row">
                <button type="button" className="btn btn-primary" onClick={() => goToAccount('anmelden')}>
                  Anmelden
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => goToAccount('registrieren')}>
                  Konto erstellen
                </button>
              </div>
            </>
          )}
          {auth.status === 'signed-in' && (
            <>
              <p>
                Angemeldet als <strong>{auth.user?.username ?? auth.user?.email}</strong>
              </p>
              <div className="button-row">
                <button type="button" className="btn btn-secondary" onClick={() => navigate(routes.account())}>
                  Konto verwalten
                </button>
                {auth.isAdmin && (
                  <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.admin())}>
                    Administration
                  </button>
                )}
              </div>
            </>
          )}
        </section>
        {auth.status === 'signed-in' && cfg.flags.feedback && (
          <section className="card-section">
            <h2>Rückmeldung</h2>
            <p className="hint">Fehler gefunden oder eine Idee? Schreib uns – bitte keine persönlichen Daten oder Dokumentinhalte.</p>
            <textarea className="text-field textarea" rows={4} maxLength={4000} value={feedback} onChange={(e) => setFeedback(e.target.value)} aria-label="Rückmeldung" />
            <div className="button-row">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={fbBusy || !feedback.trim()}
                onClick={async () => {
                  setFbBusy(true);
                  try {
                    await sendFeedback(feedback.trim());
                    setFeedback('');
                    setFbState({ kind: 'ok', text: 'Danke! Deine Rückmeldung ist angekommen.' });
                  } catch (e) {
                    setFbState({ kind: 'error', text: germanError(e) });
                  } finally {
                    setFbBusy(false);
                  }
                }}
              >
                Senden
              </button>
            </div>
            {fbState && <p className={`form-msg ${fbState.kind}`}>{fbState.text}</p>}
          </section>
        )}
        <InstallSection />
        <section className="card-section" id="sicherung">
          <h2>Sicherung</h2>
          <p className="hint">
            Eine Sicherung ist eine Datei, die du später wieder importieren kannst – auf diesem Gerät, in der Web-App oder auf einem anderen Gerät. Sie enthält deine Dokumente, Ordner,
            eigenen Handschriften und Schriften, Schreibprofile und Papiervorlagen. Keine Zugangsdaten. Eine exportierte PDF ersetzt keine Sicherung.
          </p>
          <BackupControls />
          <div className="button-row">
            <button type="button" className="btn btn-ghost danger-text" onClick={() => setConfirmClear(true)}>
              Lokale Daten löschen …
            </button>
          </div>
          {msg && <p className="note note-info">{msg}</p>}
        </section>
        <section className="card-section">
          <h2>Über</h2>
          <p>
            {BRAND.product} · {BRAND.studio} · Version {__APP_VERSION__}
          </p>
          <div className="button-row">
            <button type="button" className="btn btn-secondary" onClick={() => navigate(routes.about())}>
              Über Scriptavelle
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setWhatsNew(true)} data-action="update-intro">
              Neu in Scriptavelle {UPDATE_INTRO_VERSION}
            </button>
          </div>
          {whatsNew && (
            <Dialog
              title={`Neu in Scriptavelle ${UPDATE_INTRO_VERSION}`}
              onClose={closeWhatsNew}
              footer={
                <button type="button" className="btn btn-primary" onClick={closeWhatsNew} data-autofocus>
                  Schließen
                </button>
              }
            >
              <UpdateIntroBody />
            </Dialog>
          )}
          <p className="links">
            <a href={`#/${routes.legal('impressum')}`}>Impressum</a> · <a href={`#/${routes.legal('datenschutz')}`}>Datenschutz</a> ·{' '}
            <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a>
          </p>
        </section>
      </main>
      {confirmClear && (
        <Dialog
          title="Lokale Daten löschen"
          onClose={() => setConfirmClear(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmClear(false)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await clearLocalLibrary();
                  // als „vom Server“ markieren, damit die leeren Einstellungen nicht das Konto überschreiben
                  setPrefs({ ...DEFAULT_PREFS }, true);
                  setConfirmClear(false);
                  if (auth.user) {
                    forgetCursor(auth.user.id);
                    void syncNow();
                    setMsg('Die Daten auf diesem Gerät wurden gelöscht. Dein Konto wird neu geladen.');
                  } else setMsg('Alle Dokumente und Einstellungen auf diesem Gerät wurden gelöscht.');
                }}
              >
                Endgültig löschen
              </button>
            </>
          }
        >
          <p>Alle Dokumente, Ordner, Favoriten und Presets auf diesem Gerät werden gelöscht. Was bereits mit deinem Konto synchronisiert ist, bleibt im Konto erhalten.</p>
        </Dialog>
      )}
    </div>
  );
}
