// Verwaltung (/admin) für Owner, Admin und Support. Jede Zahl und jede Aktion kommt
// aus Server-Funktionen, die die Rolle selbst prüfen (private.assert_staff):
// Verwaltungsrechte gibt es nur mit E-Mail-Anmeldung, bestätigter Adresse und
// Zwei-Faktor-Bestätigung. Dokumentinhalte sind nur über eine vom Nutzer erteilte,
// zeitlich begrenzte Support-Freigabe lesbar – jeder Zugriff wird protokolliert.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrandLogo } from '../components/Brand';
import { Dialog, Toggle } from '../components/ui';
import { useAuth, type Role } from '../backend/auth';
import { getSupabase, germanError } from '../backend/client';
import { refreshRemoteConfig, useRemoteConfig } from '../backend/remoteConfig';
import { builtinEntries } from '../fonts/manager';
import { navigate, routes } from '../router';

interface Stats {
  users_total: number;
  users_email: number;
  users_username_only: number;
  users_confirmed: number;
  users_new_7d: number;
  active_1d: number;
  active_7d: number;
  active_30d: number;
  banned: number;
  staff: number;
  devices: number;
  documents_total: number;
  documents_changed_7d: number;
  handwritings_total: number;
  errors_24h: number;
  feedback_open: number;
  support_shares_active: number;
}
interface SystemStatus {
  db_time: string;
  postgres: string;
  schema_version: string | null;
  sessions_24h: number;
  devices_unlinked: number;
  rate_limited_keys: number;
  errors_1h: number;
  last_error_at: string | null;
  database_bytes: number;
}
interface UserRow {
  id: string;
  username: string | null;
  display_name: string;
  email: string | null;
  email_confirmed: boolean;
  role: Role;
  created_at: string;
  last_seen_at: string | null;
  banned_until: string | null;
  ban_reason: string | null;
  documents: number;
  devices: number;
}
interface AuditRow {
  id: number;
  at: string;
  actor_username: string | null;
  actor_role: string;
  action: string;
  target_username: string | null;
  details: Record<string, unknown>;
}
interface ShareRow {
  id: string;
  username: string | null;
  note: string;
  created_at: string;
  expires_at: string;
  opened: number;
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
const fmt = (iso: string | null) => (iso ? dt.format(new Date(iso)) : '–');
const RANK: Record<string, number> = { owner: 3, admin: 2, support: 1, user: 0 };
const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', support: 'Support', user: 'Nutzer' };

const STAT_LABELS: [keyof Stats, string][] = [
  ['users_total', 'Konten gesamt'],
  ['users_email', 'mit E-Mail'],
  ['users_username_only', 'nur Benutzername'],
  ['users_new_7d', 'neu (7 Tage)'],
  ['active_1d', 'aktiv (24 h)'],
  ['active_7d', 'aktiv (7 Tage)'],
  ['active_30d', 'aktiv (30 Tage)'],
  ['banned', 'gesperrt'],
  ['documents_total', 'Dokumente in der Cloud'],
  ['documents_changed_7d', 'geändert (7 Tage)'],
  ['handwritings_total', 'eigene Handschriften'],
  ['errors_24h', 'Fehler (24 h)'],
  ['feedback_open', 'offene Anfragen'],
  ['support_shares_active', 'aktive Support-Freigaben'],
];

const AUDIT_TEXT: Record<string, string> = {
  account_created: 'Konto erstellt',
  account_banned: 'Konto gesperrt',
  account_unbanned: 'Sperre aufgehoben',
  role_changed: 'Rolle geändert',
  sessions_revoked_by_staff: 'Sitzungen beendet (Verwaltung)',
  sessions_revoked: 'Andere Geräte abgemeldet',
  session_revoked: 'Gerät abgemeldet',
  password_changed: 'Passwort geändert',
  recovery_code_used: 'Wiederherstellungscode verwendet',
  recovery_code_created: 'Wiederherstellungscode erstellt',
  email_added: 'E-Mail hinzugefügt',
  username_changed: 'Benutzername geändert',
  config_changed: 'Konfiguration geändert',
  flag_changed: 'Funktionsschalter geändert',
  feedback_marked: 'Anfrage markiert',
  support_share_created: 'Support-Freigabe erstellt',
  support_share_revoked: 'Support-Freigabe widerrufen',
  support_document_opened: 'Freigegebenes Dokument geöffnet',
};

type Tab = 'overview' | 'users' | 'support' | 'ops' | 'errors' | 'audit';

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const sb = await getSupabase();
  if (!sb) throw new Error('Kein Server');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

function NoAccess({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="page-empty">
      <h1>{title}</h1>
      {children}
      <div className="button-row">
        <button type="button" className="btn btn-primary" onClick={() => navigate(routes.dashboard())}>
          Zur Bibliothek
        </button>
      </div>
    </div>
  );
}

export function AdminPage() {
  const auth = useAuth();
  const staff = auth.user?.staff ?? null;
  const rank = staff ? RANK[staff] : 0;
  const [tab, setTab] = useState<Tab>('overview');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (auth.status === 'loading') return <div className="page-loading">Wird geladen …</div>;
  if (auth.status !== 'signed-in' || !auth.user || auth.user.role === 'user')
    return (
      <NoAccess title="Kein Zugang">
        <p>Dieser Bereich ist nur für Owner, Admins und Support. Die Berechtigung wird auf dem Server geprüft.</p>
      </NoAccess>
    );
  if (!staff)
    return (
      <NoAccess title="Zusätzliche Bestätigung nötig">
        <p>
          Dein Konto hat die Rolle <strong>{ROLE_LABEL[auth.user.role]}</strong>. Verwaltungsfunktionen sind aus Sicherheitsgründen nur verfügbar, wenn du
        </p>
        <ul className="plain-list">
          <li>{auth.user.sessionKind === 'email' ? '✓' : '•'} mit deiner E-Mail-Adresse angemeldet bist (nicht mit dem Benutzernamen),</li>
          <li>{auth.user.emailConfirmed ? '✓' : '•'} die E-Mail-Adresse bestätigt hast und</li>
          <li>{auth.user.aal === 'aal2' ? '✓' : '•'} die Zwei-Faktor-Bestätigung eingerichtet und in dieser Sitzung bestätigt hast.</li>
        </ul>
        <button type="button" className="btn btn-secondary" onClick={() => navigate(routes.account())}>
          Zu „Mein Konto“ → Sicherheit
        </button>
      </NoAccess>
    );

  const tabs: [Tab, string, number][] = [
    ['overview', 'Überblick', 1],
    ['users', 'Benutzer', 1],
    ['support', 'Support', 1],
    ['ops', 'Betrieb', 2],
    ['errors', 'Fehler', 1],
    ['audit', 'Protokoll', 2],
  ];
  const say = (kind: 'ok' | 'error', text: string) => setMsg({ kind, text });
  return (
    <div className="simple-page admin-page">
      <header className="simple-top">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.dashboard())}>
          ‹ Bibliothek
        </button>
        <BrandLogo size={26} sub="Verwaltung" />
      </header>
      <main className="simple-main wide">
        <div className="admin-head">
          <h1>Verwaltung</h1>
          <span className="chip">{ROLE_LABEL[staff]}</span>
        </div>
        <nav className="segmented admin-tabs" role="tablist" aria-label="Bereiche">
          {tabs
            .filter(([, , min]) => rank >= min)
            .map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => (setTab(k), setMsg(null))}>
                {label}
              </button>
            ))}
        </nav>
        {msg && (
          <p className={`form-msg ${msg.kind}`} role={msg.kind === 'error' ? 'alert' : 'status'}>
            {msg.text}
          </p>
        )}
        {tab === 'overview' && <Overview rank={rank} say={say} />}
        {tab === 'users' && <Users rank={rank} myRole={staff} say={say} />}
        {tab === 'support' && <Support say={say} />}
        {tab === 'ops' && rank >= 2 && <Ops say={say} />}
        {tab === 'errors' && <Errors rank={rank} say={say} />}
        {tab === 'audit' && rank >= 2 && <Audit say={say} />}
      </main>
    </div>
  );
}

type Say = (kind: 'ok' | 'error', text: string) => void;

function Overview({ rank, say }: { rank: number; say: Say }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [sys, setSys] = useState<SystemStatus | null>(null);
  const load = useCallback(() => {
    rpc<Stats>('admin_stats').then(setStats, (e) => say('error', germanError(e)));
    if (rank >= 2) rpc<SystemStatus>('admin_system_status').then(setSys, (e) => say('error', germanError(e)));
  }, [rank, say]);
  useEffect(load, [load]);
  return (
    <>
      <section className="card-section">
        <div className="admin-head">
          <h2>Kennzahlen</h2>
          <button type="button" className="btn btn-ghost btn-small" onClick={load}>
            Aktualisieren
          </button>
        </div>
        <div className="stat-grid">
          {STAT_LABELS.map(([k, label]) => (
            <div key={k} className="stat">
              <strong>{stats ? Number(stats[k]).toLocaleString('de-DE') : '–'}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="hint">Echte Zählwerte direkt aus der Datenbank. Gastnutzer ohne Konto werden nicht erfasst – es gibt kein Tracking.</p>
      </section>
      {rank >= 2 && (
        <section className="card-section">
          <h2>Systemstatus</h2>
          {sys ? (
            <dl className="kv">
              <dt>Datenbankzeit</dt>
              <dd>{fmt(sys.db_time)}</dd>
              <dt>Postgres</dt>
              <dd>{sys.postgres}</dd>
              <dt>Schema-Version</dt>
              <dd>{String(sys.schema_version ?? '–').replace(/"/g, '')}</dd>
              <dt>App-Version</dt>
              <dd>
                {__APP_VERSION__} (gebaut {dt.format(new Date(__BUILD_TIME__))})
              </dd>
              <dt>Aktive Sitzungen (24 h)</dt>
              <dd>{sys.sessions_24h}</dd>
              <dt>Unverknüpfte Gerätesitzungen</dt>
              <dd>{sys.devices_unlinked}</dd>
              <dt>Gedrosselte Schlüssel (1 h)</dt>
              <dd>{sys.rate_limited_keys}</dd>
              <dt>Fehler (1 h)</dt>
              <dd>
                {sys.errors_1h} · letzter {fmt(sys.last_error_at)}
              </dd>
              <dt>Datenbankgröße</dt>
              <dd>{(sys.database_bytes / 1024 / 1024).toFixed(1)} MB</dd>
            </dl>
          ) : (
            <p className="muted">Wird geladen …</p>
          )}
        </section>
      )}
    </>
  );
}

function Users({ rank, myRole, say }: { rank: number; myRole: Role; say: Say }) {
  const auth = useAuth();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [ban, setBan] = useState<UserRow | null>(null);
  const [banDays, setBanDays] = useState(7);
  const [banReason, setBanReason] = useState('');
  const load = useCallback(
    (query: string) => rpc<UserRow[]>('admin_list_users', { p_query: query, p_limit: 100, p_offset: 0 }).then(setRows, (e) => say('error', germanError(e))),
    [say],
  );
  useEffect(() => {
    const t = window.setTimeout(() => void load(q), 300);
    return () => window.clearTimeout(t);
  }, [q, load]);
  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try {
      await rpc(fn, args);
      say('ok', ok);
    } catch (e) {
      say('error', germanError(e));
    }
    await load(q);
  };
  return (
    <section className="card-section">
      <h2>Benutzer</h2>
      <label className="field">
        <span>Suchen (Benutzername, Anzeigename{rank >= 2 ? ', E-Mail' : ''} oder Konto-ID)</span>
        <input className="text-field" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoCapitalize="none" />
      </label>
      {rows === null ? (
        <p className="muted">Wird geladen …</p>
      ) : rows.length === 0 ? (
        <p className="hint">Keine Treffer.</p>
      ) : (
        <ul className="admin-list user-list">
          {rows.map((u) => {
            const banned = u.banned_until && new Date(u.banned_until) > new Date();
            const self = u.id === auth.user?.id;
            const canManage = rank >= 2 && !self && RANK[u.role] < rank;
            return (
              <li key={u.id} className={banned ? 'banned' : ''}>
                <div className="user-main">
                  <strong>{u.username ?? '(ohne Benutzername)'}</strong>
                  {u.display_name && <span className="muted"> · {u.display_name}</span>}
                  <span className={`chip role-${u.role}`}>{ROLE_LABEL[u.role]}</span>
                  {banned && <span className="chip danger">gesperrt bis {fmt(u.banned_until)}</span>}
                </div>
                <div className="hint">
                  {u.email ? `${u.email}${u.email_confirmed ? '' : ' (unbestätigt)'}` : 'ohne E-Mail'} · seit {fmt(u.created_at)} · zuletzt {fmt(u.last_seen_at)} · {u.documents} Dokumente · {u.devices} Geräte
                </div>
                {banned && u.ban_reason && <div className="hint">Grund: {u.ban_reason}</div>}
                {(canManage || myRole === 'owner') && (
                  <div className="button-row">
                    {myRole === 'owner' && !self && (
                      <label className="inline-select">
                        <span>Rolle</span>
                        <select value={u.role} onChange={(e) => void act('admin_set_role', { p_account: u.id, p_role: e.target.value }, `Rolle von ${u.username ?? 'Konto'} geändert.`)}>
                          <option value="user">Nutzer</option>
                          <option value="support" disabled={!u.email_confirmed}>
                            Support
                          </option>
                          <option value="admin" disabled={!u.email_confirmed}>
                            Admin
                          </option>
                          <option value="owner" disabled={!u.email_confirmed}>
                            Owner
                          </option>
                        </select>
                      </label>
                    )}
                    {canManage &&
                      (banned ? (
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => void act('admin_unban', { p_account: u.id }, 'Sperre aufgehoben.')}>
                          Entsperren
                        </button>
                      ) : (
                        <button type="button" className="btn btn-ghost btn-small danger-text" onClick={() => (setBan(u), setBanReason(''), setBanDays(7))}>
                          Sperren …
                        </button>
                      ))}
                    {canManage && (
                      <button type="button" className="btn btn-ghost btn-small" onClick={() => void act('admin_revoke_sessions', { p_account: u.id }, 'Alle Sitzungen beendet.')}>
                        Sitzungen beenden
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">Rollen vergibt nur der Owner; Verwaltungsrollen setzen eine bestätigte E-Mail-Adresse voraus. Alle Aktionen werden protokolliert.</p>
      {ban && (
        <Dialog
          title={`${ban.username ?? 'Konto'} sperren`}
          onClose={() => setBan(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setBan(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  const until = new Date(Date.now() + banDays * 86400_000).toISOString();
                  const u = ban;
                  setBan(null);
                  void act('admin_ban', { p_account: u.id, p_until: until, p_reason: banReason }, `${u.username ?? 'Konto'} gesperrt.`);
                }}
              >
                Sperren
              </button>
            </>
          }
        >
          <p>Das Konto verliert sofort den Zugriff; alle Geräte werden abgemeldet. Daten bleiben erhalten.</p>
          <label className="field">
            <span>Dauer</span>
            <select className="text-field" value={banDays} onChange={(e) => setBanDays(Number(e.target.value))}>
              <option value={1}>1 Tag</option>
              <option value={7}>7 Tage</option>
              <option value={30}>30 Tage</option>
              <option value={3650}>Unbefristet (10 Jahre)</option>
            </select>
          </label>
          <label className="field">
            <span>Grund (wird dem Nutzer angezeigt)</span>
            <input className="text-field" maxLength={300} value={banReason} onChange={(e) => setBanReason(e.target.value)} data-autofocus />
          </label>
        </Dialog>
      )}
    </section>
  );
}

function Support({ say }: { say: Say }) {
  const [shares, setShares] = useState<ShareRow[] | null>(null);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [doc, setDoc] = useState<{ title: string; body: string; expires_at: string } | null>(null);
  const load = useCallback(() => {
    rpc<ShareRow[]>('support_list_shares').then(setShares, (e) => say('error', germanError(e)));
    rpc<FeedbackRow[]>('admin_list_feedback', { p_limit: 100 }).then(setFeedback, (e) => say('error', germanError(e)));
  }, [say]);
  useEffect(load, [load]);
  return (
    <>
      <section className="card-section">
        <h2>Freigegebene Dokumente</h2>
        <p className="hint">Nutzer können einzelne Dokumente zeitlich begrenzt freigeben. Jeder Zugriff wird protokolliert und ist für den Nutzer sichtbar.</p>
        {shares === null ? (
          <p className="muted">Wird geladen …</p>
        ) : shares.length === 0 ? (
          <p className="hint">Keine aktiven Freigaben.</p>
        ) : (
          <ul className="admin-list">
            {shares.map((s) => (
              <li key={s.id}>
                <div className="admin-row-head">
                  <span>
                    <strong>{s.username ?? 'Konto'}</strong>
                    <span className="hint">
                      {' '}
                      · bis {fmt(s.expires_at)} · {s.opened}× geöffnet
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() =>
                      rpc<{ title: string; body: string; expires_at: string }>('support_open_share', { p_id: s.id }).then(
                        (d) => (setDoc(d), load()),
                        (e) => say('error', germanError(e)),
                      )
                    }
                  >
                    Öffnen
                  </button>
                </div>
                {s.note && <p className="pre">{s.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card-section">
        <h2>Supportanfragen und Rückmeldungen</h2>
        {feedback.length === 0 ? (
          <p className="hint">Noch keine Anfragen.</p>
        ) : (
          <ul className="admin-list">
            {feedback.map((f) => (
              <li key={f.id} className={f.handled ? 'done' : ''}>
                <div className="admin-row-head">
                  <span className="hint">
                    {fmt(f.created_at)} · v{f.app_version ?? '?'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => rpc('admin_mark_feedback', { p_id: f.id, p_handled: !f.handled }).then(load, (e) => say('error', germanError(e)))}
                  >
                    {f.handled ? 'Als offen markieren' : 'Erledigt'}
                  </button>
                </div>
                <p className="pre">{f.message}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {doc && (
        <Dialog title={doc.title || 'Ohne Titel'} onClose={() => setDoc(null)} wide>
          <p className="hint">Nur lesen · Freigabe gültig bis {fmt(doc.expires_at)} · Zugriff wurde protokolliert.</p>
          <pre className="support-doc">{doc.body}</pre>
        </Dialog>
      )}
    </>
  );
}

function Ops({ say }: { say: Say }) {
  const cfg = useRemoteConfig();
  const [maintMsg, setMaintMsg] = useState(cfg.maintenance.message);
  const [announcement, setAnnouncement] = useState(cfg.announcement);
  const fonts = useMemo(() => builtinEntries(), []);
  useEffect(() => {
    setMaintMsg(cfg.maintenance.message);
    setAnnouncement(cfg.announcement);
  }, [cfg.maintenance.message, cfg.announcement]);
  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    try {
      await rpc(fn, args);
      say('ok', ok);
    } catch (e) {
      say('error', germanError(e));
    }
    await refreshRemoteConfig();
  };
  return (
    <>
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
            <button type="button" className="btn btn-secondary" onClick={() => call('admin_set_config', { p_key: 'announcement', p_value: { text: announcement, level: 'info' } }, 'Gespeichert.')}>
              Speichern
            </button>
          </div>
        </label>
      </section>
      <section className="card-section">
        <h2>Erscheinungsbild</h2>
        <label className="field">
          <span>Weihnachtsmodus</span>
          <select className="text-field" value={cfg.seasonal} onChange={(e) => call('admin_set_config', { p_key: 'seasonal', p_value: { mode: e.target.value } }, 'Weihnachtsmodus gespeichert.')}>
            <option value="auto">Automatisch (1. Dezember – 6. Januar)</option>
            <option value="on">Immer an</option>
            <option value="off">Aus</option>
          </select>
          <small className="hint">Dezent auf Startseite und Intro, nie im Editor oder in Exporten. Nutzer können ihn in den Einstellungen abschalten.</small>
        </label>
        <label className="field">
          <span>Intro für Erstbesucher (Standard)</span>
          <select className="text-field" value={cfg.introDefault} onChange={(e) => call('admin_set_config', { p_key: 'intro', p_value: { mode: e.target.value } }, 'Intro-Standard gespeichert.')}>
            <option value="auto">Automatisch (erster Besuch vollständig, danach kurz)</option>
            <option value="full">Immer vollständig</option>
            <option value="short">Immer kurz</option>
            <option value="off">Aus</option>
          </select>
          <small className="hint">Gilt, solange ein Nutzer in seinen Einstellungen nichts anderes gewählt hat.</small>
        </label>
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
        <p className="hint">Ausgeblendete Schriften erscheinen nicht mehr in der Auswahl. Dokumente, die sie bereits verwenden, bleiben unverändert.</p>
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
    </>
  );
}

function Errors({ rank, say }: { rank: number; say: Say }) {
  const [errors, setErrors] = useState<ErrorRow[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => rpc<ErrorRow[]>('admin_list_errors', { p_limit: 100 }).then(setErrors, (e) => say('error', germanError(e))), [say]);
  useEffect(() => void load(), [load]);
  return (
    <section className="card-section">
      <div className="admin-head">
        <h2>Fehlerberichte</h2>
        {rank >= 2 && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => rpc('admin_purge_errors', { p_older_than_days: 30 }).then(() => (say('ok', 'Ältere Berichte gelöscht.'), load()), (e) => say('error', germanError(e)))}>
            Älter als 30 Tage löschen
          </button>
        )}
      </div>
      {errors === null ? (
        <p className="muted">Wird geladen …</p>
      ) : errors.length === 0 ? (
        <p className="hint">Keine Fehlerberichte.</p>
      ) : (
        <ul className="admin-list">
          {errors.map((e) => (
            <li key={e.id}>
              <button type="button" className="admin-error" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                <strong>{e.message || '(ohne Meldung)'}</strong>
                <span className="hint">
                  {fmt(e.created_at)} · v{e.app_version ?? '?'} · {e.route ?? ''}
                </span>
              </button>
              {open === e.id && (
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
      <p className="hint">Fehlerberichte enthalten keine Nutzerkennung und keine Dokumentinhalte.</p>
    </section>
  );
}

function Audit({ say }: { say: Say }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  useEffect(() => {
    rpc<AuditRow[]>('admin_list_audit', { p_limit: 300 }).then(setRows, (e) => say('error', germanError(e)));
  }, [say]);
  return (
    <section className="card-section">
      <h2>Audit-Protokoll</h2>
      {rows === null ? (
        <p className="muted">Wird geladen …</p>
      ) : rows.length === 0 ? (
        <p className="hint">Noch keine Einträge.</p>
      ) : (
        <div className="table-scroll">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Zeit</th>
                <th>Wer</th>
                <th>Aktion</th>
                <th>Betroffen</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{fmt(r.at)}</td>
                  <td>
                    {r.actor_username ?? '–'} <span className="hint">({r.actor_role})</span>
                  </td>
                  <td>{AUDIT_TEXT[r.action] ?? r.action}</td>
                  <td>{r.target_username ?? '–'}</td>
                  <td className="hint">{Object.keys(r.details ?? {}).length ? JSON.stringify(r.details) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Einträge werden nach 400 Tagen automatisch gelöscht (täglicher Aufräumauftrag, siehe Einrichtungsanleitung).</p>
    </section>
  );
}
