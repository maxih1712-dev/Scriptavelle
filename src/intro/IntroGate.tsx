// Zeigt die Eröffnungsanimation. Ob sie läuft, entscheidet public/boot.js schon vor dem
// ersten Bild (Attribut data-intro am <html>, deckt die Seite schwarz ab). Die Animation
// selbst wird erst bei Bedarf geladen; schlägt das fehl, wird die Seite sofort freigegeben.

import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { getPrefs } from '../data/prefs';
import { INTRO_REPLAY_EVENT } from './introControl';
import type { IntroPlayMode } from './CineIntro';

const CineIntro = lazy(() => import('./CineIntro'));

function initialMode(): IntroPlayMode | null {
  const v = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-intro') : null;
  return v === 'full' || v === 'short' ? v : null;
}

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

  // Lädt die Animation zu lange (z. B. sehr langsames Netz), gibt es sie diesmal nicht.
  useEffect(() => {
    if (!mode) return;
    const t = window.setTimeout(() => {
      if (!started.current) done();
    }, 10000);
    return () => window.clearTimeout(t);
  }, [mode, run]);

  if (!mode) return null;
  return (
    <IntroBoundary key={run} onError={done}>
      <Suspense fallback={<div className="cine-intro" aria-busy="true" />}>
        <CineIntro
          mode={mode}
          sound={getPrefs().introSound}
          onStart={() => {
            started.current = true;
          }}
          onDone={done}
        />
      </Suspense>
    </IntroBoundary>
  );
}
