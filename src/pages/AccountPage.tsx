// Konto: Registrieren, Anmelden, Passwort vergessen/ändern, Profil, Datenexport,
// Abmelden und Konto löschen. Ohne konfiguriertes Backend wird ehrlich erklärt,
// dass diese Installation ohne Konten läuft.

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { Dialog } from '../components/ui';
import { downloadFile } from '../export/deliver';
import { navigate, routes } from '../router';
import {
  deleteAccount,
  exportAccountData,
  requestPasswordReset,
  resendConfirmation,
  signIn,
  signInWithProvider,
  signUp,
  updateDisplayName,
  updateEmail,
  updatePassword,
  useAuth,
} from '../backend/auth';
import { germanError } from '../backend/client';
import { oauthProviders } from '../backend/config';
import { useRemoteConfig } from '../backend/remoteConfig';
import { signOutSafely } from '../backend/session';
import { syncNow, useSync } from '../backend/sync';
import { SyncStatusText } from '../components/SyncBadge';

const MIN_PW = 8;

function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PW) return `Mindestens ${MIN_PW} Zeichen.`;
  if (!/[A-Za-zÄÖÜäöüß]/.test(pw) || !/\d/.test(pw)) return 'Bitte Buchstaben und mindestens eine Ziffer verwenden.';
  return null;
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="simple-page">
      <header className="simple-top">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.dashboard())}>
          ‹ Bibliothek
        </button>
        <BrandLogo size={26} />
      </header>
      <main className="simple-main narrow">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}

function Status({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error)
    return (
      <p className="form-msg error" role="alert">
        {error}
      </p>
    );
  if (ok)
    return (
      <p className="form-msg ok" role="status">
        {ok}
      </p>
    );
  return null;
}

function useForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const r = await fn();
      if (r) setOk(r);
    } catch (e) {
      setError(germanError(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, ok, run, setError };
}

function OAuthButtons() {
  const f = useForm();
  if (!oauthProviders.google && !oauthProviders.apple) return null;
  return (
    <div className="oauth">
      {oauthProviders.apple && (
        <button type="button" className="btn btn-secondary wide" disabled={f.busy} onClick={() => f.run(() => signInWithProvider('apple'))}>
          Mit Apple anmelden
        </button>
      )}
      {oauthProviders.google && (
        <button type="button" className="btn btn-secondary wide" disabled={f.busy} onClick={() => f.run(() => signInWithProvider('google'))}>
          Mit Google anmelden
        </button>
      )}
      <Status error={f.error} />
      <div className="or">
        <span>oder mit E-Mail</span>
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const f = useForm();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    f.run(async () => {
      try {
        await signIn(email, pw);
        navigate(routes.dashboard());
      } catch (err) {
        setUnconfirmed(/not confirmed/i.test(String((err as Error).message)));
        throw err;
      }
    });
  };
  return (
    <form className="auth-card card-section" onSubmit={submit}>
      <OAuthButtons />
      <label className="field">
        <span>E-Mail-Adresse</span>
        <input className="text-field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Passwort</span>
        <input className="text-field" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <Status error={f.error} ok={f.ok} />
      {unconfirmed && (
        <button type="button" className="btn btn-ghost" disabled={f.busy} onClick={() => f.run(async () => (await resendConfirmation(email), 'Bestätigungsmail wurde erneut gesendet.'))}>
          Bestätigungsmail erneut senden
        </button>
      )}
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        {f.busy ? 'Anmelden …' : 'Anmelden'}
      </button>
      <div className="auth-links">
        <a href={`#/${routes.account('passwort-vergessen')}`}>Passwort vergessen?</a>
        <a href={`#/${routes.account('registrieren')}`}>Neues Konto erstellen</a>
      </div>
    </form>
  );
}

function Register() {
  const cfg = useRemoteConfig();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [age, setAge] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const f = useForm();
  if (!cfg.flags.signup)
    return (
      <div className="card-section">
        <p>Neue Registrierungen sind derzeit geschlossen. Du kannst {BRAND.product} trotzdem ohne Konto nutzen – deine Dokumente bleiben dann auf diesem Gerät.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate(routes.dashboard())}>
          Ohne Konto weiter
        </button>
      </div>
    );
  if (done)
    return (
      <div className="card-section">
        <h2>Fast geschafft</h2>
        <p>
          Wir haben eine Bestätigungsmail an <strong>{done}</strong> geschickt. Öffne den Link darin, um dein Konto zu aktivieren. Schau auch im Spam-Ordner nach.
        </p>
        <Status error={f.error} ok={f.ok} />
        <div className="button-row">
          <button type="button" className="btn btn-secondary" disabled={f.busy} onClick={() => f.run(async () => (await resendConfirmation(done), 'Bestätigungsmail wurde erneut gesendet.'))}>
            Erneut senden
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.account('anmelden'))}>
            Zur Anmeldung
          </button>
        </div>
      </div>
    );
  const problem = pw ? passwordProblem(pw) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const p = passwordProblem(pw);
    if (p) return f.setError(p);
    if (!privacy || !age) return f.setError('Bitte bestätige die beiden Punkte unten.');
    f.run(async () => {
      const r = await signUp(email, pw, name);
      if (r.needsConfirmation) setDone(email.trim());
      else navigate(routes.dashboard());
    });
  };
  return (
    <form className="auth-card card-section" onSubmit={submit}>
      <OAuthButtons />
      <label className="field">
        <span>
          Anzeigename <em>(optional)</em>
        </span>
        <input className="text-field" autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Vorname oder Spitzname genügt" />
      </label>
      <label className="field">
        <span>E-Mail-Adresse</span>
        <input className="text-field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Passwort</span>
        <input className="text-field" type="password" autoComplete="new-password" required minLength={MIN_PW} value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="pw-hint" />
        <small id="pw-hint" className={problem ? 'hint warn' : 'hint'}>
          {problem ?? `Mindestens ${MIN_PW} Zeichen mit Buchstaben und Ziffern.`}
        </small>
      </label>
      <label className="check">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
        <span>
          Ich habe die <a href={`#/${routes.legal('datenschutz')}`}>Datenschutzerklärung</a> und die <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a> gelesen.
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        <span>Ich bin mindestens 16 Jahre alt – oder meine Eltern bzw. Erziehungsberechtigten sind einverstanden.</span>
      </label>
      <Status error={f.error} />
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        {f.busy ? 'Konto wird erstellt …' : 'Konto erstellen'}
      </button>
      <p className="hint">
        Wir speichern nur, was für dein Konto nötig ist: E-Mail-Adresse, optionalen Anzeigenamen und die Inhalte, die du synchronisierst. Keine Werbung, kein Tracking.
      </p>
      <div className="auth-links">
        <a href={`#/${routes.account('anmelden')}`}>Ich habe schon ein Konto</a>
      </div>
    </form>
  );
}

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const f = useForm();
  return (
    <form
      className="auth-card card-section"
      onSubmit={(e) => {
        e.preventDefault();
        f.run(async () => {
          await requestPasswordReset(email);
          return 'Falls ein Konto mit dieser Adresse existiert, ist jetzt eine E-Mail mit einem Link zum Zurücksetzen unterwegs.';
        });
      }}
    >
      <p>Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegen kannst.</p>
      <label className="field">
        <span>E-Mail-Adresse</span>
        <input className="text-field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        Link senden
      </button>
      <div className="auth-links">
        <a href={`#/${routes.account('anmelden')}`}>Zurück zur Anmeldung</a>
      </div>
    </form>
  );
}

function NewPassword({ afterReset }: { afterReset?: boolean }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const f = useForm();
  return (
    <form
      className="auth-card card-section"
      onSubmit={(e) => {
        e.preventDefault();
        const p = passwordProblem(pw);
        if (p) return f.setError(p);
        if (pw !== pw2) return f.setError('Die beiden Passwörter stimmen nicht überein.');
        f.run(async () => {
          await updatePassword(pw);
          setPw('');
          setPw2('');
          return 'Dein Passwort wurde geändert.';
        });
      }}
    >
      {afterReset ? <h2>Neues Passwort festlegen</h2> : <h2>Passwort ändern</h2>}
      <label className="field">
        <span>Neues Passwort</span>
        <input className="text-field" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <label className="field">
        <span>Wiederholen</span>
        <input className="text-field" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </label>
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-primary" disabled={f.busy}>
        Passwort speichern
      </button>
    </form>
  );
}

function Profile() {
  const auth = useAuth();
  const sync = useSync();
  const [name, setName] = useState(auth.displayName);
  const [email, setEmail] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [unsynced, setUnsynced] = useState(false);
  const nameForm = useForm();
  const emailForm = useForm();
  const dataForm = useForm();
  const outForm = useForm();
  useEffect(() => setName(auth.displayName), [auth.displayName]);

  const logout = (force = false) =>
    outForm.run(async () => {
      const r = await signOutSafely(force);
      if (r === 'unsynced') setUnsynced(true);
      else navigate(routes.dashboard());
    });

  return (
    <>
      {auth.recovery && <NewPassword afterReset />}
      <section className="card-section">
        <h2>Profil</h2>
        <p className="muted">
          Angemeldet als <strong>{auth.user?.email}</strong>
        </p>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            nameForm.run(async () => (await updateDisplayName(name), 'Gespeichert.'));
          }}
        >
          <label className="field">
            <span>Anzeigename</span>
            <input className="text-field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-secondary" disabled={nameForm.busy || name === auth.displayName}>
            Speichern
          </button>
        </form>
        <Status error={nameForm.error} ok={nameForm.ok} />
      </section>

      <section className="card-section">
        <h2>Synchronisierung</h2>
        <p>
          <SyncStatusText state={sync} />
        </p>
        {sync.conflicts > 0 && (
          <p className="hint">
            {sync.conflicts === 1 ? 'Ein Dokument wurde' : `${sync.conflicts} Dokumente wurden`} gleichzeitig auf einem anderen Gerät geändert. Deine Fassung von diesem Gerät liegt als „(Konflikt – dieses
            Gerät)“ in der Bibliothek – es ist nichts verloren gegangen.
          </p>
        )}
        <div className="button-row">
          <button type="button" className="btn btn-secondary" onClick={() => void syncNow()} disabled={sync.status === 'syncing'}>
            Jetzt synchronisieren
          </button>
        </div>
      </section>

      {!auth.recovery && <NewPassword />}

      <section className="card-section">
        <h2>E-Mail-Adresse ändern</h2>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            emailForm.run(async () => (await updateEmail(email), 'Bitte bestätige die Änderung über die Links, die wir an die alte und die neue Adresse geschickt haben.'));
          }}
        >
          <label className="field">
            <span>Neue E-Mail-Adresse</span>
            <input className="text-field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-secondary" disabled={emailForm.busy}>
            Ändern
          </button>
        </form>
        <Status error={emailForm.error} ok={emailForm.ok} />
      </section>

      <section className="card-section">
        <h2>Deine Daten</h2>
        <p>Lade alle Daten deines Kontos herunter: Profil, Dokumente mit Verlauf, Ordner, Einstellungen und eigene Handschriften.</p>
        <div className="button-row">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={dataForm.busy}
            onClick={() =>
              dataForm.run(async () => {
                const data = await exportAccountData();
                const file = new File([JSON.stringify(data, null, 2)], `${BRAND.product}-Kontodaten-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
                const r = await downloadFile(file);
                if (r.kind === 'error') throw new Error(r.message);
                return 'Export gespeichert.';
              })
            }
          >
            Daten exportieren (JSON)
          </button>
        </div>
        <Status error={dataForm.error} ok={dataForm.ok} />
      </section>

      <section className="card-section">
        <h2>Abmelden</h2>
        <p>Vor dem Abmelden wird alles hochgeladen. Danach werden die Kopien deines Kontos von diesem Gerät entfernt – praktisch auf geteilten iPads.</p>
        <div className="button-row">
          <button type="button" className="btn btn-secondary" disabled={outForm.busy} onClick={() => logout()}>
            {outForm.busy ? 'Wird abgemeldet …' : 'Abmelden'}
          </button>
        </div>
        <Status error={outForm.error} />
      </section>

      <section className="card-section danger-zone">
        <h2>Konto löschen</h2>
        <p>Löscht dein Konto und alle in der Cloud gespeicherten Daten endgültig. Das kann nicht rückgängig gemacht werden. Exportiere vorher deine Daten, wenn du sie behalten möchtest.</p>
        <div className="button-row">
          <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
            Konto löschen …
          </button>
        </div>
      </section>

      {unsynced && (
        <Dialog
          title="Noch nicht alles hochgeladen"
          onClose={() => setUnsynced(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setUnsynced(false)}>
                Abbrechen
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => (setUnsynced(false), logout(true))}>
                Trotzdem abmelden
              </button>
            </>
          }
        >
          <p>Einige Änderungen konnten noch nicht hochgeladen werden ({sync.error ?? 'keine Verbindung'}).</p>
          <p>Wenn du dich trotzdem abmeldest, bleiben sie verborgen auf diesem Gerät und werden hochgeladen, sobald du dich hier wieder anmeldest.</p>
        </Dialog>
      )}

      {confirmDelete && (
        <Dialog
          title="Konto endgültig löschen?"
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleteText.trim().toUpperCase() !== 'LÖSCHEN' || dataForm.busy}
                onClick={() =>
                  dataForm.run(async () => {
                    const uid = auth.user?.id;
                    await deleteAccount();
                    if (uid) {
                      const { removeOwnerData } = await import('../data/docs');
                      await removeOwnerData(uid);
                    }
                    setConfirmDelete(false);
                    navigate(routes.dashboard());
                  })
                }
              >
                Endgültig löschen
              </button>
            </>
          }
        >
          <p>Alle Dokumente, Ordner, Versionen, Einstellungen und Handschriften deines Kontos werden gelöscht. Dokumente, die du ohne Konto auf diesem Gerät angelegt hast, bleiben erhalten.</p>
          <label className="field">
            <span>Tippe LÖSCHEN zur Bestätigung</span>
            <input className="text-field" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" data-autofocus />
          </label>
          <Status error={dataForm.error} />
        </Dialog>
      )}
    </>
  );
}

export function AccountPage({ tab }: { tab: string }) {
  const auth = useAuth();
  if (auth.status === 'disabled')
    return (
      <Shell title="Konto">
        <section className="card-section">
          <h2>Ohne Konto nutzbar</h2>
          <p>
            In dieser Installation ist kein Konto-Server eingerichtet. {BRAND.product} funktioniert trotzdem vollständig: Deine Dokumente, Einstellungen und Handschriften werden auf diesem Gerät gespeichert.
          </p>
          <p className="hint">Sichere wichtige Dokumente regelmäßig über Einstellungen → „Alle Daten exportieren“.</p>
          <div className="button-row">
            <button type="button" className="btn btn-primary" onClick={() => navigate(routes.dashboard())}>
              Zur Bibliothek
            </button>
          </div>
        </section>
      </Shell>
    );
  if (auth.status === 'loading') return <div className="page-loading">Konto wird geladen …</div>;
  if (auth.status === 'signed-in') return <Shell title={auth.displayName ? `Hallo, ${auth.displayName}` : 'Dein Konto'}>{<Profile />}</Shell>;
  switch (tab) {
    case 'registrieren':
      return (
        <Shell title="Konto erstellen">
          <p className="lead">Mit Konto sind deine Dokumente, Handschriften und Einstellungen auf allen Geräten dabei.</p>
          <Register />
        </Shell>
      );
    case 'passwort-vergessen':
      return (
        <Shell title="Passwort vergessen">
          <ForgotPassword />
        </Shell>
      );
    default:
      return (
        <Shell title="Anmelden">
          <p className="lead">Melde dich an, um deine Dokumente auf allen Geräten zu synchronisieren. Ohne Konto bleibt alles auf diesem Gerät.</p>
          <Login />
        </Shell>
      );
  }
}
