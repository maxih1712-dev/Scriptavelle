// Hinweise aus der Betriebskonfiguration (Wartung, Ankündigung) und
// Übernahme von Gast-Daten nach der Anmeldung.

import { useEffect, useState } from 'react';
import { dismissNotice, useAuth } from '../backend/auth';
import { useRoute } from '../router';
import { goToAccount } from '../data/authReturn';
import { useRemoteConfig } from '../backend/remoteConfig';
import { guestDataCounts } from '../backend/session';
import { scheduleSync } from '../backend/sync';
import { claimGuestData, guestDocs, type DocRecord } from '../data/docs';
import { adoptGuestPrefs } from '../data/prefsOwner';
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
              <button type="button" className="btn btn-secondary btn-small" onClick={() => goToAccount('anmelden')}>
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
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

/**
 * Nach der Anmeldung: Gast-Daten dieses Geräts zeigen und bewusst auswählen
 * lassen, was ins Konto wandert. Bestehende Cloud-Dokumente bleiben unverändert;
 * gleiche Inhalte werden beim Abgleich nicht verdoppelt (siehe sameDocContent).
 */
export function GuestClaimDialog() {
  const auth = useAuth();
  const uid = auth.user?.id ?? null;
  const [scope, setScope] = useState<{ docs: DocRecord[]; hands: number; prefs: boolean } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [hands, setHands] = useState(true);
  const [prefs, setPrefsPick] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setScope(null);
    if (!uid || localStorage.getItem(askedKey(uid))) return;
    void guestDataCounts().then((c) => {
      const list = guestDocs();
      if (!list.length && !c.hands && !c.prefs) return localStorage.setItem(askedKey(uid), 'none');
      setScope({ docs: list, hands: c.hands, prefs: c.prefs });
      setPicked(new Set(list.map((d) => d.id)));
    });
  }, [uid]);
  if (!uid || !scope || auth.recoveryCode) return null;
  const close = (answer: string) => {
    if (answer !== 'later') localStorage.setItem(askedKey(uid), answer);
    setScope(null);
  };
  const count = picked.size + (scope.hands && hands ? 1 : 0) + (scope.prefs && prefs ? 1 : 0);
  const claim = async () => {
    setBusy(true);
    try {
      if (picked.size) await claimGuestData(uid, picked);
      if (scope.hands && hands) for (const h of await allHandwritings()) if (!h.ownerId) await saveHandwriting({ ...h, ownerId: uid });
      if (scope.prefs && prefs) adoptGuestPrefs();
      scheduleSync(300);
      close(picked.size === scope.docs.length && (!scope.hands || hands) && (!scope.prefs || prefs) ? 'claimed' : 'partly');
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const all = picked.size === scope.docs.length;
  return (
    <Dialog
      title="Inhalte von diesem Gerät in dein Konto übernehmen?"
      onClose={() => close('later')}
      className="claim-dialog"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => close('kept')} disabled={busy}>
            Nur auf diesem Gerät lassen
          </button>
          <button type="button" className="btn btn-primary" onClick={claim} disabled={busy || count === 0} data-autofocus data-action="claim-confirm">
            {busy ? 'Wird übernommen …' : 'In mein Konto übernehmen'}
          </button>
        </>
      }
    >
      <p>Du hast auf diesem Gerät ohne Konto gearbeitet. Wähle aus, was in dein Konto kommt und auf deinen anderen Geräten erscheinen soll. Alles andere bleibt nur hier.</p>
      {scope.docs.length > 0 && (
        <fieldset className="claim-group">
          <legend>
            {scope.docs.length === 1 ? '1 Dokument' : `${scope.docs.length} Dokumente`}
            {scope.docs.length > 1 && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setPicked(all ? new Set() : new Set(scope.docs.map((d) => d.id)))}>
                {all ? 'Keines auswählen' : 'Alle auswählen'}
              </button>
            )}
          </legend>
          <ul className="claim-list">
            {scope.docs.map((d) => (
              <li key={d.id}>
                <label className="check">
                  <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
                  <span>
                    <strong>{d.title || 'Ohne Titel'}</strong> <small className="muted">{dateFmt.format(d.updatedAt)}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {(scope.hands > 0 || scope.prefs) && (
        <fieldset className="claim-group">
          <legend>Persönliches</legend>
          {scope.hands > 0 && (
            <label className="check">
              <input type="checkbox" checked={hands} onChange={(e) => setHands(e.target.checked)} />
              <span>{scope.hands === 1 ? 'Deine eigene Handschrift' : `${scope.hands} eigene Handschriften`}</span>
            </label>
          )}
          {scope.prefs && (
            <label className="check">
              <input type="checkbox" checked={prefs} onChange={(e) => setPrefsPick(e.target.checked)} />
              <span>Favoriten, Schreibprofile und Papiervorlagen</span>
            </label>
          )}
        </fieldset>
      )}
      <p className="hint">Was schon in deinem Konto liegt, bleibt unverändert. Gleiche Dokumente werden nicht doppelt angelegt.</p>
    </Dialog>
  );
}
