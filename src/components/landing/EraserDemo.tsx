// Radierer-Demo der Startseite (Abschnitt „Gemacht fürs iPad“): ein Beispielblatt auf dieser
// Website, dessen Handschrift aus denselben Stiftstrichen besteht wie die radierbare
// .goodnotes-Datei (Scriptavelle Ink, `gnInk`). Papier und Tinte sind getrennt; der Radierer
// entfernt nur getroffene Striche. Wird erst beim Antippen von „Radierer ausprobieren“ geladen.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../../engine/types';
import { glyphInk, type InkStroke } from '../../export/gnInk';
import { strokeHit } from './eraserHit';
import type { HandRenderer } from '../../render/useHandRenderer';

export const DEMO_TEXT = 'Heute schreiben wir über die Zellatmung.';

/** A6 hat dasselbe Seitenverhältnis wie die A5-Vorschau: Der iPad-Rahmen behält seine Größe. */
const DEMO_SETTINGS: Partial<Settings> = {
  fontId: 'mynerve',
  format: 'A6',
  orientation: 'portrait',
  pattern: 'lined',
  lineSpacing: 13,
  margin: 'right',
  marginWidth: 12,
  pageMargins: { top: 17, bottom: 10, left: 9, right: 15 },
  seed: 7,
  inkColor: '#1f3896',
};

/** Radius des Radierers in CSS-Pixeln (Fingerspitze bzw. Pencil mit etwas Spielraum). */
const ERASER_CSS = 11;

interface DemoStroke extends InkStroke {
  word: number;
}

export default function EraserDemo({ r, cssWidth, onExit }: { r: HandRenderer; cssWidth: number; onExit: () => void }) {
  const { layout, strokes, words } = useMemo(() => {
    const layout = r.layout(DEMO_TEXT, DEMO_SETTINGS);
    const strokes: DemoStroke[] = [];
    const words: string[] = [];
    for (const line of layout.pages[0]?.lines ?? [])
      for (const w of line.words) {
        const word = words.length;
        words.push(w.text);
        for (const g of w.glyphs) for (const s of glyphInk(layout, g)) strokes.push({ ...s, word });
      }
    return { layout, strokes, words };
  }, [r]);
  const paper = useMemo(() => r.layers('', DEMO_SETTINGS, cssWidth).paper, [r, cssWidth]);
  const cssHeight = Math.round((cssWidth * layout.paper.height) / layout.paper.width);

  const [erased, setErased] = useState<ReadonlySet<number>>(() => new Set());
  const [history, setHistory] = useState<ReadonlySet<number>[]>([]);
  const [eraser, setEraser] = useState<{ x: number; y: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const live = useRef<{ id: number; before: ReadonlySet<number>; last: [number, number] | null } | null>(null);
  const erasedRef = useRef<ReadonlySet<number>>(erased);

  // Zeichnen: Papier unverändert, darüber nur die nicht radierten Striche
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const k = (cssWidth * dpr) / layout.paper.width;
    c.width = Math.round(layout.paper.width * k);
    c.height = Math.round(layout.paper.height * k);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(paper, 0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach((s, i) => {
      if (erased.has(i)) return;
      ctx.strokeStyle = `rgb(${s.color.map((v) => Math.round(v * 255)).join(',')})`;
      ctx.lineWidth = Math.max(0.6, s.width * k);
      ctx.beginPath();
      ctx.moveTo(s.pts[0] * k, s.pts[1] * k);
      if (s.pts.length === 2) ctx.lineTo(s.pts[0] * k + 0.01, s.pts[1] * k);
      for (let j = 2; j + 1 < s.pts.length; j += 2) ctx.lineTo(s.pts[j] * k, s.pts[j + 1] * k);
      ctx.stroke();
    });
  }, [erased, strokes, paper, layout, cssWidth]);

  /** Bildschirmpunkt → Seitenkoordinaten (pt). Berücksichtigt CSS-Skalierung und Pixeldichte. */
  const toPage = (e: { clientX: number; clientY: number }) => {
    const b = canvas.current!.getBoundingClientRect();
    const f = layout.paper.width / b.width;
    return { x: (e.clientX - b.left) * f, y: (e.clientY - b.top) * f, r: ERASER_CSS * f, cx: e.clientX - b.left, cy: e.clientY - b.top };
  };

  const eraseAt = (x: number, y: number, rad: number) => {
    const live0 = live.current;
    const from = live0?.last ?? [x, y];
    // Zwischenpunkte, damit schnelle Bewegungen keine Lücken lassen
    const n = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / (rad / 2)));
    let next: Set<number> | null = null;
    for (let k = 1; k <= n; k++) {
      const px = from[0] + ((x - from[0]) * k) / n, py = from[1] + ((y - from[1]) * k) / n;
      strokes.forEach((s, i) => {
        if (erasedRef.current.has(i) || next?.has(i)) return;
        if (strokeHit(s, px, py, rad)) (next ??= new Set(erasedRef.current)).add(i);
      });
    }
    if (live0) live0.last = [x, y];
    if (next) {
      erasedRef.current = next;
      setErased(next);
    }
  };

  const end = useCallback(() => {
    const l = live.current;
    live.current = null;
    setEraser(null);
    if (l && erasedRef.current !== l.before) setHistory((h) => [...h, l.before]);
  }, []);

  // Fokusverlust oder Wechsel des Tabs beendet einen laufenden Strich zuverlässig
  useEffect(() => {
    const stop = () => end();
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [end]);

  // Verlässt die Demo den sichtbaren Bereich, wird der Radierer abgeschaltet
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let seen = false;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) seen = true;
      else if (seen) onExit();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [onExit]);

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    erasedRef.current = prev;
    setErased(prev);
  };
  const reset = () => {
    setHistory([]);
    erasedRef.current = new Set();
    setErased(erasedRef.current);
  };
  /** Tastatur-Alternative: das nächste noch sichtbare Wort radieren. */
  const eraseWord = () => {
    const w = strokes.find((_, i) => !erased.has(i))?.word;
    if (w === undefined) return;
    const next = new Set(erased);
    strokes.forEach((s, i) => s.word === w && next.add(i));
    setHistory((h) => [...h, erased]);
    erasedRef.current = next;
    setErased(next);
  };

  const left = strokes.length - erased.size;
  const wordsLeft = new Set(strokes.filter((_, i) => !erased.has(i)).map((s) => s.word)).size;
  const status = left === strokes.length ? 'Radiere ein Wort auf dem Blatt.' : left === 0 ? 'Alles radiert – die Linien bleiben.' : `Radiert. Noch ${wordsLeft} von ${words.length} Wörtern zu sehen, die Linien bleiben.`;

  return (
    <div className="eraser-demo" ref={wrap} onKeyDown={(e) => e.key === 'Escape' && onExit()}>
      <div className="ipad-frame eraser-frame" aria-hidden>
        <div className="ipad-screen eraser-screen" style={{ width: cssWidth, height: cssHeight }}>
          <canvas
            ref={canvas}
            data-eraser-canvas
            style={{ width: cssWidth, height: cssHeight }}
            onPointerDown={(e) => {
              if (e.button > 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              live.current = { id: e.pointerId, before: erasedRef.current, last: null };
              const p = toPage(e);
              setEraser({ x: p.cx, y: p.cy });
              eraseAt(p.x, p.y, p.r);
            }}
            onPointerMove={(e) => {
              if (!live.current || live.current.id !== e.pointerId) return;
              const p = toPage(e);
              setEraser({ x: p.cx, y: p.cy });
              eraseAt(p.x, p.y, p.r);
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
          />
          {eraser && <span className="eraser-tip" style={{ left: eraser.x, top: eraser.y, width: ERASER_CSS * 2, height: ERASER_CSS * 2 }} />}
          <span className="eraser-badge">Beispiel</span>
        </div>
      </div>
      <div className="eraser-controls">
        <p className="eraser-status" role="status" aria-live="polite">
          {status}
        </p>
        <div className="eraser-actions">
          <button type="button" className="btn btn-ghost btn-small" onClick={eraseWord} disabled={left === 0}>
            Ein Wort radieren
          </button>
          {history.length > 0 && (
            <button type="button" className="btn btn-ghost btn-small" onClick={undo}>
              Rückgängig
            </button>
          )}
          {erased.size > 0 && (
            <button type="button" className="btn btn-ghost btn-small" onClick={reset}>
              Zurücksetzen
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-small" onClick={onExit}>
            Fertig
          </button>
        </div>
        <p className="hint eraser-note">Beispiel auf dieser Website – so verhalten sich die Stiftstriche der radierbaren .goodnotes-Datei. Nichts wird gespeichert.</p>
      </div>
    </div>
  );
}
