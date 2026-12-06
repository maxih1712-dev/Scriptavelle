import { useState } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { Dialog, Segmented, Toggle } from '../components/ui';
import { clearLocalLibrary, exportLibrary } from '../data/docs';
import { DEFAULT_PREFS, getPrefs, setPrefs, usePrefs, type ThemePref } from '../data/prefs';
import { downloadFile } from '../export/deliver';
import { navigate, routes } from '../router';

export function SettingsPage() {
  const prefs = usePrefs();
  const [confirmClear, setConfirmClear] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const exportAll = async () => {
    const data = { app: BRAND.product, exportedAt: new Date().toISOString(), ...exportLibrary(), prefs: getPrefs() };
    const file = new File([JSON.stringify(data, null, 2)], `${BRAND.product}-Sicherung-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    const r = await downloadFile(file);
    setMsg(r.kind === 'error' ? r.message : 'Sicherung gespeichert. Du kannst sie in der Bibliothek über „Importieren“ wieder einlesen.');
  };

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
          <Toggle label="Eröffnungsanimation zeigen" hint="Einmal pro Sitzung, kann jederzeit übersprungen werden" checked={prefs.intro} onChange={(intro) => setPrefs({ intro })} />
          <Toggle label="Ton zur Eröffnungsanimation" hint="Standardmäßig aus" checked={prefs.introSound} onChange={(introSound) => setPrefs({ introSound })} />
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
          <h2>Daten auf diesem Gerät</h2>
          <div className="button-row">
            <button type="button" className="btn btn-secondary" onClick={exportAll}>
              Alle Daten exportieren (JSON)
            </button>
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
                  setPrefs({ ...DEFAULT_PREFS });
                  setConfirmClear(false);
                  setMsg('Alle Dokumente und Einstellungen auf diesem Gerät wurden gelöscht.');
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
