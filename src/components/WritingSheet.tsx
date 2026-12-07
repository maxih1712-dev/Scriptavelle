// Animiertes Heftblatt: Beispieltexte werden mit der echten Engine gesetzt und
// danach Zeile für Zeile „geschrieben“ – die Stiftspitze folgt dabei der
// tatsächlichen Tinte (Schwerpunkt jeder Pixelspalte), Wortlücken werden
// schneller überflogen. Bei reduzierter Bewegung erscheint jede Seite sofort.

import { useEffect, useRef, useState } from 'react';
import { paper } from '../data/starters';
import { STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';
import { useHandRenderer, useNearViewport } from '../render/useHandRenderer';

export interface SheetExample {
  subject: string;
  text: string;
  fontId?: string;
  paperId?: string;
  style?: string;
}

export const SUBJECT_EXAMPLES: SheetExample[] = [
  {
    subject: 'Biologie',
    paperId: 'liniert8',
    text: String.raw`# Biologie – Fotosynthese

Pflanzen wandeln **Lichtenergie** in chemische Energie um.

\[6\,CO_2 + 6\,H_2O \rightarrow C_6H_{12}O_6 + 6\,O_2\]

- findet in den Chloroplasten statt
- braucht Licht, Wasser und CO₂`,
  },
  {
    subject: 'Mathematik',
    paperId: 'kariert5',
    style: 'math',
    text: String.raw`# Mathematik – Exponentialfunktionen

Allgemeine Form: \(f(x) = a \cdot b^x\)

- \(b > 1\): exponentielles Wachstum
- \(0 < b < 1\): exponentieller Zerfall

Beispiel: \(f(x) = 2 \cdot 1{,}5^x\)

\[f(3) = 2 \cdot 3{,}375 = 6{,}75\]`,
  },
  {
    subject: 'Englisch',
    paperId: 'liniert8',
    fontId: 'schulschrift',
    style: 'everyday',
    text: String.raw`# Englisch – Essay

**Should school start later?**

Many teenagers feel tired in the first lesson. In my opinion, a later start would help students to concentrate better.

However, it would also mean that school ends later in the afternoon.`,
  },
  {
    subject: 'Geschichte',
    paperId: 'liniert8',
    fontId: 'fuellerschrift',
    style: 'fountain',
    text: String.raw`# Geschichte – Zusammenfassung

**Die Französische Revolution (1789)**

- Ursachen: Staatsschulden, Hungersnot, Ständegesellschaft
- 14. Juli 1789: Sturm auf die Bastille
- Erklärung der Menschen- und Bürgerrechte`,
  },
  {
    subject: 'Chemie',
    paperId: 'kariert5',
    style: 'clean',
    text: String.raw`# Chemie – Reaktionsgleichungen

Knallgasreaktion:

\[2\,H_2 + O_2 \rightarrow 2\,H_2O\]

Verbrennung von Methan:

\[CH_4 + 2\,O_2 \rightarrow CO_2 + 2\,H_2O\]

Die Anzahl der Atome bleibt erhalten.`,
  },
];

const FONTS = ['mynerve', 'schulschrift', 'fuellerschrift'];

interface Band {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
  /** Stiftspitze (y) je Spalte ab x0 */
  tip: Float32Array;
  /** aufsummierte Schreibzeit je Spalte ab x0 */
  cost: Float32Array;
}

interface Prepared {
  paper: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  bands: Band[];
  total: number;
  cssHeight: number;
}

function analyse(ink: HTMLCanvasElement): { bands: Band[]; total: number } {
  const w = ink.width;
  const h = ink.height;
  const data = ink.getContext('2d')!.getImageData(0, 0, w, h).data;
  const rows = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    const o = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[o + x * 4 + 3] > 40) {
        rows[y] = 1;
        break;
      }
    }
  }
  // Zeilenbänder; kleine Lücken (i-Punkte, Brüche) zusammenfassen
  const gap = Math.max(2, Math.round(h / 400));
  const spans: [number, number][] = [];
  let start = -1;
  let last = -1;
  for (let y = 0; y < h; y++) {
    if (!rows[y]) continue;
    if (start < 0) start = y;
    else if (y - last > gap) {
      spans.push([start, last]);
      start = y;
    }
    last = y;
  }
  if (start >= 0) spans.push([start, last]);
  const bands: Band[] = [];
  let total = 0;
  for (const [y0, y1] of spans) {
    if (y1 - y0 < 2) continue;
    let x0 = w;
    let x1 = 0;
    const cols = new Float32Array(w);
    const has = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      let sy = 0;
      let n = 0;
      for (let y = y0; y <= y1; y++) {
        const a = data[(y * w + x) * 4 + 3];
        if (a > 40) {
          sy += y * a;
          n += a;
        }
      }
      if (n) {
        has[x] = 1;
        cols[x] = sy / n;
        if (x < x0) x0 = x;
        x1 = x;
      }
    }
    if (x1 <= x0) continue;
    const len = x1 - x0 + 1;
    const tip = new Float32Array(len);
    const cost = new Float32Array(len);
    const mid = (y0 + y1) / 2;
    let prev = mid;
    let acc = 0;
    for (let i = 0; i < len; i++) {
      const x = x0 + i;
      const target = has[x] ? cols[x] : prev * 0.92 + mid * 0.08;
      prev = prev + (target - prev) * 0.35;
      tip[i] = prev;
      acc += has[x] ? 1 : 0.12;
      cost[i] = acc;
    }
    bands.push({ y0, y1, x0, x1, tip, cost });
    total += acc + len * 0.05 + 40; // kurzer Absetzer am Zeilenende
  }
  return { bands, total };
}

function settingsFor(ex: SheetExample): Partial<Settings> {
  const style = STYLE_PRESETS.find((p) => p.id === (ex.style ?? 'ipad'))!.values;
  return { ...paper(ex.paperId ?? 'liniert8'), format: 'A5', fontId: ex.fontId ?? 'mynerve', ...style, seed: 7 };
}

function drawPen(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, lift: number) {
  ctx.save();
  ctx.translate(x, y - lift * s);
  ctx.rotate(-0.95);
  // Schatten auf dem Papier
  ctx.save();
  ctx.translate(6 * s + lift * 4 * s, 6 * s + lift * 4 * s);
  ctx.fillStyle = 'rgba(20, 24, 40, 0.13)';
  ctx.beginPath();
  ctx.roundRect(10 * s, -4.5 * s, 128 * s, 9 * s, 4.5 * s);
  ctx.fill();
  ctx.restore();
  // Spitze
  ctx.fillStyle = '#c9ccd4';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(14 * s, -4 * s);
  ctx.lineTo(14 * s, 4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b2a6b';
  ctx.beginPath();
  ctx.arc(0.8 * s, 0, 1.1 * s, 0, Math.PI * 2);
  ctx.fill();
  // Schaft
  const g = ctx.createLinearGradient(0, -5 * s, 0, 5 * s);
  g.addColorStop(0, '#2c3a73');
  g.addColorStop(0.45, '#1a2452');
  g.addColorStop(1, '#0e1533');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(14 * s, -5 * s, 120 * s, 10 * s, [1 * s, 5 * s, 5 * s, 1 * s]);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(18 * s, -3.6 * s, 110 * s, 1.2 * s);
  ctx.restore();
}

export function WritingSheet({
  examples = SUBJECT_EXAMPLES,
  className = '',
  showTabs = true,
  speed = 1,
  label = 'Beispielseite, die in Handschrift geschrieben wird',
}: {
  examples?: SheetExample[];
  className?: string;
  showTabs?: boolean;
  speed?: number;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const near = useNearViewport(box);
  const r = useHandRenderer(FONTS, near);
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(0);
  const [height, setHeight] = useState<number | null>(null);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!r || !c || w < 40) return;
    const ex = examples[idx % examples.length];
    const L = r.layers(ex.text, settingsFor(ex), w);
    const prep: Prepared = { paper: L.paper, ink: L.ink, cssHeight: L.cssHeight, ...analyse(L.ink) };
    c.width = L.paper.width;
    c.height = L.paper.height;
    c.style.height = `${L.cssHeight}px`;
    setHeight(L.cssHeight);
    const ctx = c.getContext('2d')!;
    const s = c.width / w;
    const drawAll = (alpha = 1) => {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(prep.paper, 0, 0);
      ctx.globalAlpha = alpha;
      ctx.drawImage(prep.ink, 0, 0);
      ctx.globalAlpha = 1;
    };
    if (reduced) {
      drawAll();
      const t = window.setTimeout(() => setIdx((i) => (i + 1) % examples.length), 7000);
      return () => window.clearTimeout(t);
    }
    // Schreibgeschwindigkeit: etwa 300 Tintenspalten (CSS-px) pro Sekunde
    const rate = 300 * s * speed;
    const writeDur = prep.total / rate;
    const hold = 2.8;
    const fade = 0.6;
    let raf = 0;
    let t0 = -1;
    let paused = 0;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = performance.now();
      else if (hiddenAt) {
        paused += performance.now() - hiddenAt;
        hiddenAt = 0;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    let coveredAt = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      // Während der Eröffnungsanimation (Seite verdeckt) noch nicht schreiben
      if (document.documentElement.hasAttribute('data-intro')) {
        if (!coveredAt) coveredAt = now;
        return;
      }
      if (coveredAt) {
        if (t0 >= 0) paused += now - coveredAt;
        coveredAt = 0;
      }
      if (t0 < 0) t0 = now;
      const t = (now - t0 - paused) / 1000;
      if (t >= writeDur + hold + fade) {
        cancelAnimationFrame(raf);
        setIdx((i) => (i + 1) % examples.length);
        return;
      }
      if (t >= writeDur) {
        const k = Math.max(0, (t - writeDur - hold) / fade);
        drawAll(1 - k);
        return;
      }
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(prep.paper, 0, 0);
      let budget = t * rate;
      let pen: [number, number, number] | null = null;
      for (const b of prep.bands) {
        const pad = Math.round(3 * s);
        const bandCost = b.cost[b.cost.length - 1] + b.cost.length * 0.05 + 40;
        if (budget >= bandCost) {
          ctx.drawImage(prep.ink, 0, b.y0 - pad, c.width, b.y1 - b.y0 + pad * 2, 0, b.y0 - pad, c.width, b.y1 - b.y0 + pad * 2);
          budget -= bandCost;
          continue;
        }
        // Spalte über Binärsuche in der aufsummierten Schreibzeit
        const want = budget - 0;
        let lo = 0;
        let hi = b.cost.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (b.cost[m] + m * 0.05 < want) lo = m + 1;
          else hi = m;
        }
        const x = b.x0 + lo;
        const sx = Math.max(0, x - 1);
        ctx.drawImage(prep.ink, 0, b.y0 - pad, sx, b.y1 - b.y0 + pad * 2, 0, b.y0 - pad, sx, b.y1 - b.y0 + pad * 2);
        const done = lo >= b.cost.length - 1;
        pen = [x, b.tip[Math.min(lo, b.tip.length - 1)], done ? 1 : 0];
        break;
      }
      if (pen) drawPen(ctx, pen[0], pen[1], s, pen[2]);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [r, w, idx, examples, reduced, speed]);

  const ex = examples[idx % examples.length];
  return (
    <div className={`writing-sheet ${className}`}>
      <div className="writing-sheet-paper" ref={box} style={height ? { height } : undefined}>
        {r ? <canvas ref={canvas} role="img" aria-label={`${label}: ${ex.subject}`} /> : <div className="sheet-skeleton" aria-hidden />}
      </div>
      {showTabs && (
        <div className="writing-sheet-tabs" role="tablist" aria-label="Beispiel wählen">
          {examples.map((e, i) => (
            <button key={e.subject} type="button" role="tab" aria-selected={i === idx} className={`ws-tab${i === idx ? ' active' : ''}`} onClick={() => setIdx(i)}>
              {e.subject}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
