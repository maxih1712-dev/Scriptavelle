// Zentrale Backend-Konfiguration. Ohne VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// läuft Scriptavelle vollständig lokal (Gastmodus); Konten und Sync sind dann
// ausgeblendet – es wird nichts vorgetäuscht.

const env = import.meta.env;

export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? '').trim();
export const SUPABASE_ANON_KEY = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
export const backendConfigured = /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON_KEY.length > 20;

export const oauthProviders = {
  google: env.VITE_ENABLE_OAUTH_GOOGLE === 'true',
  apple: env.VITE_ENABLE_OAUTH_APPLE === 'true',
};

/** Öffentlicher Turnstile-Schlüssel (Bot-Schutz). Leer = keine CAPTCHA-Abfrage. */
export const TURNSTILE_SITE_KEY = (env.VITE_TURNSTILE_SITE_KEY ?? '').trim();

/** Adresse, auf die Bestätigungs- und Passwort-Mails zurückführen (ohne #-Route). */
export function siteUrl(): string {
  const fromEnv = (env.VITE_SITE_URL ?? '').trim();
  if (fromEnv) return fromEnv.replace(/#.*$/, '');
  return `${location.origin}${location.pathname}`;
}
