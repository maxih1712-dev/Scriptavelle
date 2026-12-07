// Supabase-Client – wird erst geladen, wenn ein Backend konfiguriert ist.

import type { SupabaseClient } from '@supabase/supabase-js';
import { backendConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

const REMEMBER_KEY = 'scriptavelle.remember';

/** „Angemeldet bleiben“: aus → Sitzung nur bis zum Schließen des Browsers (sessionStorage). */
export function setRememberMe(on: boolean) {
  try {
    if (on) localStorage.removeItem(REMEMBER_KEY);
    else localStorage.setItem(REMEMBER_KEY, '0');
  } catch {
    /* privater Modus */
  }
}

const remember = () => {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
};

const authStorage = {
  getItem(key: string) {
    try {
      return sessionStorage.getItem(key) ?? localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    try {
      if (remember()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      /* Speicher voll oder gesperrt */
    }
  },
  removeItem(key: string) {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* egal */
    }
  },
};

let clientPromise: Promise<SupabaseClient | null> | null = null;

export function getSupabase(): Promise<SupabaseClient | null> {
  if (!backendConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Rückleitung als #access_token=… auf die Startadresse (Hash-Routing)
          flowType: 'implicit',
          storageKey: 'scriptavelle.auth',
          storage: authStorage,
        },
        global: { headers: { 'x-client-info': `scriptavelle/${__APP_VERSION__}` } },
      }),
    );
  }
  return clientPromise;
}

/** Fehlermeldungen von Supabase/GoTrue verständlich auf Deutsch. */
export function germanError(e: unknown): string {
  const raw = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e ?? '');
  const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '';
  const m = raw.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-Mail-Adresse oder Passwort stimmt nicht.';
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungsmail.';
  if (m.includes('user already registered') || code === 'user_already_exists') return 'Für diese E-Mail-Adresse gibt es bereits ein Konto.';
  if (m.includes('password should be') || code === 'weak_password') return 'Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen mit Buchstaben und Ziffern.';
  if (m.includes('rate limit') || m.includes('too many') || code === 'over_email_send_rate_limit' || code === 'P0429') return 'Zu viele Versuche. Bitte warte kurz und versuche es dann erneut.';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'Neue Registrierungen sind derzeit geschlossen.';
  if (m.includes('same password') || code === 'same_password') return 'Das neue Passwort muss sich vom alten unterscheiden.';
  if (m.includes('unable to validate email') || m.includes('invalid email')) return 'Diese E-Mail-Adresse ist ungültig.';
  if (m.includes('expired') || code === 'otp_expired') return 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere bitte einen neuen an.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Keine Verbindung zum Server. Prüfe deine Internetverbindung.';
  if (m.includes('höchstzahl')) return raw;
  if (m.includes('reauthentication') || code === 'reauthentication_needed') return 'Bitte melde dich erneut an, um das zu ändern.';
  return raw ? `Das hat nicht geklappt: ${raw}` : 'Das hat nicht geklappt.';
}
