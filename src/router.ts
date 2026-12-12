// Hash-Routing: funktioniert auf jedem statischen Hosting, offline und
// eingebettet, ohne Server-Rewrites.

import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'landing'; neutral?: boolean }
  | { name: 'dashboard'; view: string }
  | { name: 'editor'; id: string }
  | { name: 'account'; tab: string }
  | { name: 'settings' }
  | { name: 'admin' }
  | { name: 'about' }
  | { name: 'ai' }
  | { name: 'legal'; page: 'datenschutz' | 'impressum' | 'nutzungsbedingungen' }
  | { name: 'auth-callback' };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  // Supabase-Rückleitungen (E-Mail bestätigen, Passwort zurücksetzen) tragen Tokens im Hash
  if (/(^|&)(access_token|error_description|type=recovery)/.test(h)) return { name: 'auth-callback' };
  const [path] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  switch (parts[0]) {
    case undefined:
    case '':
      // neutraler Start: src/start.ts entscheidet zwischen Übersicht und Startseite
      return { name: 'landing', neutral: true };
    case 'willkommen':
      return { name: 'landing' };
    case 'start':
    case 'bibliothek':
      return { name: 'dashboard', view: parts[1] ?? 'alle' };
    case 'doc':
      return parts[1] ? { name: 'editor', id: parts[1] } : { name: 'dashboard', view: 'alle' };
    case 'konto':
      return { name: 'account', tab: parts[1] ?? 'profil' };
    case 'einstellungen':
      return { name: 'settings' };
    case 'admin':
      return { name: 'admin' };
    case 'ueber':
      return { name: 'about' };
    case 'ai':
      return { name: 'ai' };
    case 'datenschutz':
    case 'impressum':
    case 'nutzungsbedingungen':
      return { name: 'legal', page: parts[0] };
    default:
      return { name: 'landing' };
  }
}

/** Hash beim Laden (Auth-Rückleitung), bevor Supabase ihn entfernt. */
export const initialAuthHash = typeof location !== 'undefined' && /(access_token|error_description|type=recovery)/.test(location.hash) ? location.hash.slice(1) : '';

let current = parseHash(typeof location !== 'undefined' ? location.hash : '');
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    current = parseHash(location.hash);
    listeners.forEach((l) => l());
  });
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
}

export function navigate(path: string, replace = false) {
  const target = `#/${path.replace(/^[#/]+/, '')}`;
  if (location.hash === target) return;
  if (replace) {
    history.replaceState(null, '', target);
    current = parseHash(target);
    listeners.forEach((l) => l());
  } else location.hash = target;
}

export const routes = {
  /** Öffentliche Startseite als bewusster Einstieg (ohne automatische Weiterleitung). */
  landing: () => 'willkommen',
  dashboard: (view = 'alle') => (view === 'alle' ? 'start' : `start/${encodeURIComponent(view)}`),
  doc: (id: string) => `doc/${encodeURIComponent(id)}`,
  account: (tab = 'profil') => `konto/${tab}`,
  settings: () => 'einstellungen',
  admin: () => 'admin',
  about: () => 'ueber',
  ai: () => 'ai',
  legal: (p: 'datenschutz' | 'impressum' | 'nutzungsbedingungen') => p,
};
