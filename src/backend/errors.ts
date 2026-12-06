// Technische Fehlerberichte – nur mit Konto und nur, wenn in den Einstellungen
// eingeschaltet. Gesendet werden Fehlermeldung, Stacktrace, App-Version,
// Browserkennung und die Route (ohne Dokument-IDs) – nie Dokumentinhalte.

import { getPrefs } from '../data/prefs';
import { getAuth } from './auth';
import { getSupabase } from './client';

const sent = new Set<string>();
let count = 0;

function routeName(): string {
  return location.hash.replace(/^#\/?/, '').split('/')[0].slice(0, 40) || 'start';
}

export async function reportError(message: string, stack?: string) {
  if (!getPrefs().errorReports || getAuth().status !== 'signed-in') return;
  const key = `${message}|${(stack ?? '').slice(0, 200)}`;
  if (sent.has(key) || count >= 10) return;
  sent.add(key);
  count++;
  const sb = await getSupabase().catch(() => null);
  if (!sb) return;
  await sb
    .rpc('report_error', {
      p_message: message.slice(0, 2000),
      p_stack: (stack ?? '').slice(0, 8000),
      p_app_version: __APP_VERSION__,
      p_user_agent: navigator.userAgent.slice(0, 300),
      p_route: routeName(),
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

let installed = false;
export function installErrorReporter() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => {
    if (e.message) void reportError(e.message, e.error instanceof Error ? e.error.stack : undefined);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    void reportError(r instanceof Error ? r.message : String(r).slice(0, 500), r instanceof Error ? r.stack : undefined);
  });
}

export async function sendFeedback(message: string) {
  const sb = await getSupabase();
  if (!sb) throw new Error('Kein Server eingerichtet');
  const { error } = await sb.rpc('send_feedback', { p_message: message, p_app_version: __APP_VERSION__ });
  if (error) throw error;
}
