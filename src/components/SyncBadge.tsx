// Anzeige des Synchronisierungsstatus (nur mit Konto).

import { useAuth } from '../backend/auth';
import { useSync, type SyncState } from '../backend/sync';
import { navigate, routes } from '../router';

const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export function SyncStatusText({ state }: { state: SyncState }) {
  switch (state.status) {
    case 'syncing':
      return <>Wird synchronisiert …</>;
    case 'offline':
      return <>Offline – Änderungen werden übertragen, sobald wieder eine Verbindung besteht{state.pending ? ` (${state.pending} ausstehend)` : ''}.</>;
    case 'paused':
      return <>Synchronisierung pausiert (Wartung). Du kannst normal weiterarbeiten.</>;
    case 'error':
      return <>Synchronisierung fehlgeschlagen: {state.error}. Deine Änderungen sind auf diesem Gerät sicher und werden erneut gesendet.</>;
    case 'idle':
      return state.lastSync ? <>Alles synchronisiert · zuletzt {timeFmt.format(state.lastSync)}</> : <>Bereit</>;
    default:
      return <>Nicht angemeldet – Dokumente bleiben auf diesem Gerät.</>;
  }
}

export function SyncBadge() {
  const auth = useAuth();
  const s = useSync();
  if (auth.status !== 'signed-in' || s.status === 'off') return null;
  const label =
    s.status === 'syncing' ? 'Synchronisiert …' : s.status === 'offline' ? 'Offline' : s.status === 'error' ? 'Sync-Fehler' : s.status === 'paused' ? 'Pausiert' : s.pending ? 'Ausstehend' : 'Synchronisiert';
  return (
    <button type="button" className={`sync-badge ${s.status}`} onClick={() => navigate(routes.account())} title={s.error ?? label}>
      <span className="sync-dot" aria-hidden />
      <span className="sync-label">{label}</span>
    </button>
  );
}
