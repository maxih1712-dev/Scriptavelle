// Rückkehr aus E-Mail-Links (Bestätigung, Passwort zurücksetzen, E-Mail-Wechsel)
// und OAuth. Supabase liest die Tokens selbst aus der Adresse.

import { useEffect } from 'react';
import { useAuth } from '../backend/auth';
import { germanError } from '../backend/client';
import { initialAuthHash, navigate, routes } from '../router';

export function AuthCallback() {
  const auth = useAuth();
  const params = new URLSearchParams(initialAuthHash);
  const error = params.get('error_description') || params.get('error');
  const type = params.get('type');
  useEffect(() => {
    if (error || auth.status === 'loading') return;
    if (auth.recovery || type === 'recovery') navigate(routes.account('profil'), true);
    else if (auth.status === 'signed-in') navigate(routes.dashboard(), true);
    else if (auth.status === 'signed-out' || auth.status === 'disabled') navigate(routes.account('anmelden'), true);
  }, [auth.status, auth.recovery, error, type]);
  if (error)
    return (
      <div className="page-empty">
        <h1>Link ungültig</h1>
        <p>{germanError({ message: error, code: params.get('error_code') ?? '' })}</p>
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={() => navigate(routes.account('anmelden'))}>
            Zur Anmeldung
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.dashboard())}>
            Zur Bibliothek
          </button>
        </div>
      </div>
    );
  return <div className="page-loading">Anmeldung wird abgeschlossen …</div>;
}
