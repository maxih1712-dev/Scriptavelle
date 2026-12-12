// Konto: Registrieren, Anmelden, Passwort vergessen/ändern, Profil, Datenexport,
// Abmelden und Konto löschen. Ohne konfiguriertes Backend wird ehrlich erklärt,
// dass diese Installation ohne Konten läuft.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { Avatar } from '../components/AccountButton';
import { Dialog } from '../components/ui';
import { WritingSheet } from '../components/WritingSheet';
import { downloadFile } from '../export/deliver';
import { navigate, routes } from '../router';
import {
  deleteAccount,
  exportAccountData,
  myAccessLog,
  mySupportShares,
  mfaVerify,
  recoverWithCode,
  register,
  removeAvatar,
  requestPasswordReset,
  resendConfirmation,
  revokeSupportShare,
  shareWithSupport,
  signIn,
  signInWithProvider,
  signOut,
  updateDisplayName,
  uploadAvatar,
  useAuth,
  type SupportShare,
} from '../backend/auth';
import { oauthProviders } from '../backend/config';
import { useRemoteConfig } from '../backend/remoteConfig';
import { signOutSafely } from '../backend/session';
import { syncNow, useSync } from '../backend/sync';
import { SyncStatusText } from '../components/SyncBadge';
import { Captcha } from '../components/account/Captcha';
import { MIN_PW, PasswordField, passwordProblem, Status, StrengthMeter, UsernameField, useForm } from '../components/account/fields';
import { RecoveryCodeDialog, SecuritySection } from '../components/account/Security';
import { allDocs } from '../data/docs';
import { cancelAuth, finishAuth, peekReturn } from '../data/authReturn';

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

function AuthLayout({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  const back = peekReturn();
  return (
    <div className="auth-page">
      <aside className="auth-art">
        <div className="auth-art-inner">
          <WritingSheet showTabs={false} className="auth-sheet" label="Heftseite, die gerade von Hand beschrieben wird" />
          <p className="auth-claim">
            Deine Worte. <em>Deine Handschrift.</em>
          </p>
        </div>
      </aside>
      <main className="auth-main">
        <header className="auth-top">
          <a href="#/willkommen" className="auth-logo" aria-label={`${BRAND.product} – Startseite`}>
            <BrandLogo size={28} />
          </a>
          <button type="button" className="btn btn-ghost btn-small" onClick={cancelAuth} data-action="auth-cancel">
            {back ? `‹ ${back.label}` : 'Ohne Konto weiter ›'}
          </button>
        </header>
        <div className="auth-form-wrap">
          <h1>{title}</h1>
          {lead && <p className="lead">{lead}</p>}
          {back?.docTitle && (
            <p className="auth-return" role="note" data-return>
              „{back.docTitle}“ ist auf diesem Gerät gespeichert. Danach geht es dort weiter.
            </p>
          )}
          {children}
        </div>
        <footer className="auth-foot">
          <a href={`#/${routes.legal('datenschutz')}`}>Datenschutz</a>
          <a href={`#/${routes.legal('impressum')}`}>Impressum</a>
          <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a>
        </footer>
      </main>
    </div>
  );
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
        <span>oder</span>
      </div>
    </div>
  );
}

function MfaPrompt() {
  const [code, setCode] = useState('');
  const f = useForm();
  return (
    <form
      className="auth-card card-section"
      onSubmit={(e) => {
        e.preventDefault();
        f.run(async () => {
          await mfaVerify(code);
          finishAuth();
        });
      }}
    >
      <p>Öffne deine Authenticator-App und gib den aktuellen sechsstelligen Code für {BRAND.product} ein.</p>
      <label className="field">
        <span>Bestätigungscode</span>
        <input className="text-field code-field" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required value={code} onChange={(e) => setCode(e.target.value)} data-autofocus />
      </label>
      <Status error={f.error} />
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        {f.busy ? 'Wird geprüft …' : 'Bestätigen'}
      </button>
      <button type="button" className="btn btn-ghost wide" onClick={() => void signOut()}>
        Abbrechen und abmelden
      </button>
    </form>
  );
}

function Login() {
  const [ident, setIdent] = useState('');
  const [pw, setPw] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [remember, setRemember] = useState(true);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const f = useForm();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    f.run(async () => {
      try {
        const r = await signIn(ident, pw, remember, captcha ?? undefined);
        if (r === 'ok') finishAuth();
      } catch (err) {
        setUnconfirmed(/bestätige zuerst|not confirmed/i.test(String((err as Error).message)) && ident.includes('@'));
        throw err;
      } finally {
        setCaptcha(null);
        setCaptchaKey((k) => k + 1);
      }
    });
  };
  return (
    <form className="auth-card card-section" onSubmit={submit}>
      <OAuthButtons />
      <label className="field">
        <span>Benutzername oder E-Mail-Adresse</span>
        <input
          className="text-field"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          value={ident}
          onChange={(e) => setIdent(e.target.value)}
        />
      </label>
      <PasswordField label="Passwort" name="password" autoComplete="current-password" value={pw} onChange={setPw} />
      <div className="auth-row">
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Angemeldet bleiben</span>
        </label>
        <a href={`#/${routes.account('passwort-vergessen')}`}>Passwort vergessen?</a>
      </div>
      <Captcha key={captchaKey} onToken={setCaptcha} />
      <Status error={f.error} ok={f.ok} />
      {unconfirmed && (
        <button type="button" className="btn btn-ghost" disabled={f.busy} onClick={() => f.run(async () => (await resendConfirmation(ident), 'Bestätigungsmail wurde erneut gesendet.'))}>
          Bestätigungsmail erneut senden
        </button>
      )}
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        {f.busy ? 'Anmelden …' : 'Anmelden'}
      </button>
      <p className="auth-switch">
        Noch kein Konto? <a href={`#/${routes.account('registrieren')}`}>Kostenlos registrieren</a>
      </p>
    </form>
  );
}

// Profilbild aus der Registrierung bis nach dem Code-Dialog vormerken
let pendingAvatar: File | null = null;

function Register() {
  const cfg = useRemoteConfig();
  const [username, setUsernameV] = useState('');
  const [nameOk, setNameOk] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [website, setWebsite] = useState(''); // Honigtopf für Bots
  const [privacy, setPrivacy] = useState(false);
  const [age, setAge] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [done, setDone] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const f = useForm();
  if (!cfg.flags.signup)
    return (
      <div className="card-section">
        <p>Neue Registrierungen sind derzeit geschlossen. Du kannst {BRAND.product} trotzdem ohne Konto nutzen – deine Dokumente bleiben dann auf diesem Gerät.</p>
        <button type="button" className="btn btn-primary" onClick={cancelAuth}>
          Ohne Konto weiter
        </button>
      </div>
    );
  if (done)
    return (
      <div className="card-section">
        <h2>Fast geschafft</h2>
        <p>
          Wir haben eine Bestätigungsmail an <strong>{done}</strong> geschickt. Öffne den Link darin, um dein Konto zu aktivieren. Schau auch im Spam-Ordner nach. Danach kannst du dich mit deinem Benutzernamen oder der
          E-Mail-Adresse anmelden.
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (website) return f.setError('Das hat nicht geklappt.');
    if (!nameOk) return f.setError('Bitte wähle einen verfügbaren Benutzernamen.');
    const p = passwordProblem(pw, username);
    if (p) return f.setError(p);
    if (pw !== pw2) return f.setError('Die beiden Passwörter stimmen nicht überein.');
    if (!privacy || !age) return f.setError('Bitte bestätige die beiden Punkte unten.');
    f.run(async () => {
      try {
        const r = await register({ username, password: pw, email, displayName: name, captchaToken: captcha ?? undefined });
        if (r.needsConfirmation) setDone(email.trim());
        else pendingAvatar = avatar;
      } finally {
        setCaptcha(null);
        setCaptchaKey((k) => k + 1);
      }
    });
  };
  return (
    <form className="auth-card card-section" onSubmit={submit} noValidate={false}>
      <OAuthButtons />
      <UsernameField value={username} onChange={setUsernameV} onValid={setNameOk} />
      <PasswordField label="Passwort" name="new-password" autoComplete="new-password" minLength={MIN_PW} value={pw} onChange={setPw} />
      <StrengthMeter password={pw} username={username} />
      <PasswordField label="Passwort wiederholen" name="confirm-password" autoComplete="new-password" value={pw2} onChange={setPw2} />
      {pw2 && pw !== pw2 && <small className="hint warn">Die Passwörter stimmen noch nicht überein.</small>}
      <details className="auth-more" open={moreOpen} onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)} data-more>
        <summary>
          E-Mail, Anzeigename, Profilbild <em>(optional)</em>
        </summary>
        <label className="field">
          <span>
            E-Mail-Adresse <em>(optional)</em>
          </span>
          <input className="text-field" type="email" autoComplete="email" autoCapitalize="none" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <small className="hint">
            {email.trim()
              ? 'Wir schicken dir einen Bestätigungslink. Damit kannst du ein vergessenes Passwort per E-Mail zurücksetzen.'
              : 'Ohne E-Mail-Adresse erhältst du nach der Registrierung einen Wiederherstellungscode. Eine Adresse kannst du jederzeit nachtragen.'}
          </small>
        </label>
        <label className="field">
          <span>
            Anzeigename <em>(optional)</em>
          </span>
          <input className="text-field" autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Vorname oder Spitzname genügt" />
        </label>
        <div className="field">
          <span className="field-label">
            Profilbild <em>(optional)</em>
          </span>
          <div className="button-row">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => fileInput.current?.click()}>
              {avatar ? 'Anderes Bild wählen' : 'Bild auswählen'}
            </button>
            {avatar && <span className="muted">{avatar.name}</span>}
          </div>
          {avatar && email.trim() && <small className="hint">Das Bild kannst du nach der Bestätigung der E-Mail-Adresse in „Mein Konto“ hochladen.</small>}
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/heic" hidden onChange={(e) => (setAvatar(e.target.files?.[0] ?? null), (e.target.value = ''))} />
        </div>
        <small className="hint">Anzeigename und Profilbild kannst du jederzeit unter „Mein Konto“ ändern.</small>
      </details>
      <label className="hp-field" aria-hidden="true">
        Webseite
        <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
        <span>
          Ich habe die{' '}
          <a href={`#/${routes.legal('datenschutz')}`} target="_blank" rel="noopener">
            Datenschutzerklärung
          </a>{' '}
          und die{' '}
          <a href={`#/${routes.legal('nutzungsbedingungen')}`} target="_blank" rel="noopener">
            Nutzungsbedingungen
          </a>{' '}
          gelesen.
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        <span>Ich bin mindestens 16 Jahre alt – oder meine Eltern bzw. Erziehungsberechtigten sind einverstanden.</span>
      </label>
      <Captcha key={captchaKey} onToken={setCaptcha} />
      <Status error={f.error} />
      <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
        {f.busy ? 'Konto wird erstellt …' : 'Kostenlos registrieren'}
      </button>
      <p className="hint">
        Wir speichern nur, was für dein Konto nötig ist: Benutzername, optional E-Mail-Adresse und Anzeigename sowie die Inhalte, die du synchronisierst. Passwörter nur als sicherer Hash. Keine Werbung, kein Tracking.
      </p>
      <p className="auth-switch">
        Schon registriert? <a href={`#/${routes.account('anmelden')}`}>Anmelden</a>
      </p>
    </form>
  );
}

function ForgotPassword() {
  const [mode, setMode] = useState<'email' | 'code'>('code');
  const [email, setEmail] = useState('');
  const [username, setUsernameV] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const f = useForm();
  const again = () => (setCaptcha(null), setCaptchaKey((k) => k + 1));
  return (
    <div className="auth-card card-section">
      <div className="segmented" role="tablist" aria-label="Weg zur Wiederherstellung">
        <button type="button" role="tab" aria-selected={mode === 'code'} className={mode === 'code' ? 'active' : ''} onClick={() => setMode('code')}>
          Mit Wiederherstellungscode
        </button>
        <button type="button" role="tab" aria-selected={mode === 'email'} className={mode === 'email' ? 'active' : ''} onClick={() => setMode('email')}>
          Per E-Mail
        </button>
      </div>
      {mode === 'email' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            f.run(async () => {
              try {
                await requestPasswordReset(email, captcha ?? undefined);
              } finally {
                again();
              }
              return 'Falls ein Konto mit dieser Adresse existiert, ist jetzt eine E-Mail mit einem Link zum Zurücksetzen unterwegs.';
            });
          }}
        >
          <p>Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegen kannst.</p>
          <label className="field">
            <span>E-Mail-Adresse</span>
            <input className="text-field" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <Captcha key={captchaKey} onToken={setCaptcha} />
          <Status error={f.error} ok={f.ok} />
          <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
            Link senden
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const p = passwordProblem(pw, username);
            if (p) return f.setError(p);
            if (pw !== pw2) return f.setError('Die beiden Passwörter stimmen nicht überein.');
            f.run(async () => {
              try {
                await recoverWithCode(username, code, pw, captcha ?? undefined);
              } finally {
                again();
              }
            });
          }}
        >
          <p>Mit deinem Benutzernamen und dem Wiederherstellungscode legst du ein neues Passwort fest. Danach werden alle anderen Geräte abgemeldet und du erhältst einen neuen Code.</p>
          <label className="field">
            <span>Benutzername</span>
            <input className="text-field" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={username} onChange={(e) => setUsernameV(e.target.value)} />
          </label>
          <label className="field">
            <span>Wiederherstellungscode</span>
            <input
              className="text-field code-field"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <PasswordField label="Neues Passwort" autoComplete="new-password" value={pw} onChange={setPw} />
          <StrengthMeter password={pw} username={username} />
          <PasswordField label="Neues Passwort wiederholen" autoComplete="new-password" value={pw2} onChange={setPw2} />
          <Captcha key={captchaKey} onToken={setCaptcha} />
          <Status error={f.error} ok={f.ok} />
          <button type="submit" className="btn btn-primary wide" disabled={f.busy}>
            Neues Passwort festlegen
          </button>
        </form>
      )}
      <div className="auth-links">
        <a href={`#/${routes.account('anmelden')}`}>Zurück zur Anmeldung</a>
      </div>
    </div>
  );
}

function AvatarEditor() {
  const auth = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const f = useForm();
  return (
    <div className="avatar-editor">
      <Avatar size={88} className="avatar-xl" />
      <div>
        <div className="button-row">
          <button type="button" className="btn btn-secondary btn-small" disabled={f.busy} onClick={() => input.current?.click()}>
            {f.busy ? 'Wird hochgeladen …' : auth.avatarUrl ? 'Bild ändern' : 'Profilbild hochladen'}
          </button>
          {auth.avatarPath && (
            <button type="button" className="btn btn-ghost btn-small" disabled={f.busy} onClick={() => f.run(async () => (await removeAvatar(), 'Profilbild entfernt.'))}>
              Entfernen
            </button>
          )}
        </div>
        <small className="hint">JPG, PNG oder WebP. Wird quadratisch zugeschnitten und ist nur für dich sichtbar.</small>
        <Status error={f.error} ok={f.ok} />
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) f.run(async () => (await uploadAvatar(file), 'Profilbild gespeichert.'));
        }}
      />
    </div>
  );
}

function Profile({ askLogout = false }: { askLogout?: boolean }) {
  const auth = useAuth();
  const sync = useSync();
  const [name, setName] = useState(auth.displayName);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [unsynced, setUnsynced] = useState(askLogout);
  const nameForm = useForm();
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
      {auth.recovery && (
        <section className="card-section">
          <p className="form-msg ok" role="status">
            Du hast den Link zum Zurücksetzen geöffnet. Lege jetzt ein neues Passwort fest.
          </p>
        </section>
      )}
      <section className="card-section">
        <h2>Profil</h2>
        <AvatarEditor />
        <p className="muted">
          Angemeldet als <strong>{auth.user?.username ?? auth.user?.email}</strong>
          {auth.user?.username && auth.user.email ? ` · ${auth.user.email}` : ''}
          {!auth.user?.hasEmail && ' · ohne E-Mail-Adresse'}
          {auth.user && auth.user.role !== 'user' && ` · Rolle: ${auth.user.role}`}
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

      <SecuritySection />

      {!auth.recovery && <SupportSection />}

      <section className="card-section">
        <h2>Deine Daten</h2>
        <p>Lade alle Daten deines Kontos herunter: Kontoangaben, Profil, Dokumente mit Verlauf, Ordner, Einstellungen, eigene Handschriften, Support-Freigaben und das Zugriffsprotokoll.</p>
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

const ACTION_TEXT: Record<string, string> = {
  support_document_opened: 'Support hat ein freigegebenes Dokument geöffnet',
  support_share_created: 'Support-Freigabe erstellt',
  support_share_revoked: 'Support-Freigabe widerrufen',
  account_banned: 'Konto gesperrt',
  account_unbanned: 'Sperre aufgehoben',
  role_changed: 'Rolle geändert',
  sessions_revoked_by_staff: 'Sitzungen durch die Verwaltung beendet',
  sessions_revoked: 'Andere Geräte abgemeldet',
  session_revoked: 'Gerät abgemeldet',
  password_changed: 'Passwort geändert',
  recovery_code_used: 'Wiederherstellungscode verwendet',
  recovery_code_created: 'Neuer Wiederherstellungscode',
  email_added: 'E-Mail-Adresse hinzugefügt',
  username_changed: 'Benutzername geändert',
  account_created: 'Konto erstellt',
};

/** Ein Dokument zeitlich begrenzt für den Support freigeben (widerrufbar, protokolliert). */
function SupportSection() {
  const auth = useAuth();
  const [shares, setShares] = useState<SupportShare[] | null>(null);
  const [log, setLog] = useState<{ at: string; action: string; by_role: string }[]>([]);
  const [doc, setDoc] = useState('');
  const [hours, setHours] = useState(24);
  const [note, setNote] = useState('');
  const f = useForm();
  const reload = () => {
    mySupportShares().then(setShares, () => setShares([]));
    myAccessLog().then(setLog, () => setLog([]));
  };
  useEffect(reload, []);
  const uid = auth.user?.id;
  const docs = allDocs().filter((d) => d.ownerId === uid && !d.deletedAt);
  const active = (shares ?? []).filter((x) => !x.revoked_at && new Date(x.expires_at) > new Date());
  const title = (id: string) => docs.find((d) => d.id === id)?.title || 'Dokument';
  return (
    <section className="card-section">
      <h2>Support</h2>
      <p>
        Brauchst du Hilfe mit einem Dokument? Gib es gezielt für das Support-Team frei. Ohne Freigabe kann niemand deine Inhalte sehen – auch nicht die Betreiber. Jeder Zugriff wird protokolliert und ist unten
        sichtbar.
      </p>
      <form
        className="sub-form"
        onSubmit={(e) => {
          e.preventDefault();
          f.run(async () => {
            await syncNow().catch(() => undefined);
            await shareWithSupport(doc, hours, note);
            setNote('');
            reload();
            return 'Freigabe erstellt.';
          });
        }}
      >
        <label className="field">
          <span>Dokument</span>
          <select className="text-field" required value={doc} onChange={(e) => setDoc(e.target.value)}>
            <option value="">Bitte wählen …</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title || 'Ohne Titel'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Dauer</span>
          <select className="text-field" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={1}>1 Stunde</option>
            <option value={24}>24 Stunden</option>
            <option value={72}>3 Tage</option>
            <option value={168}>7 Tage</option>
          </select>
        </label>
        <label className="field">
          <span>
            Nachricht an den Support <em>(optional)</em>
          </span>
          <input className="text-field" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Was funktioniert nicht?" />
        </label>
        <Status error={f.error} ok={f.ok} />
        <button type="submit" className="btn btn-secondary" disabled={f.busy || !doc}>
          Für den Support freigeben
        </button>
      </form>
      {active.length > 0 && (
        <ul className="session-list">
          {active.map((x) => (
            <li key={x.id}>
              <span>
                <strong>{title(x.document_id)}</strong>
                <small className="muted">freigegeben bis {new Date(x.expires_at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</small>
              </span>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => f.run(async () => (await revokeSupportShare(x.id), reload(), 'Freigabe widerrufen.'))}>
                Widerrufen
              </button>
            </li>
          ))}
        </ul>
      )}
      {log.length > 0 && (
        <details className="access-log">
          <summary>Zugriffsprotokoll ({log.length})</summary>
          <ul>
            {log.map((l, i) => (
              <li key={i}>
                {new Date(l.at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} – {ACTION_TEXT[l.action] ?? l.action}
                {l.by_role !== 'user' ? ` (${l.by_role})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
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
  if (auth.status === 'mfa')
    return (
      <AuthLayout title="Zwei-Faktor-Bestätigung" lead="Dein Konto ist zusätzlich geschützt.">
        <MfaPrompt />
      </AuthLayout>
    );
  if (auth.status === 'signed-in')
    return (
      <Shell title={auth.displayName ? `Hallo, ${auth.displayName}` : 'Mein Konto'}>
        <Profile askLogout={tab === 'abmelden'} />
        <RecoveryCodeDialog
          onDone={() => {
            const file = pendingAvatar;
            pendingAvatar = null;
            if (file) void uploadAvatar(file).catch(() => undefined);
            // Aus Editor oder Anleitung gekommen: dorthin zurück
            if (peekReturn()) finishAuth(null);
          }}
        />
      </Shell>
    );
  switch (tab) {
    case 'registrieren':
      return (
        <AuthLayout title="Kostenloses Konto erstellen" lead="Nur Benutzername und Passwort – eine E-Mail-Adresse ist freiwillig. Deine Dokumente, Handschriften und Einstellungen auf allen Geräten. Ohne Abo, ohne Werbung.">
          <Register />
        </AuthLayout>
      );
    case 'passwort-vergessen':
      return (
        <AuthLayout title="Passwort vergessen">
          <ForgotPassword />
        </AuthLayout>
      );
    default:
      return (
        <AuthLayout title="Willkommen zurück" lead="Melde dich mit Benutzername oder E-Mail-Adresse an, um dort weiterzuschreiben, wo du aufgehört hast.">
          <Login />
        </AuthLayout>
      );
  }
}
