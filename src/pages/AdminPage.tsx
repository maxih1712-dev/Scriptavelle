// Administration. Alle Daten kommen aus Server-Funktionen, die das Admin-Recht
// selbst prüfen (public.is_admin()). Dokumentinhalte sind hier nicht
// erreichbar – auch nicht für Administratoren.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrandLogo } from '../components/Brand';
import { Toggle } from '../components/ui';
import { useAuth } from '../backend/auth';
import { getSupabase, germanError } from '../backend/client';
import { refreshRemoteConfig, useRemoteConfig } from '../backend/remoteConfig';
import { builtinEntries } from '../fonts/manager';
import { navigate, routes } from '../router';

interface Stats {
  users_total: number;
  users_confirmed: number;
  users_new_7d: number;
  active_1d: number;
  active_7d: number;
  active_30d: number;
  documents_total: number;
  documents_changed_7d: number;
  handwritings_total: number;
  errors_24h: number;
  feedback_open: number;
}
interface ErrorRow {
  id: number;
  message: string;
  stack: string | null;
  app_version: string | null;
  user_agent: string | null;
  route: string | null;
  created_at: string;
}
interface FeedbackRow {
  id: number;
  message: string;
  app_version: string | null;
  created_at: string;
  handled: boolean;
}

const dt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

const STAT_LABELS: [keyof Stats, string][] = [
  ['users_total', 'Konten gesamt'],
  ['users_confirmed', 'davon bestätigt'],
  ['users_new_7d', 'neu (7 Tage)'],
  ['active_1d', 'aktiv (24 h)'],
  ['active_7d', 'aktiv (7 Tage)'],
  ['active_30d', 'aktiv (30 Tage)'],
  ['documents_total', 'Dokumente'],
  ['documents_changed_7d', 'geändert (7 Tage)'],
  ['handwritings_total', 'eigene Handschriften'],
  ['errors_24h', 'Fehler (24 h)'],
  ['feedback_open', 'offene Rückmeldungen'],
];

export function AdminPage() {
  const auth = useAuth();
  const cfg = useRemoteConfig();
  const [stats, setStats] = useState<Stats | null>(null);
  const [errors, setErrors] = useState<ErrorRow[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [maintMsg, setMaintMsg] = useState(cfg.maintenance.message);
  const [announcement, setAnnouncement] = useState(cfg.announcement);
  const [openError, setOpenError] = useState<number | null>(null);
  const fonts = useMemo(() => builtinEntries(), []);

  const load = useCallback(async () => {
    const sb = await getSupabase();
    if (!sb) return;
    const [s, e, f] = await Promise.all([sb.rpc('admin_stats'), sb.rpc('admin_list_errors', { p_limit: 50 }), sb.rpc('admin_list_feedback', { p_limit: 50 })]);
    const err = s.error || e.error || f.error;
    if (err) setMsg({ kind: 'error', text: germanError(err) });
    if (s.data) setStats(s.data as Stats);
    setErrors((e.data ?? []) as ErrorRow[]);
    setFeedback((f.data ?? []) as FeedbackRow[]);
    await refreshRemoteConfig();
  }, []);

  useEffect(() => {
    if (auth.isAdmin) void load();
  }, [auth.isAdmin, load]);
  useEffect(() => {
    setMaintMsg(cfg.maintenance.message);
    setAnnouncement(cfg.announcement);
  }, [cfg.maintenance.message, cfg.announcement]);

  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const sb = await getSupabase();
    if (!sb) return;
    const { error } = await sb.rpc(fn, args);
    setMsg(error ? { kind: 'error', text: germanError(error) } : { kind: 'ok', text: ok });
    await load();
  };

  if (auth.status === 'disabled' || auth.status === 'signed-out' || (auth.status === 'signed-in' && !auth.isAdmin))
    return (
      <div className="page-empty">
        <h1>Kein Zugang</h1>
        <p>Dieser Bereich ist nur für Administratoren. Die Berechtigung wird auf dem Server geprüft.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate(routes.dashboard())}>
          Zur Bibliothek
        </button>
      </div>
    );
  if (auth.status === 'loading') return <div className="page-loading">Wird geladen …</div>;

  return (
    <div className="simple-page">
      <header className="simple-top">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.dashboard())}>
          ‹ Bibliothek
        </button>
        <BrandLogo size={26} sub="Administration" />
      </header>
      <main className="simple-main wide">
        <div className="admin-head">
          <h1>Administration</h1>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => void load()}>
            Aktualisieren
          </button>
        </div>
        {msg && <p className={`form-msg ${msg.kind}`}>{msg.text}</p>}

        <section className="card-section">
          <h2>Überblick</h2>
          <div className="stat-grid">
            {STAT_LABELS.map(([k, label]) => (
              <div key={k} className="stat">
                <strong>{stats ? stats[k].toLocaleString('de-DE') : '–'}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className="hint">Nur Zählwerte. Dokumentinhalte, Handschriften und Einstellungen einzelner Nutzer sind für Administratoren nicht einsehbar.</p>
        </section>

        <section className="card-section">
          <h2>Betrieb</h2>
          <Toggle
            label="Wartungsmodus"
            hint="Zeigt allen einen Hinweis und pausiert die Synchronisierung. Lokales Schreiben bleibt möglich."
            checked={cfg.maintenance.enabled}
            onChange={(enabled) => call('admin_set_config', { p_key: 'maintenance', p_value: { enabled, message: maintMsg } }, enabled ? 'Wartungsmodus aktiv.' : 'Wartungsmodus beendet.')}
          />
          <label className="field">
            <span>Wartungshinweis</span>
            <div className="inline-form">
              <input className="text-field" maxLength={500} value={maintMsg} onChange={(e) => setMaintMsg(e.target.value)} placeholder="z. B. Heute 20–21 Uhr Serverwartung" />
              <button type="button" className="btn btn-secondary" onClick={() => call('admin_set_config', { p_key: 'maintenance', p_value: { enabled: cfg.maintenance.enabled, message: maintMsg } }, 'Gespeichert.')}>
                Speichern
              </button>
            </div>
          </label>
          <label className="field">
            <span>Ankündigung für alle (leer = keine)</span>
            <div className="inline-form">
              <input className="text-field" maxLength={300} value={announcement} onChange={(e) => setAnnouncement(e.target.value)} />
              <button type="button" className="btn btn-secondary" onClick={() => call('admin_set_config', { p_key: 'announcement', p_value: { text: announcement } }, 'Gespeichert.')}>
                Speichern
              </button>
            </div>
          </label>
          <p className="hint">
            App-Version {__APP_VERSION__} · gebaut {dt.format(new Date(__BUILD_TIME__))}
          </p>
        </section>

        <section className="card-section">
          <h2>Funktionen</h2>
          {cfg.flagInfo.length === 0 && <p className="hint">Keine Schalter gefunden.</p>}
          {cfg.flagInfo.map((f) => (
            <Toggle key={f.key} label={f.description || f.key} hint={f.key} checked={f.enabled} onChange={(v) => call('admin_set_flag', { p_key: f.key, p_enabled: v }, 'Gespeichert.')} />
          ))}
        </section>

        <section className="card-section">
          <h2>Schriften</h2>
          <p className="hint">Ausgeblendete Schriften erscheinen nicht mehr in der Bibliothek. Dokumente, die sie bereits verwenden, bleiben unverändert.</p>
          <div className="font-admin">
            {fonts.map((f) => {
              const hidden = cfg.hiddenFonts.includes(f.id);
              return (
                <label key={f.id} className={`check${hidden ? ' off' : ''}`}>
                  <input
                    type="checkbox"
                    checked={!hidden}
                    onChange={() =>
                      call('admin_set_config', { p_key: 'hidden_fonts', p_value: hidden ? cfg.hiddenFonts.filter((x) => x !== f.id) : [...cfg.hiddenFonts, f.id] }, hidden ? `„${f.name}“ wird angezeigt.` : `„${f.name}“ ausgeblendet.`)
                    }
                  />
                  <span>{f.name}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="card-section">
          <h2>Rückmeldungen</h2>
          {feedback.length === 0 ? (
            <p className="hint">Noch keine Rückmeldungen.</p>
          ) : (
            <ul className="admin-list">
              {feedback.map((f) => (
                <li key={f.id} className={f.handled ? 'done' : ''}>
                  <div className="admin-row-head">
                    <span className="hint">
                      {dt.format(new Date(f.created_at))} · v{f.app_version ?? '?'}
                    </span>
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => call('admin_mark_feedback', { p_id: f.id, p_handled: !f.handled }, 'Gespeichert.')}>
                      {f.handled ? 'Als offen markieren' : 'Erledigt'}
                    </button>
                  </div>
                  <p className="pre">{f.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card-section">
          <div className="admin-head">
            <h2>Fehlerberichte</h2>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => call('admin_purge_errors', { p_older_than_days: 30 }, 'Ältere Berichte gelöscht.')}>
              Älter als 30 Tage löschen
            </button>
          </div>
          {errors.length === 0 ? (
            <p className="hint">Keine Fehlerberichte.</p>
          ) : (
            <ul className="admin-list">
              {errors.map((e) => (
                <li key={e.id}>
                  <button type="button" className="admin-error" onClick={() => setOpenError(openError === e.id ? null : e.id)} aria-expanded={openError === e.id}>
                    <strong>{e.message || '(ohne Meldung)'}</strong>
                    <span className="hint">
                      {dt.format(new Date(e.created_at))} · v{e.app_version ?? '?'} · {e.route ?? ''}
                    </span>
                  </button>
                  {openError === e.id && (
                    <pre className="stack">
                      {e.user_agent}
                      {'\n\n'}
                      {e.stack || 'kein Stacktrace'}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
