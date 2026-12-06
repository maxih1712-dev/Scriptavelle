import { navigate, routes } from '../router';

/** Konto-Zugang oben rechts (wird mit dem Backend um Anmeldestatus ergänzt). */
export function AccountButton() {
  return (
    <button type="button" className="btn btn-secondary btn-small account-btn" onClick={() => navigate(routes.account())}>
      Konto
    </button>
  );
}
