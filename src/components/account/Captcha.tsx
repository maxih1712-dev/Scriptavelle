// Bot-Schutz über Cloudflare Turnstile (kostenlos). Nur aktiv, wenn
// VITE_TURNSTILE_SITE_KEY gesetzt ist; der geheime Schlüssel liegt ausschließlich
// in Supabase (Authentication → Attack Protection). Ein Token gilt für genau einen
// Aufruf – nach jedem Versuch wird das Widget über `key` neu aufgebaut.

import { useEffect, useRef } from 'react';
import { TURNSTILE_SITE_KEY } from '../../backend/config';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript() {
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Sicherheitsprüfung konnte nicht geladen werden.'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export const captchaEnabled = TURNSTILE_SITE_KEY !== '';

export function Captcha({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    if (!captchaEnabled) return;
    let id: string | null = null;
    let alive = true;
    loadScript()
      .then(() => {
        if (!alive || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          language: 'de',
          appearance: 'interaction-only',
          callback: (t: string) => cb.current(t),
          'expired-callback': () => cb.current(null),
          'error-callback': () => cb.current(null),
        });
      })
      .catch(() => cb.current(null));
    return () => {
      alive = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, []);
  if (!captchaEnabled) return null;
  return <div ref={box} className="captcha-box" aria-label="Sicherheitsprüfung" />;
}
