// Hinweise aus der Betriebskonfiguration (Wartung, Ankündigung) und
// Übernahme von Gast-Daten nach der Anmeldung.

import { useEffect, useState } from 'react';
import { dismissNotice, useAuth } from '../backend/auth';
import { navigate, routes, useRoute } from '../router';
import { useRemoteConfig } from '../backend/remoteConfig';
import { guestDataCounts } from '../backend/session';
import { scheduleSync } from '../backend/sync';
import { claimGuestData } from '../data/docs';
import { allHandwritings, saveHandwriting } from '../fonts/manager';
import { Dialog } from './ui';

export function SystemBanners() {
  const cfg = useRemoteConfig();
  const auth = useAuth();
  const route = useRoute();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('scriptavelle.announcement.hidden') ?? '');
  return (
    <>
      {auth.notice && (
        <div className="sys-banner warn" role="alert">
          <span>{auth.notice}</span>
          <span className="button-row">
            {auth.status !== 'signed-in' && route.name !== 'account' && (
              <button type="button" className="btn btn-secondary btn-small" onClick={() => navigate(routes.account('anmelden'))}>
                Anmelden
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-small" onClick={dismissNotice}>
              OK
            </button>
          </span>
        </div>
      )}
      {cfg.maintenance.enabled && (
        <div className="sys-banner warn" role="status">
          <strong>Wartung:</strong> {cfg.maintenance.message || 'Anmeldung und Synchronisierung sind vorübergehend eingeschränkt.'} Du kannst weiterhin auf diesem Gerät schreiben.
        </div>
      )}
      {cfg.announcement && hidden !== cfg.announcement && (
        <div className="sys-banner" role="status">
          <span>{cfg.announcement}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              sessionStorage.setItem('scriptavelle.announcement.hidden', cfg.announcement);
              setHidden(cfg.announcement);
            }}
          >
            Ausblenden
          </button>
        </div>
      )}
    </>
  );
}

const askedKey = (uid: string) => `scriptavelle.claimAsked.${uid}`;

export function GuestClaimDialog() {
  const auth = useAuth();
  const uid = auth.user?.id ?? null;
  const [counts, setCounts] = useState<{ docs: number; hands: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setCounts(null);
    if (!uid || localStorage.getItem(askedKey(uid))) return;
    guestDataCounts().then((c) => (c.docs || c.hands ? setCounts(c) : localStorage.setItem(askedKey(uid), 'none')));
  }, [uid]);
  if (!uid || !counts || auth.recoveryCode) return null;
  const close = (answer: string) => {
    if (answer !== 'later') localStorage.setItem(askedKey(uid), answer);
    setCounts(null);
  };
  const claim = async () => {
    setBusy(true);
    await claimGuestData(uid);
    for (const h of await allHandwritings()) if (!h.ownerId) await saveHandwriting({ ...h, ownerId: uid });
    scheduleSync(300);
    close('claimed');
  };
  const parts = [counts.docs ? `${counts.docs} ${counts.docs === 1 ? 'Dokument' : 'Dokumente'}` : '', counts.hands ? `${counts.hands} eigene ${counts.hands === 1 ? 'Handschrift' : 'Handschriften'}` : ''].filter(Boolean);
  return (
    <Dialog
      title="Möchtest du deine bisherigen Dokumente und Favoriten in dein Konto übernehmen?"
      onClose={() => close('later')}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => close('kept')} disabled={busy}>
            Nur auf diesem Gerät lassen
          </button>
          <button type="button" className="btn btn-primary" onClick={claim} disabled={busy} data-autofocus>
            {busy ? 'Wird übernommen …' : 'In mein Konto übernehmen'}
          </button>
        </>
      }
    >
      <p>Auf diesem Gerät gibt es {parts.join(' und ')}, die du ohne Konto erstellt hast – samt Favoriten und Ordnern.</p>
      <p>Wenn du sie übernimmst, werden sie in dein Konto hochgeladen und sind auf allen deinen Geräten verfügbar. Andernfalls bleiben sie nur hier gespeichert.</p>
    </Dialog>
  );
}
