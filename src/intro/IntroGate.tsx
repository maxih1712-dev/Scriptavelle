// Zeigt die Eröffnungsanimation. Ob sie läuft, entscheidet public/boot.js schon vor dem
// ersten Bild (Attribut data-intro am <html>, deckt die Seite schwarz ab). Die Animation
// selbst wird erst bei Bedarf geladen; schlägt das fehl, wird die Seite sofort freigegeben.

import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { getPrefs } from '../data/prefs';
import { getRemoteConfig } from '../backend/remoteConfig';
import { festiveActive } from '../data/seasonal';
import { INTRO_REPLAY_EVENT } from './introControl';
import type { IntroPlayMode } from './CineIntro';

type CineComponent = (typeof import('./CineIntro'))['default'];
// Ohne Suspense geladen: React hält das Einblenden nachgeladener Suspense-Inhalte
// sonst bis zu 300 ms zurück – bei einer Kurzfassung unter 2 s viel zu lang.
let cinePromise: Promise<CineComponent> | null = null;
const loadCine = () => (cinePromise ??= import('./CineIntro').then((m) => m.default));

function initialMode(): IntroPlayMode | null {
  const v = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-intro') : null;
  return v === 'full' || v === 'short' ? v : null;
}
// Läuft die Eröffnung, sofort mit dem Laden beginnen (parallel zur Seite)
if (initialMode()) void loadCine().catch(() => undefined);

class IntroBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function IntroGate() {
  const [mode, setMode] = useState<IntroPlayMode | null>(initialMode);
  const [run, setRun] = useState(0);
  const started = useRef(false);
  const [Cine, setCine] = useState<CineComponent | null>(null);

  useEffect(() => {
    const onReplay = (e: Event) => {
      const m: IntroPlayMode = (e as CustomEvent).detail === 'short' ? 'short' : 'full';
      started.current = false;
      document.documentElement.setAttribute('data-intro', m);
      setRun((r) => r + 1);
      setMode(m);
    };
    window.addEventListener(INTRO_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(INTRO_REPLAY_EVENT, onReplay);
  }, []);

  const done = () => {
    document.documentElement.removeAttribute('data-intro');
    setMode(null);
  };

  useEffect(() => {
    if (!mode || Cine) return;
    let alive = true;
    loadCine().then(
      (c) => alive && setCine(() => c),
      () => alive && done(),
    );
    return () => {
      alive = false;
    };
  }, [mode, Cine]);

  // Lädt die Animation zu lange (z. B. sehr langsames Netz), gibt es sie diesmal nicht.
  useEffect(() => {
    if (!mode) return;
    const t = window.setTimeout(() => {
      if (!started.current) done();
    }, 10000);
    return () => window.clearTimeout(t);
  }, [mode, run]);

  if (!mode) return null;
  if (!Cine) return <div className="cine-intro" aria-busy="true" />;
  return (
    <IntroBoundary key={run} onError={done}>
      <Cine
        mode={mode}
        sound={getPrefs().introSound}
        festive={festiveActive(getRemoteConfig().seasonal, getPrefs().seasonalOff)}
        onStart={() => {
          started.current = true;
        }}
        onDone={done}
      />
    </IntroBoundary>
  );
}
