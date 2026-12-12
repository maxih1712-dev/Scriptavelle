// Speicher- und Synchronisierungsstatus. Fünf feste Zustände, überall gleich
// benannt (docs/DESIGN_SYSTEM.md, Corporate Language): „Auf diesem Gerät
// gespeichert“, „Synchronisierung läuft“, „Synchronisiert“, „Offline“,
// „Synchronisierung fehlgeschlagen“. Nie „synchronisiert“, solange etwas aussteht.

import { useAuth } from '../backend/auth';
import { useSync, type SyncState } from '../backend/sync';
import { navigate, routes } from '../router';

const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export type SaveKind = 'local' | 'syncing' | 'cloud' | 'offline' | 'failed';

export const SAVE_LABELS: Record<SaveKind, string> = {
  local: 'Auf diesem Gerät gespeichert',
  syncing: 'Synchronisierung läuft',
  cloud: 'Synchronisiert',
  offline: 'Offline',
  failed: 'Synchronisierung fehlgeschlagen',
};

/** Zustand für ein Konto (signedIn) oder ein Gastgerät. */
export function saveKind(s: SyncState, signedIn: boolean): SaveKind {
  if (!signedIn || s.status === 'off') return 'local';
  if (s.status === 'syncing') return 'syncing';
  if (s.status === 'offline') return 'offline';
  if (s.status === 'error') return 'failed';
  if (s.status === 'idle' && !s.pending && s.lastSync) return 'cloud';
  return 'local';
}

function detail(kind: SaveKind, s: SyncState): string {
  switch (kind) {
    case 'syncing':
      return 'Deine Änderungen werden gerade übertragen. Sie sind bereits auf diesem Gerät gespeichert.';
    case 'cloud':
      return s.lastSync ? `Alle Änderungen synchronisiert · zuletzt ${timeFmt.format(s.lastSync)}.` : 'Alle Änderungen synchronisiert.';
    case 'offline':
      return `Du bist offline. Deine Änderungen sind auf diesem Gerät gespeichert${s.pending ? ` (${s.pending} ${s.pending === 1 ? 'Änderung wartet' : 'Änderungen warten'} auf die Übertragung)` : ''}.`;
    case 'failed':
      return `${(s.error ?? 'Unbekannter Fehler').replace(/\.$/, '')}. Deine Änderungen sind auf diesem Gerät gespeichert. Tippe in „Mein Konto“ auf „Jetzt synchronisieren“, um es erneut zu versuchen.`;
    default:
      return s.status === 'paused'
        ? 'Synchronisierung pausiert (Wartung). Alles bleibt auf diesem Gerät gespeichert.'
        : s.status === 'off'
          ? 'Auf diesem Gerät gespeichert. Ohne Konto bleiben deine Dokumente auf diesem Gerät.'
          : `Auf diesem Gerät gespeichert. ${s.pending ? 'Die Synchronisierung startet gleich.' : 'Die Synchronisierung startet, sobald eine Verbindung besteht.'}`;
  }
}

export function SyncStatusText({ state }: { state: SyncState }) {
  const kind = saveKind(state, state.status !== 'off');
  return (
    <>
      <strong>{SAVE_LABELS[kind]}</strong> – {detail(kind, state)}
    </>
  );
}

function Icon({ kind }: { kind: SaveKind }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (kind) {
    case 'cloud':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z" {...p} />
          <path d="M9.5 13.2l1.8 1.8 3.4-3.6" {...p} />
        </svg>
      );
    case 'syncing':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden className="spin">
          <path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6M18 3v4h-4M6 21v-4h4" {...p} />
        </svg>
      );
    case 'offline':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <path d="M7 18h10a4 4 0 0 0 1.5-.3M20.6 15A4 4 0 0 0 17.6 10a6 6 0 0 0-8.3-4.7M6.4 8.6A4.5 4.5 0 0 0 7 18M3 3l18 18" {...p} />
        </svg>
      );
    case 'failed':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 4l9 16H3z M12 10v4 M12 17.2v.1" {...p} />
        </svg>
      );
    default:
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
          <rect x="6" y="3" width="12" height="18" rx="2.5" {...p} />
          <path d="M10.5 17.5h3" {...p} />
        </svg>
      );
  }
}

/**
 * Statusanzeige für Bibliothek und Editor. `local` überschreibt den Sync-Status
 * für den Moment des lokalen Speicherns (z. B. „Wird gespeichert …“).
 */
export function SyncBadge({ compact = false, local, saveState }: { compact?: boolean; local?: { label: string; tone: 'busy' | 'error' | 'warn' } | null; saveState?: string }) {
  const auth = useAuth();
  const s = useSync();
  const signedIn = auth.status === 'signed-in';
  const kind = saveKind(s, signedIn);
  const label = local?.label ?? SAVE_LABELS[kind];
  const cls = local ? `local-${local.tone}` : kind;
  return (
    <button
      type="button"
      className={`sync-badge ${cls}${compact ? ' compact' : ''}`}
      onClick={() => navigate(signedIn ? routes.account() : routes.settings())}
      title={local ? label : detail(kind, s)}
      aria-label={`Speicherstatus: ${label}`}
      data-save={saveState}
      data-kind={kind}
    >
      <Icon kind={local?.tone === 'error' ? 'failed' : local?.tone === 'busy' ? 'syncing' : kind} />
      <span className="sync-label" aria-live="polite">
        {label}
      </span>
    </button>
  );
}
