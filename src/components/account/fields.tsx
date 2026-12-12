// Formularbausteine für Konto-Seiten: Passwortfeld mit Anzeigen/Verbergen,
// Stärkeanzeige, Benutzername mit Live-Verfügbarkeit, Statuszeile.

import { useEffect, useId, useState } from 'react';
import { germanError } from '../../backend/client';
import { USERNAME_RULES, usernameAvailable, usernameProblem } from '../../backend/auth';

export const MIN_PW = 8;

const COMMON = new Set([
  'passwort', 'password', '12345678', '123456789', '1234567890', '87654321', 'qwertz123', 'qwerty123', 'passwort1', 'password1',
  'iloveyou', 'abcdefgh', 'abc12345', 'hallo123', 'schule123', 'asdfghjk',
]);

/** Dieselben Mindestregeln wie auf dem Server (private.password_problem). */
export function passwordProblem(pw: string, username = ''): string | null {
  if (pw.length < MIN_PW) return `Mindestens ${MIN_PW} Zeichen.`;
  if (new TextEncoder().encode(pw).length > 72) return 'Höchstens 72 Byte (etwa 72 Zeichen).';
  if (username && pw.toLowerCase() === username.trim().toLowerCase()) return 'Das Passwort darf nicht dem Benutzernamen entsprechen.';
  if (/^(.)\1*$/.test(pw)) return 'Das Passwort ist zu einfach.';
  if (COMMON.has(pw.toLowerCase())) return 'Dieses Passwort ist zu verbreitet.';
  return null;
}

/** Grobe Stärke 0–4 (Länge, Zeichenarten, bekannte Muster). */
export function passwordScore(pw: string, username = ''): number {
  if (!pw || passwordProblem(pw, username)) return 0;
  const classes = [/[a-zäöüß]/, /[A-ZÄÖÜ]/, /\d/, /[^A-Za-zÄÖÜäöüß0-9]/].filter((r) => r.test(pw)).length;
  let s = 1;
  if (pw.length >= 12) s++;
  if (classes >= 2) s++;
  if (classes >= 3 && pw.length >= 10) s++;
  if (pw.length >= 16 && classes >= 2) s++;
  if (/(.)\1\1/.test(pw) || /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf)/i.test(pw)) s--;
  return Math.max(1, Math.min(4, s));
}
const LABELS = ['Zu schwach', 'Schwach', 'Mittel', 'Gut', 'Stark'];

export function StrengthMeter({ password, username }: { password: string; username?: string }) {
  if (!password) return null;
  const problem = passwordProblem(password, username);
  const score = problem ? 0 : passwordScore(password, username);
  return (
    <div className={`pw-meter s${score}`} aria-live="polite">
      <span className="pw-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= score ? 'on' : ''} />
        ))}
      </span>
      <small>
        Passwortstärke: <strong>{LABELS[score]}</strong>
        {problem ? ` – ${problem}` : score < 3 ? ' – länger ist besser, z. B. ein kurzer Satz.' : ''}
      </small>
    </div>
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  describedBy,
  minLength,
  required = true,
  name,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  describedBy?: string;
  minLength?: number;
  required?: boolean;
  name?: string;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="pw-wrap">
        <input
          id={id}
          name={name}
          className="text-field"
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
        />
        <button type="button" className="pw-toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Passwort verbergen' : 'Passwort anzeigen'} aria-pressed={show}>
          {show ? 'Verbergen' : 'Anzeigen'}
        </button>
      </span>
    </div>
  );
}

type Avail = { state: 'idle' | 'checking' | 'ok' | 'bad' | 'error'; text: string };

/** Benutzername mit entprellter Verfügbarkeitsprüfung am Server. */
export function UsernameField({ value, onChange, onValid, check = true, label = 'Benutzername' }: { value: string; onChange: (v: string) => void; onValid?: (ok: boolean) => void; check?: boolean; label?: string }) {
  const id = useId();
  const [avail, setAvail] = useState<Avail>({ state: 'idle', text: USERNAME_RULES });
  useEffect(() => {
    const v = value.trim();
    if (!v) {
      setAvail({ state: 'idle', text: USERNAME_RULES });
      onValid?.(false);
      return;
    }
    const local = usernameProblem(v);
    if (local) {
      setAvail({ state: 'bad', text: local });
      onValid?.(false);
      return;
    }
    if (!check) {
      setAvail({ state: 'ok', text: 'Format in Ordnung' });
      onValid?.(true);
      return;
    }
    setAvail({ state: 'checking', text: 'Verfügbarkeit wird geprüft …' });
    onValid?.(false);
    const t = window.setTimeout(() => {
      usernameAvailable(v).then(
        (r) => {
          setAvail(r.available ? { state: 'ok', text: `„${v.toLowerCase()}“ ist frei` } : { state: 'bad', text: r.problem ?? 'Nicht verfügbar' });
          onValid?.(r.available);
        },
        (e) => {
          setAvail({ state: 'error', text: germanError(e) });
          onValid?.(true); // Server prüft beim Absenden ohnehin
        },
      );
    }, 400);
    return () => window.clearTimeout(t);
    // onValid bewusst nicht in den Abhängigkeiten (wird bei jedem Rendern neu erzeugt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, check]);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name="username"
        className="text-field"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        maxLength={24}
        required
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\s/g, ''))}
        aria-describedby={`${id}-hint`}
        aria-invalid={avail.state === 'bad'}
      />
      <small id={`${id}-hint`} className={`hint name-hint ${avail.state}`} aria-live="polite">
        {avail.state === 'ok' ? '✓ ' : avail.state === 'bad' ? '✕ ' : ''}
        {avail.text}
      </small>
    </div>
  );
}

export function Status({ error, ok }: { error?: string | null; ok?: string | null }) {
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

export function useForm() {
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
  return { busy, error, ok, run, setError, setOk };
}

/** Geräteangabe aus dem User-Agent lesbar machen (nur Anzeige). */
export function deviceName(ua: string | null): string {
  if (!ua) return 'Unbekanntes Gerät';
  const os = /iPad/.test(ua) || (/Macintosh/.test(ua) && /Mobile\//.test(ua)) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Gerät';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${os} · ${br}`;
}
