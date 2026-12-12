// Konto oben rechts: abgemeldet „Anmelden“ + „Kostenlos registrieren“,
// angemeldet ein Profilbild mit Menü (Bibliothek, Konto, Einstellungen, Abmelden).

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../backend/auth';
import { signOutSafely } from '../backend/session';
import { useSync } from '../backend/sync';
import { navigate, routes } from '../router';
import { goToAccount } from '../data/authReturn';
import { SAVE_LABELS, saveKind } from './SyncBadge';

const HUES = [214, 168, 28, 340, 262, 196, 12, 140];

export function Avatar({ size = 36, className = '' }: { size?: number; className?: string }) {
  const auth = useAuth();
  const name = (auth.displayName || auth.user?.username || auth.user?.email || '?').trim();
  if (auth.avatarUrl)
    return <img className={`avatar ${className}`} src={auth.avatarUrl} alt="" width={size} height={size} style={{ width: size, height: size }} draggable={false} />;
  let h = 0;
  for (const ch of auth.user?.id ?? name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return (
    <span className={`avatar ${className}`} aria-hidden style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 45% 38%)` }}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function AccountButton({ guestCta = 'both' }: { guestCta?: 'both' | 'login' | 'icon' }) {
  const auth = useAuth();
  const sync = useSync();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (auth.status === 'disabled' || auth.status === 'loading') return null;
  if (auth.status !== 'signed-in' && guestCta === 'icon')
    return (
      <button type="button" className="icon-btn account-guest" onClick={() => goToAccount('anmelden')} aria-label="Anmelden oder kostenlos registrieren" title="Anmelden">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
          <circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M4.8 19.5c1.3-3.3 4-5 7.2-5s5.9 1.7 7.2 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    );
  if (auth.status !== 'signed-in')
    return (
      <div className="account-cta">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => goToAccount('anmelden')}>
          Anmelden
        </button>
        {guestCta === 'both' && (
          <button type="button" className="btn btn-primary btn-small hide-xs" onClick={() => goToAccount('registrieren')}>
            Kostenlos registrieren
          </button>
        )}
      </div>
    );

  const name = auth.displayName || auth.user?.username || auth.user?.email?.split('@')[0] || 'Konto';
  const kind = saveKind(sync, true);
  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  };
  return (
    <div className="account-menu" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="account-btn signed-in"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Kontomenü: ${name}`}
        title={name}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar size={36} />
      </button>
      {open && (
        <div className="account-pop" role="menu" aria-label="Konto" onKeyDown={onMenuKey}>
          <div className="account-pop-head">
            <Avatar size={44} />
            <div>
              <strong>{name}</strong>
              <span className="muted">{auth.user?.username ? `@${auth.user.username}` : auth.user?.email}</span>
              <span className={`account-pop-sync ${kind}`}>
                <span className="sync-dot" aria-hidden /> {SAVE_LABELS[kind]}
              </span>
            </div>
          </div>
          <button type="button" role="menuitem" onClick={() => go(routes.dashboard())}>
            Meine Bibliothek
          </button>
          <button type="button" role="menuitem" onClick={() => go(routes.account())}>
            Konto &amp; Profil
          </button>
          <button type="button" role="menuitem" onClick={() => go(routes.settings())}>
            Einstellungen
          </button>
          {auth.user && auth.user.role !== 'user' && (
            <button type="button" role="menuitem" onClick={() => go(routes.admin())}>
              Verwaltung
            </button>
          )}
          <hr />
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await signOutSafely();
                setOpen(false);
                // Nicht alles hochgeladen: auf der Kontoseite nachfragen
                navigate(r === 'unsynced' ? routes.account('abmelden') : routes.dashboard());
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Wird abgemeldet …' : 'Abmelden'}
          </button>
        </div>
      )}
    </div>
  );
}
