// Verbindet Anmeldung, lokale Bibliothek und Synchronisierung.

import { dirtyCount, getActiveUser, guestDocCount, pendingDeletes, removeOwnerData, setActiveUser } from '../data/docs';
import { allHandwritings, removeHandwritingLocal } from '../fonts/manager';
import { getAuth, initAuth, onUserChange, signOut } from './auth';
import { getSupabase } from './client';
import { installErrorReporter } from './errors';
import { refreshRemoteConfig } from './remoteConfig';
import { forgetCursor, forgetPrefsCursor, startSync, stopSync, syncNow } from './sync';
import { guestPrefsStash, hasPersonalContent, initPrefsOwner, switchPrefsOwner } from '../data/prefsOwner';

let started = false;
export function initBackend() {
  if (started) return;
  started = true;
  installErrorReporter();
  void refreshRemoteConfig();
  onUserChange(async (user) => {
    setActiveUser(user?.id ?? null);
    // Persönliche Einstellungen gehören dem angemeldeten Konto (geteilte Geräte)
    if (switchPrefsOwner(user?.id ?? null) === 'entered' && user) forgetPrefsCursor(user.id);
    if (!user) {
      stopSync();
      return;
    }
    const sb = await getSupabase();
    if (sb && getAuth().user?.id === user.id) startSync(sb, user.id);
  });
  void initAuth().then(() => initPrefsOwner(getAuth().user?.id ?? null));
  // Konfiguration gelegentlich auffrischen (Wartungsmodus, Schalter)
  window.setInterval(() => document.visibilityState === 'visible' && void refreshRemoteConfig(), 5 * 60_000);
}

/** Gast-Daten, die nach der Anmeldung übernommen werden könnten. */
export async function guestDataCounts() {
  const hands = (await allHandwritings()).filter((h) => !h.ownerId).length;
  return { docs: guestDocCount(), hands, prefs: hasPersonalContent(guestPrefsStash()) };
}

/**
 * Abmelden. Vorher wird synchronisiert; die lokalen Kopien des Kontos werden
 * danach vom Gerät entfernt (wichtig auf geteilten Geräten). Sind noch nicht alle
 * Änderungen hochgeladen, gibt die Funktion 'unsynced' zurück, außer `force`:
 * dann bleiben diese Einträge verborgen auf dem Gerät und werden bei der
 * nächsten Anmeldung desselben Kontos hochgeladen.
 */
export async function signOutSafely(force = false): Promise<'ok' | 'unsynced'> {
  const uid = getAuth().user?.id ?? getActiveUser();
  if (!uid) return 'ok';
  await syncNow().catch(() => undefined);
  const handsDirty = (await allHandwritings()).some((h) => h.ownerId === uid && h.dirty);
  const deletesPending = [...pendingDeletes].some((k) => k.split(':')[1] === uid);
  const unsynced = dirtyCount(uid) > 0 || handsDirty || deletesPending;
  if (unsynced && !force) return 'unsynced';
  stopSync();
  await signOut();
  if (!unsynced) {
    await removeOwnerData(uid);
    for (const h of await allHandwritings()) if (h.ownerId === uid) await removeHandwritingLocal(h.id);
    forgetCursor(uid);
  }
  return 'ok';
}
