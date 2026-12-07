// Weihnachtsmodus: dezenter Schnee oben auf Startseite und Bibliothek und ein kurzer Gruß.
// Gesteuert vom Owner (Auto/An/Aus), abschaltbar in den Einstellungen.
// Wird nie im Editor gerendert und gelangt damit nie in Vorschau oder Exporte.

import { useEffect, useRef } from 'react';
import { useRemoteConfig } from '../backend/remoteConfig';
import { usePrefs } from '../data/prefs';
import { festiveActive } from '../data/seasonal';

export function useFestive(): boolean {
  const cfg = useRemoteConfig();
  const prefs = usePrefs();
  return festiveActive(cfg.seasonal, prefs.seasonalOff);
}

interface Flake {
  x: number;
  y: number;
  r: number;
  v: number;
  drift: number;
  phase: number;
  a: number;
}

/** Schneefall im oberen Seitenbereich (blendet nach unten aus), klickdurchlässig. */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    const make = (anyY: boolean): Flake => ({
      x: Math.random() * w,
      y: anyY ? Math.random() * h : -6,
      r: 1.1 + Math.random() * 2.3,
      v: 14 + Math.random() * 26,
      drift: 6 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
      a: 0.35 + Math.random() * 0.5,
    });
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(90, Math.max(24, w / 16)));
      flakes = Array.from({ length: n }, () => make(true));
    };
    const dark = () => document.documentElement.dataset.theme === 'dark';
    const color = () => (dark() ? '255,255,255' : '150,168,212');
    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const c = color();
      for (const f of flakes) {
        const x = f.x + Math.sin(t / 1600 + f.phase) * f.drift;
        ctx.globalAlpha = dark() ? f.a : f.a * 0.55;
        ctx.fillStyle = `rgb(${c})`;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (reduce) {
      // ruhige Fassung: ein stehendes Bild
      draw(0);
      return () => ro.disconnect();
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.v * dt;
        if (f.y > h + 6) flakes[i] = make(false);
      }
      draw(now);
      raf = requestAnimationFrame(tick);
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return <canvas ref={ref} className="snowfall" aria-hidden="true" />;
}

/** Gruß passend zum Datum (bei „Immer an“ außerhalb der Saison neutral). */
export function festiveGreeting(d: Date): string {
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 0 && day <= 6) return 'Ein gutes neues Jahr!';
  if (m !== 11) return 'Schöne Feiertage!';
  if (day < 24) return 'Schöne Adventszeit!';
  if (day <= 26) return 'Frohe Weihnachten!';
  return 'Einen guten Rutsch!';
}

/** Kurzer Gruß in der Weihnachtszeit (Bibliothek). */
export function FestiveGreeting() {
  const text = festiveGreeting(new Date());
  return (
    <p className="festive-greeting">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {text}
    </p>
  );
}
