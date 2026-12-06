import { useAuth } from '../backend/auth';
import { navigate, routes } from '../router';

/** Konto-Zugang oben rechts. */
export function AccountButton() {
  const auth = useAuth();
  if (auth.status === 'disabled') return null;
  if (auth.status === 'signed-in') {
    const name = auth.displayName || auth.user?.email || 'Konto';
    return (
      <button type="button" className="account-btn signed-in" onClick={() => navigate(routes.account())} aria-label={`Konto: ${name}`} title={name}>
        <span className="avatar" aria-hidden>
          {name.trim().charAt(0).toUpperCase()}
        </span>
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-secondary btn-small account-btn" onClick={() => navigate(routes.account('anmelden'))}>
      Anmelden
    </button>
  );
}
