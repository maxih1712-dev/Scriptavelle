// Eröffnungsanimation (ca. 3 Sekunden), wiederverwendbar für MHL-Produkte:
// Wappen zeichnet sich → zerfällt in Tinte, Buchstaben und Papierschnipsel →
// formt das MHL-Logo → „MHL INTERACTIVE · präsentiert“ → Produktlogo.
// Überspringbar (Klick, Taste, Schaltfläche), respektiert prefers-reduced-motion,
// Ton nur auf Wunsch.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { IntroConfig } from '../branding/intro';
import { playIntroSound } from './sound';

const T = { drawEnd: 650, burst: 800, settle: 1600, studioIn: 1550, presents: 1850, productIn: 2350, fadeOut: 3050, end: 3300 };
const LETTERS = 'aäbdeghkmnoprsßtuwxyzSAMH∑√π'.split('');

interface Particle {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bx: number;
  by: number;
  kind: 0 | 1 | 2; // Tinte, Buchstabe, Papier
  size: number;
  rot: number;
  spin: number;
  ch: string;
  delay: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: [number, number, number], b: [number, number, number], t: number) {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

/** Punkte, an denen ein gezeichnetes Bild deckend ist. */
function samplePoints(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number, step: number): [number, number][] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  draw(ctx);
  const data = ctx.getImageData(0, 0, w, h).data;
  const pts: [number, number][] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 120) pts.push([x, y]);
  return pts;
}

function pathLength(d: string): number {
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    document.body.appendChild(svg);
    const len = p.getTotalLength();
    svg.remove();
    return len || 300;
  } catch {
    return 300;
  }
}

export function StudioIntro({ config, product, sound = false, onDone }: { config: IntroConfig; product: ReactNode; sound?: boolean; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<'crest' | 'studio' | 'presents' | 'product' | 'out'>('crest');
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const done = useRef(false);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    setPhase('out');
    window.setTimeout(onDone, 260);
  }, [onDone]);

  // Überspringen per Taste
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['Escape', 'Enter', ' ', 'Spacebar'].includes(e.key)) {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  // Zeitplan der DOM-Ebenen
  useEffect(() => {
    if (sound) playIntroSound(reduced ? 0 : T.productIn / 1000);
    const steps: [number, () => void][] = reduced
      ? [
          [700, () => setPhase('studio')],
          [1000, () => setPhase('presents')],
          [1600, () => setPhase('product')],
          [2500, finish],
        ]
      : [
          [T.studioIn, () => setPhase('studio')],
          [T.presents, () => setPhase('presents')],
          [T.productIn, () => setPhase('product')],
          [T.end, finish],
        ];
    const ids = steps.map(([t, fn]) => window.setTimeout(fn, t));
    return () => ids.forEach(clearTimeout);
  }, [reduced, sound, finish]);

  // Partikelanimation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced || config.crest.kind !== 'paths') return;
    const crest = config.crest;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(window.innerWidth * dpr);
    const H = Math.round(window.innerHeight * dpr);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const crestH = Math.min(window.innerHeight * 0.42, 300) * dpr;
    const scale = crestH / crest.viewBox[1];
    const ox = W / 2 - (crest.viewBox[0] * scale) / 2;
    const oy = H / 2 - crestH / 2 - 26 * dpr;
    const paths = crest.paths.map((d) => ({ p: new Path2D(d), len: pathLength(d) }));
    const green = hexRgb(crest.color);
    const ink = hexRgb(config.ink);

    const drawCrest = (c: CanvasRenderingContext2D, k: number, alpha: number) => {
      c.save();
      c.globalAlpha = alpha;
      c.translate(ox, oy);
      c.scale(scale, scale);
      c.strokeStyle = crest.color;
      c.lineWidth = crest.strokeWidth;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const { p, len } of paths) {
        if (k < 1) c.setLineDash([len * k, len + 1]);
        else c.setLineDash([]);
        c.stroke(p);
      }
      c.restore();
      // Schriftzug unter dem Wappen
      c.save();
      c.globalAlpha = alpha * clamp01((k - 0.4) / 0.6);
      c.fillStyle = crest.color;
      c.textAlign = 'center';
      c.font = `700 ${Math.round(15 * dpr)}px system-ui, sans-serif`;
      c.letterSpacing = `${2 * dpr}px`;
      c.fillText(crest.title, W / 2, oy + crestH + 30 * dpr);
      c.font = `italic ${Math.round(13 * dpr)}px Georgia, serif`;
      c.fillText(crest.motto, W / 2, oy + crestH + 52 * dpr);
      c.restore();
    };

    // Startpunkte aus dem Wappen, Ziele aus dem MHL-Schriftzug
    const step = Math.max(2, Math.round(3 * dpr));
    const from = samplePoints((c) => drawCrest(c, 1, 1), W, H, step);
    // Ziel exakt dort, wo das (noch unsichtbare) DOM-Logo steht
    const mhl = canvas.parentElement?.querySelector<HTMLElement>('.intro-mhl');
    const r = mhl?.getBoundingClientRect();
    const css = mhl ? getComputedStyle(mhl) : null;
    const fontPx = (css ? parseFloat(css.fontSize) : Math.min(window.innerWidth * 0.2, 132)) * dpr;
    const cx = r ? (r.left + r.width / 2) * dpr : W / 2;
    const cy = r ? (r.top + r.height / 2) * dpr : H / 2 - 34 * dpr;
    const to = samplePoints(
      (c) => {
        c.fillStyle = '#000';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = css ? `${css.fontWeight} ${fontPx}px ${css.fontFamily}` : `800 ${fontPx}px system-ui, sans-serif`;
        c.letterSpacing = `${fontPx * 0.04}px`;
        // letter-spacing hängt rechts Abstand an – Mitte entsprechend verschieben
        c.fillText('MHL', cx + fontPx * 0.02, cy);
      },
      W,
      H,
      step,
    );
    const N = Math.min(1400, Math.max(from.length, 1));
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const parts: Particle[] = [];
    for (let i = 0; i < N; i++) {
      const s = from[Math.floor(Math.random() * from.length)] ?? [W / 2, H / 2];
      const t = to[Math.floor(Math.random() * Math.max(1, to.length))] ?? [W / 2, H / 2];
      const ang = Math.atan2(s[1] - H / 2, s[0] - W / 2) + rnd(-0.8, 0.8);
      const dist = rnd(40, 170) * dpr;
      const r = Math.random();
      parts.push({
        x0: s[0],
        y0: s[1],
        x1: t[0] + rnd(-1, 1) * dpr,
        y1: t[1] + rnd(-1, 1) * dpr,
        bx: Math.cos(ang) * dist,
        by: Math.sin(ang) * dist,
        kind: r < 0.8 ? 0 : r < 0.9 ? 1 : 2,
        size: rnd(1.1, 2.3) * dpr,
        rot: rnd(0, Math.PI * 2),
        spin: rnd(-6, 6),
        ch: LETTERS[Math.floor(Math.random() * LETTERS.length)],
        delay: rnd(0, 0.22),
      });
    }

    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      if (t < T.burst + 160) {
        const k = clamp01(t / T.drawEnd);
        drawCrest(ctx, ease(k), t < T.burst ? 1 : 1 - (t - T.burst) / 160);
      }
      if (t >= T.burst && t < T.productIn) {
        const fade = t > T.studioIn ? 1 - clamp01((t - T.studioIn) / 450) : 1;
        for (const q of parts) {
          const p = clamp01((t - T.burst) / (T.settle - T.burst) - q.delay) / (1 - q.delay);
          const e = ease(clamp01(p));
          const swirl = Math.sin(Math.PI * e);
          const x = q.x0 + (q.x1 - q.x0) * e + q.bx * swirl;
          const y = q.y0 + (q.y1 - q.y0) * e + q.by * swirl;
          ctx.globalAlpha = fade;
          if (q.kind === 0) {
            ctx.fillStyle = mix(green, ink, e);
            ctx.beginPath();
            ctx.arc(x, y, q.size * (1 + 0.5 * swirl), 0, Math.PI * 2);
            ctx.fill();
          } else if (q.kind === 1) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(q.rot + q.spin * swirl);
            ctx.fillStyle = mix(green, ink, e);
            ctx.font = `italic ${Math.round((7 + 6 * swirl) * dpr)}px Georgia, serif`;
            ctx.fillText(q.ch, 0, 0);
            ctx.restore();
          } else {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(q.rot + q.spin * swirl * 0.6);
            ctx.fillStyle = config.paper;
            ctx.strokeStyle = 'rgba(31,45,120,0.25)';
            ctx.lineWidth = dpr * 0.6;
            const s = (3 + 4 * swirl) * dpr;
            ctx.fillRect(-s, -s * 0.7, s * 2, s * 1.4);
            ctx.strokeRect(-s, -s * 0.7, s * 2, s * 1.4);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }
      if (t < T.productIn + 50) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, W, H);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [config, reduced]);

  const crest = config.crest;
  return (
    <div className={`studio-intro phase-${phase}${reduced ? ' reduced' : ''}`} onPointerDown={finish} role="presentation">
      <canvas ref={canvasRef} className="intro-canvas" aria-hidden />
      {(reduced || crest.kind === 'image') && (
        <div className="intro-crest" aria-hidden>
          {crest.kind === 'image' ? (
            <img src={crest.src} alt="" />
          ) : (
            <svg viewBox={`0 0 ${crest.viewBox[0]} ${crest.viewBox[1]}`} fill="none" stroke={crest.color} strokeWidth={crest.strokeWidth} strokeLinecap="round" strokeLinejoin="round">
              {crest.paths.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          )}
          {crest.title && <span style={{ color: crest.color }}>{crest.title}</span>}
        </div>
      )}
      <div className="intro-studio" aria-hidden={phase !== 'studio' && phase !== 'presents'}>
        <strong className="intro-mhl" style={{ color: config.ink }}>
          MHL
        </strong>
        <span className="intro-interactive">{config.studio.replace(/^MHL\s*/, '')}</span>
        <em className="intro-presents">{config.presents}</em>
      </div>
      <div className="intro-product">{product}</div>
      <button
        type="button"
        className="intro-skip"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
      >
        Überspringen
      </button>
      <span className="visually-hidden" role="status">
        {config.studio} {config.presents}
      </span>
    </div>
  );
}
