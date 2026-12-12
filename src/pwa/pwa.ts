// Installierbare App (PWA): Service Worker, Update-Hinweis, Installationshilfe,
// Schriften für die Offline-Nutzung speichern.

import { useSyncExternalStore } from 'react';
import { isHosted } from '../platform';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  supported: boolean;
  updateReady: boolean;
  canPrompt: boolean;
  installed: boolean;
  fonts: { cached: number; total: number } | null;
  /** Ein Programmteil dieser (alten) Version ist nicht mehr abrufbar – Neuladen nötig */
  stale: boolean;
}

const standalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

let state: PwaState = { supported: false, updateReady: false, canPrompt: false, installed: standalone(), fonts: null, stale: false };
const listeners = new Set<() => void>();
const set = (p: Partial<PwaState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
export function usePwa(): PwaState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => state,
  );
}

let deferred: BeforeInstallPromptEvent | null = null;
let waiting: ServiceWorker | null = null;

export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function registerPwa() {
  if (typeof window === 'undefined') return;
  // Nach einem Update fehlen alte Programmteile: ehrlich Bescheid geben statt abzustürzen
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault();
    set({ stale: true });
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => set({ installed: true, canPrompt: false }));
  // Nicht in eingebetteten Ansichten (z. B. Vorschau-Iframes) und nicht im Entwicklungsmodus
  if (!import.meta.env.PROD || isHosted || !('serviceWorker' in navigator)) return;
  set({ supported: true });
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'font-status' || d.type === 'cache-fonts-progress') set({ fonts: { cached: d.cached ?? d.done, total: d.total } });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !state.updateReady) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const track = (w: ServiceWorker | null) => {
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = w;
            set({ updateReady: true });
          }
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) {
        waiting = reg.waiting;
        set({ updateReady: true });
      }
      reg.addEventListener('updatefound', () => track(reg.installing));
      // regelmäßig nach Updates sehen
      setInterval(() => reg.update().catch(() => undefined), 60 * 60_000);
    } catch {
      set({ supported: false });
    }
  });
}

/** Wartet, bis das automatische Speichern des Editors (450 ms nach der letzten Eingabe) durch ist. */
const settle = () => new Promise((r) => setTimeout(r, 700));

/** Neue Version aktivieren (lädt die Seite neu) – erst nach dem letzten Speichern, nie mitten im Schreiben von selbst. */
export async function applyUpdate() {
  await settle();
  if (waiting) waiting.postMessage({ type: 'skip-waiting' });
  else location.reload();
}

/** Neu laden, nachdem offene Änderungen gespeichert sind. */
export async function safeReload() {
  await settle();
  location.reload();
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const r = await deferred.userChoice;
  deferred = null;
  set({ canPrompt: false });
  return r.outcome === 'accepted';
}

async function controller(): Promise<ServiceWorker | null> {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg?.active ?? null;
}

export async function requestFontStatus() {
  (await controller())?.postMessage({ type: 'font-status' });
}

/** Alle Handschriften für die Offline-Nutzung speichern. */
export async function cacheAllFonts(): Promise<boolean> {
  const c = await controller();
  if (!c) return false;
  c.postMessage({ type: 'cache-fonts' });
  return true;
}
