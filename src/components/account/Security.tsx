// „Anmeldung und Sicherheit“: Passwort, E-Mail, Wiederherstellungscode, Zwei-Faktor,
// angemeldete Geräte – plus der einmalige Dialog für den Wiederherstellungscode.

import { useEffect, useState } from 'react';
import { BRAND } from '../../branding/brand';
import {
  changePassword,
  dismissRecoveryCode,
  listSessions,
  mfaEnroll,
  mfaFactors,
  mfaUnenroll,
  mfaVerify,
  regenerateRecoveryCode,
  revokeOtherSessions,
  revokeSession,
  setUsername,
  updateEmail,
  updatePassword,
  useAuth,
  type SessionInfo,
} from '../../backend/auth';
import { downloadFile } from '../../export/deliver';
import { Dialog } from '../ui';
import { deviceName, PasswordField, passwordProblem, Status, StrengthMeter, UsernameField, useForm } from './fields';

const fmt = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** Zeigt einen neu erzeugten Wiederherstellungscode genau einmal. */
export function RecoveryCodeDialog({ onDone }: { onDone?: () => void }) {
  const auth = useAuth();
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const code = auth.recoveryCode;
  if (!code) return null;
  const who = auth.user?.username ?? '';
  const text = `${BRAND.product} – Wiederherstellungscode\nBenutzername: ${who}\nCode: ${code}\nErstellt: ${new Date().toLocaleString('de-DE')}\n\nMit Benutzername und diesem Code kannst du ein neues Passwort festlegen.\nDer Code gilt genau einmal; danach erhältst du einen neuen.\n`;
  return (
    <Dialog
      title="Dein Wiederherstellungscode"
      onClose={() => undefined}
      className="recovery-dialog"
      footer={
        <button
          type="button"
          className="btn btn-primary"
          disabled={!saved}
          onClick={() => {
            dismissRecoveryCode();
            onDone?.();
          }}
        >
          Weiter
        </button>
      }
    >
      <p>
        <strong>Bewahre diesen Code sicher auf</strong> – zum Beispiel ausgedruckt oder in einem Passwort-Manager. Ohne hinterlegte E-Mail-Adresse ist er die einzige Möglichkeit, ein vergessenes Passwort
        zurückzusetzen. Er wird nur jetzt angezeigt.
      </p>
      <p className="recovery-code" aria-label="Wiederherstellungscode">
        {code}
      </p>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            navigator.clipboard?.writeText(code).then(
              () => setMsg('Kopiert.'),
              () => setMsg('Kopieren nicht möglich – bitte abschreiben oder als Datei sichern.'),
            )
          }
        >
          Kopieren
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={async () => {
            const r = await downloadFile(new File([text], `${BRAND.product}-Wiederherstellungscode.txt`, { type: 'text/plain' }));
            setMsg(r.kind === 'error' ? r.message : 'Als Datei gesichert.');
          }}
        >
          Als Datei sichern
        </button>
      </div>
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} data-autofocus />
        <span>Ich habe den Code sicher aufbewahrt.</span>
      </label>
    </Dialog>
  );
}

function PasswordChange() {
  const auth = useAuth();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const f = useForm();
  const recovery = auth.recovery;
  return (
    <form
      className="sub-form"
      onSubmit={(e) => {
        e.preventDefault();
        const p = passwordProblem(pw, auth.user?.username ?? '');
        if (p) return f.setError(p);
        if (pw !== pw2) return f.setError('Die beiden Passwörter stimmen nicht überein.');
        f.run(async () => {
          if (recovery) await updatePassword(pw);
          else await changePassword(cur, pw);
          setCur('');
          setPw('');
          setPw2('');
          return recovery ? 'Neues Passwort gespeichert. Du bist angemeldet.' : 'Passwort geändert. Andere Geräte wurden abgemeldet.';
        });
      }}
    >
      <h3>{recovery ? 'Neues Passwort festlegen' : 'Passwort ändern'}</h3>
      {!recovery && <PasswordField label="Aktuelles Passwort" autoComplete="current-password" value={cur} onChange={setCur} />}
      <PasswordField label="Neues Passwort" autoComplete="new-password" value={pw} onChange={setPw} />
      <StrengthMeter password={pw} username={auth.user?.username ?? ''} />
      <PasswordField label="Neues Passwort wiederholen" autoComplete="new-password" value={pw2} onChange={setPw2} />
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-primary" disabled={f.busy}>
        Passwort speichern
      </button>
    </form>
  );
}

function EmailBlock() {
  const auth = useAuth();
  const acc = auth.user!;
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const f = useForm();
  if (acc.hasEmail && acc.sessionKind === 'device')
    return (
      <div className="sub-form">
        <h3>E-Mail-Adresse</h3>
        <p>
          Hinterlegt: <strong>{acc.email}</strong>
        </p>
        <p className="hint">Um die Adresse zu ändern oder die Zwei-Faktor-Bestätigung einzurichten, melde dich mit dieser E-Mail-Adresse statt mit dem Benutzernamen an.</p>
      </div>
    );
  return (
    <form
      className="sub-form"
      onSubmit={(e) => {
        e.preventDefault();
        f.run(async () => {
          await updateEmail(email, pw);
          setPw('');
          return `Fast geschafft: Öffne den Bestätigungslink, den wir an ${email.trim()} geschickt haben. Bis dahin bleibt alles wie bisher.`;
        });
      }}
    >
      <h3>{acc.hasEmail ? 'E-Mail-Adresse ändern' : 'E-Mail-Adresse hinzufügen (optional)'}</h3>
      {acc.hasEmail ? (
        <p>
          Aktuell: <strong>{acc.email}</strong>
        </p>
      ) : (
        <p className="hint">Mit E-Mail-Adresse kannst du dein Passwort auch per Link zurücksetzen und dich mit der Adresse anmelden. Dein Benutzername bleibt erhalten.</p>
      )}
      {acc.pendingEmail && (
        <p className="form-msg ok" role="status">
          Bestätigung ausstehend für <strong>{acc.pendingEmail}</strong>.
        </p>
      )}
      <label className="field">
        <span>{acc.hasEmail ? 'Neue E-Mail-Adresse' : 'E-Mail-Adresse'}</span>
        <input className="text-field" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {!acc.hasEmail && <PasswordField label="Dein Passwort zur Bestätigung" autoComplete="current-password" value={pw} onChange={setPw} />}
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-secondary" disabled={f.busy}>
        {acc.hasEmail ? 'Ändern' : 'Bestätigungslink senden'}
      </button>
    </form>
  );
}

function RecoveryBlock() {
  const auth = useAuth();
  const [pw, setPw] = useState('');
  const f = useForm();
  return (
    <form
      className="sub-form"
      onSubmit={(e) => {
        e.preventDefault();
        f.run(async () => {
          await regenerateRecoveryCode(pw);
          setPw('');
        });
      }}
    >
      <h3>Wiederherstellungscode</h3>
      <p>
        {auth.user?.hasRecoveryCode ? 'Für dein Konto ist ein Wiederherstellungscode hinterlegt.' : 'Noch kein Wiederherstellungscode hinterlegt.'}{' '}
        {!auth.user?.hasEmail && <strong>Ohne E-Mail-Adresse ist er dein einziger Weg zurück ins Konto.</strong>}
      </p>
      <p className="hint">Ein neuer Code macht den alten sofort ungültig.</p>
      <PasswordField label="Passwort zur Bestätigung" autoComplete="current-password" value={pw} onChange={setPw} />
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-secondary" disabled={f.busy}>
        {auth.user?.hasRecoveryCode ? 'Neuen Code erstellen' : 'Code erstellen'}
      </button>
    </form>
  );
}

function UsernameBlock() {
  const auth = useAuth();
  const [name, setName] = useState('');
  const [valid, setValid] = useState(false);
  const f = useForm();
  return (
    <form
      className="sub-form"
      onSubmit={(e) => {
        e.preventDefault();
        f.run(async () => {
          await setUsername(name);
          setName('');
          return 'Benutzername gespeichert.';
        });
      }}
    >
      <h3>Benutzername</h3>
      <p>
        {auth.user?.username ? (
          <>
            Aktuell: <strong>{auth.user.username}</strong> – damit meldest du dich an.
          </>
        ) : (
          'Lege einen Benutzernamen fest, um dich auch ohne E-Mail-Adresse anmelden zu können.'
        )}
      </p>
      <UsernameField label={auth.user?.username ? 'Neuer Benutzername' : 'Benutzername'} value={name} onChange={setName} onValid={setValid} />
      <Status error={f.error} ok={f.ok} />
      <button type="submit" className="btn btn-secondary" disabled={f.busy || !valid}>
        Speichern
      </button>
    </form>
  );
}

function TwoFactor() {
  const auth = useAuth();
  const acc = auth.user!;
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; status: string }[] | null>(null);
  const [enroll, setEnroll] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const f = useForm();
  const reload = () => mfaFactors().then((l) => setFactors(l), () => setFactors([]));
  useEffect(() => {
    if (acc.sessionKind === 'email') void reload();
  }, [acc.sessionKind, acc.aal]);
  if (acc.sessionKind !== 'email') return null;
  const verified = (factors ?? []).filter((x) => x.status === 'verified');
  const staffRole = acc.role !== 'user';
  return (
    <div className="sub-form">
      <h3>Zwei-Faktor-Bestätigung</h3>
      {staffRole && !acc.staff && (
        <p className="form-msg error" role="status">
          Für deine Rolle ({acc.role}) ist die Zwei-Faktor-Bestätigung Pflicht. Erst danach stehen die Verwaltungsfunktionen zur Verfügung.
        </p>
      )}
      {verified.length > 0 ? (
        <>
          <p>Aktiv: Bei der Anmeldung mit E-Mail fragen wir zusätzlich einen Code aus deiner Authenticator-App ab.</p>
          {acc.aal !== 'aal2' && <p className="hint">Diese Sitzung ist noch nicht mit dem zweiten Faktor bestätigt.</p>}
          <Status error={f.error} ok={f.ok} />
          {verified.map((x) => (
            <div key={x.id} className="button-row">
              <span className="muted">{x.friendly_name || 'Authenticator-App'}</span>
              <button type="button" className="btn btn-ghost btn-small" disabled={f.busy || acc.aal !== 'aal2'} onClick={() => f.run(async () => (await mfaUnenroll(x.id), await reload(), 'Zwei-Faktor-Bestätigung entfernt.'))}>
                Entfernen
              </button>
            </div>
          ))}
        </>
      ) : enroll ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            f.run(async () => {
              await mfaVerify(code, enroll.factorId);
              setEnroll(null);
              setCode('');
              await reload();
              return 'Zwei-Faktor-Bestätigung ist eingerichtet.';
            });
          }}
        >
          <p>Scanne den QR-Code mit einer Authenticator-App (z. B. Passwörter-App auf iPad/iPhone, Google Authenticator, 1Password) und gib danach den sechsstelligen Code ein.</p>
          <img className="mfa-qr" src={enroll.qr} alt="QR-Code für die Authenticator-App" width={180} height={180} />
          <p className="hint">
            Kein Scannen möglich? Schlüssel manuell eingeben: <code className="mfa-secret">{enroll.secret}</code>
          </p>
          <label className="field">
            <span>Sechsstelliger Code</span>
            <input className="text-field code-field" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <Status error={f.error} ok={f.ok} />
          <div className="button-row">
            <button type="submit" className="btn btn-primary" disabled={f.busy}>
              Bestätigen
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setEnroll(null)}>
              Abbrechen
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>Schützt dein Konto zusätzlich mit einem Code aus einer Authenticator-App. Für Owner, Admins und Support verpflichtend.</p>
          <Status error={f.error} ok={f.ok} />
          <button type="button" className="btn btn-secondary" disabled={f.busy || factors === null} onClick={() => f.run(async () => setEnroll(await mfaEnroll()))}>
            Einrichten
          </button>
        </>
      )}
    </div>
  );
}

function Sessions() {
  const [list, setList] = useState<SessionInfo[] | null>(null);
  const f = useForm();
  const reload = () => listSessions().then(setList, (e) => (f.setError(String(e?.message ?? e)), setList([])));
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const others = (list ?? []).filter((s) => !s.current).length;
  return (
    <div className="sub-form">
      <h3>Angemeldete Geräte</h3>
      {list === null ? (
        <p className="muted">Wird geladen …</p>
      ) : (
        <ul className="session-list">
          {list.map((s) => (
            <li key={s.id}>
              <span>
                <strong>{deviceName(s.label)}</strong>
                {s.current && <em className="chip">dieses Gerät</em>}
                <small className="muted">
                  {s.kind === 'email' ? 'E-Mail-Anmeldung' : 'Benutzername-Anmeldung'} · zuletzt aktiv {fmt(s.last_seen_at)}
                </small>
              </span>
              {!s.current && (
                <button type="button" className="btn btn-ghost btn-small" disabled={f.busy} onClick={() => f.run(async () => (await revokeSession(s.id), await reload(), 'Gerät abgemeldet.'))}>
                  Abmelden
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Status error={f.error} ok={f.ok} />
      {others > 0 && (
        <button type="button" className="btn btn-secondary" disabled={f.busy} onClick={() => f.run(async () => (await revokeOtherSessions(), await reload(), 'Alle anderen Geräte wurden abgemeldet.'))}>
          Alle anderen Geräte abmelden
        </button>
      )}
    </div>
  );
}

export function SecuritySection() {
  const auth = useAuth();
  return (
    <section className="card-section" id="sicherheit">
      <h2>Anmeldung und Sicherheit</h2>
      <PasswordChange />
      {!auth.recovery && (
        <>
          <UsernameBlock />
          <EmailBlock />
          <RecoveryBlock />
          <TwoFactor />
          <Sessions />
        </>
      )}
    </section>
  );
}
