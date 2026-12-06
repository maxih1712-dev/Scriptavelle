import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { PathCmd, Settings } from '../engine/types';
import { DrawnFont, strokeOutline, type DrawnGlyph, type DrawnStroke, type HandwritingSet } from '../fonts/drawn';
import { DRAWN_PREFIX, loadHandwriting, saveHandwriting } from '../fonts/manager';
import { drawSnippet } from '../render/snippet';
import { sampleSettings } from './FontPicker';
import { Dialog, Segmented, Slider } from './ui';

const GROUPS: { id: string; label: string; chars: string }[] = [
  { id: 'lower', label: 'abc', chars: 'abcdefghijklmnopqrstuvwxyzäöüß' },
  { id: 'upper', label: 'ABC', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ' },
  { id: 'digits', label: '123', chars: '0123456789' },
  { id: 'symbols', label: 'Zeichen', chars: '.,;:!?-–()[]+=/%"\'·×÷<>√π²³€&@#*' },
];
const VARIANTS = 3;

// Zeichenfeld in Schrifteinheiten: Breite 1000, oben 920, unten -380
const PAD_W = 1000;
const PAD_TOP = 920;
const PAD_BOTTOM = -380;
const PAD_H = PAD_TOP - PAD_BOTTOM;

function toPath(cmds: PathCmd[]): Path2D {
  const p = new Path2D();
  for (const c of cmds) {
    if (c.t === 'M') p.moveTo(c.v[0], c.v[1]);
    else if (c.t === 'L') p.lineTo(c.v[0], c.v[1]);
    else if (c.t === 'Q') p.quadraticCurveTo(c.v[0], c.v[1], c.v[2], c.v[3]);
    else if (c.t === 'C') p.bezierCurveTo(c.v[0], c.v[1], c.v[2], c.v[3], c.v[4], c.v[5]);
    else p.closePath();
  }
  return p;
}

function newSet(): HandwritingSet {
  const now = Date.now();
  return { id: `${DRAWN_PREFIX}${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: 'Meine Handschrift', glyphs: [], thickness: 58, createdAt: now, updatedAt: now };
}

interface PadProps {
  strokes: DrawnStroke[];
  thickness: number;
  ghost: string | null;
  onStroke: (s: DrawnStroke) => void;
}

function DrawPad({ strokes, thickness, ghost, onStroke }: PadProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ id: number; pts: number[] } | null>(null);
  const penSeen = useRef(false);
  const [size, setSize] = useState({ w: 300, h: 390 });

  useEffect(() => {
    const c = ref.current?.parentElement;
    if (!c) return;
    const ro = new ResizeObserver(() => {
      const w = Math.min(c.clientWidth, 460);
      setSize({ w, h: Math.round((w * PAD_H) / PAD_W) });
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const redraw = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== Math.round(size.w * dpr)) c.width = Math.round(size.w * dpr);
    if (c.height !== Math.round(size.h * dpr)) c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d')!;
    const k = c.width / PAD_W;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    // Hilfslinien
    const y = (v: number) => (PAD_TOP - v) * k;
    const line = (v: number, color: string, dash: number[] = [], w = 1) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w * dpr;
      ctx.setLineDash(dash.map((d) => d * dpr));
      ctx.beginPath();
      ctx.moveTo(0, y(v));
      ctx.lineTo(c.width, y(v));
      ctx.stroke();
    };
    ctx.fillStyle = '#f3f6fc';
    ctx.fillRect(0, y(500), c.width, y(0) - y(500));
    line(720, '#c9d2e3', [6, 5]);
    line(500, '#9fb0d0', [6, 5]);
    line(0, '#5c6f99', [], 1.6);
    line(-280, '#c9d2e3', [6, 5]);
    ctx.setLineDash([]);
    if (ghost) {
      ctx.fillStyle = 'rgba(120, 130, 150, 0.16)';
      ctx.font = `${720 * k * 1.02}px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(ghost, c.width / 2, y(0));
    }
    // Striche: Schrifteinheiten (y nach oben) → Pixel
    ctx.setTransform(k, 0, 0, -k, 0, PAD_TOP * k);
    ctx.fillStyle = '#1f3896';
    const all = live.current ? [...strokes, { pts: live.current.pts }] : strokes;
    for (const s of all) ctx.fill(toPath(strokeOutline(s, thickness)));
  }, [strokes, thickness, ghost, size]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const toUnits = (e: { clientX: number; clientY: number }, c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * PAD_W, PAD_TOP - ((e.clientY - r.top) / r.height) * PAD_H];
  };
  const pressureOf = (e: PointerEvent | React.PointerEvent) => (e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5);

  return (
    <canvas
      ref={ref}
      className="draw-pad"
      style={{ width: size.w, height: size.h }}
      onPointerDown={(e) => {
        if (e.pointerType === 'pen') penSeen.current = true;
        // Handballen ignorieren, sobald ein Stift benutzt wird
        if (e.pointerType === 'touch' && penSeen.current) return;
        if (live.current) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const [x, y] = toUnits(e, e.currentTarget);
        live.current = { id: e.pointerId, pts: [x, y, pressureOf(e)] };
        redraw();
      }}
      onPointerMove={(e) => {
        const l = live.current;
        if (!l || l.id !== e.pointerId) return;
        const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
        for (const ev of evs.length ? evs : [e.nativeEvent]) {
          const [x, y] = toUnits(ev, e.currentTarget);
          l.pts.push(x, y, pressureOf(ev));
        }
        redraw();
      }}
      onPointerUp={(e) => {
        const l = live.current;
        if (!l || l.id !== e.pointerId) return;
        live.current = null;
        if (l.pts.length >= 3) onStroke({ pts: l.pts.map((v) => Math.round(v * 10) / 10) });
      }}
      onPointerCancel={(e) => {
        if (live.current?.id === e.pointerId) {
          live.current = null;
          redraw();
        }
      }}
    />
  );
}

function GlyphThumb({ glyph, thickness }: { glyph: DrawnGlyph | undefined; thickness: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    c.width = 52;
    c.height = 68;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!glyph?.strokes.length) return;
    const k = c.width / PAD_W;
    ctx.setTransform(k, 0, 0, -k, 0, PAD_TOP * k);
    ctx.fillStyle = '#1f3896';
    for (const s of glyph.strokes) ctx.fill(toPath(strokeOutline(s, thickness)));
  }, [glyph, thickness]);
  return <canvas ref={ref} className="glyph-thumb" aria-hidden />;
}

interface Props {
  editId?: string;
  settings: Settings;
  fallback: GlyphFont | null;
  onClose: () => void;
  onSaved: (id: string, persisted: boolean) => void;
}

export function HandwritingCreator({ editId, settings, fallback, onClose, onSaved }: Props) {
  const [set, setSet] = useState<HandwritingSet>(newSet);
  const [group, setGroup] = useState(GROUPS[0].id);
  const [ch, setCh] = useState('a');
  const [variant, setVariant] = useState(0);
  const [ghost, setGhost] = useState(true);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<HandwritingSet['glyphs'][]>([]);
  const preview = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!editId) return;
    loadHandwriting(editId).then((h) => h && setSet(h));
  }, [editId]);

  const glyphOf = (c: string, v: number) => set.glyphs.find((g) => g.ch === c && g.variant === v);
  const current = glyphOf(ch, variant);
  const chars = GROUPS.find((g) => g.id === group)!.chars;
  const doneCount = useMemo(() => new Set(set.glyphs.filter((g) => g.strokes.length).map((g) => g.ch)).size, [set.glyphs]);

  const updateGlyph = (fn: (strokes: DrawnStroke[]) => DrawnStroke[]) => {
    setHistory((h) => [...h.slice(-40), set.glyphs]);
    setSet((s) => {
      const others = s.glyphs.filter((g) => !(g.ch === ch && g.variant === variant));
      const strokes = fn(s.glyphs.find((g) => g.ch === ch && g.variant === variant)?.strokes ?? []);
      return { ...s, glyphs: strokes.length ? [...others, { ch, variant, strokes }] : others, updatedAt: Date.now() };
    });
  };

  const next = () => {
    const all = GROUPS.flatMap((g) => [...g.chars]);
    const i = all.indexOf(ch);
    const n = all[(i + 1) % all.length];
    setCh(n);
    setGroup(GROUPS.find((g) => g.chars.includes(n))!.id);
    setVariant(0);
  };

  // Testzeile mit der entstehenden Handschrift
  const font = useMemo(() => (set.glyphs.length ? new DrawnFont(set) : null), [set]);
  useEffect(() => {
    const c = preview.current;
    if (!c) return;
    if (!font || !fallback) {
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const text = 'Schüler messen die Größe der Straße.';
    const lay = layoutDocument(text, sampleSettings(settings, set.id), { main: font, profile: { wordSpacing: 1, connected: false, sizeAdjust: 1 }, fallback });
    drawSnippet(c, lay, { pad: 4 });
  }, [font, fallback, settings, set.id]);

  const [consent, setConsent] = useState(() => !!editId);
  const save = async () => {
    if (!set.glyphs.length || !consent) return;
    setSaving(true);
    const s = { ...set, name: set.name.trim() || 'Meine Handschrift', updatedAt: Date.now() };
    const persisted = await saveHandwriting(s);
    setSaving(false);
    onSaved(s.id, persisted);
  };

  return (
    <Dialog
      title="Eigene Handschrift erstellen"
      onClose={onClose}
      wide
      className="creator"
      footer={
        <>
          <span className="hint">{doneCount} Zeichen geschrieben · fehlende Zeichen kommen aus der Schülerhandschrift</span>
          <label className="consent compact">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Meine eigene Handschrift (oder mit Zustimmung der Person) – keine Unterschrift. Wird privat gespeichert, mit Konto nur für dich synchronisiert.</span>
          </label>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!set.glyphs.length || saving || !consent}>
            {saving ? 'Wird gespeichert …' : 'Speichern & verwenden'}
          </button>
        </>
      }
    >
      <div className="creator-top">
        <label className="creator-name">
          <span className="slider-label">Name</span>
          <input className="text-field" value={set.name} onChange={(e) => setSet((s) => ({ ...s, name: e.target.value }))} maxLength={40} />
        </label>
        <Slider label="Strichstärke" value={set.thickness} min={25} max={110} step={1} format={(v) => `${v}`} onChange={(thickness) => setSet((s) => ({ ...s, thickness, updatedAt: Date.now() }))} />
      </div>
      <div className="creator-main">
        <div className="creator-chars">
          <Segmented label="Zeichengruppe" value={group} onChange={setGroup} options={GROUPS.map((g) => ({ value: g.id, label: g.label }))} />
          <div className="char-grid" role="listbox" aria-label="Zeichen">
            {[...chars].map((c) => {
              const n = set.glyphs.filter((g) => g.ch === c && g.strokes.length).length;
              return (
                <button
                  key={c}
                  type="button"
                  role="option"
                  aria-selected={c === ch}
                  className={`char-cell${c === ch ? ' active' : ''}${n ? ' done' : ''}`}
                  onClick={() => {
                    setCh(c);
                    setVariant(0);
                  }}
                >
                  {n > 0 ? <GlyphThumb glyph={glyphOf(c, 0) ?? set.glyphs.find((g) => g.ch === c)} thickness={set.thickness} /> : <span>{c}</span>}
                  {n > 0 && <small>{n}</small>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="creator-pad">
          <div className="pad-head">
            <strong className="pad-char">„{ch}“</strong>
            <Segmented
              label="Variante"
              value={variant}
              onChange={setVariant}
              options={Array.from({ length: VARIANTS }, (_, i) => ({ value: i, label: `Variante ${i + 1}${glyphOf(ch, i) ? ' ✓' : ''}` }))}
            />
          </div>
          <div className="pad-wrap">
            <DrawPad strokes={current?.strokes ?? []} thickness={set.thickness} ghost={ghost ? ch : null} onStroke={(s) => updateGlyph((st) => [...st, s])} />
          </div>
          <div className="pad-tools">
            <button type="button" className="btn btn-ghost btn-small" onClick={() => updateGlyph((st) => st.slice(0, -1))} disabled={!current?.strokes.length}>
              ↶ Strich zurück
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => updateGlyph(() => [])} disabled={!current?.strokes.length}>
              Löschen
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              disabled={!history.length}
              onClick={() => {
                const prev = history[history.length - 1];
                setHistory((h) => h.slice(0, -1));
                setSet((s) => ({ ...s, glyphs: prev, updatedAt: Date.now() }));
              }}
            >
              Rückgängig
            </button>
            <label className="ghost-toggle">
              <input type="checkbox" checked={ghost} onChange={(e) => setGhost(e.target.checked)} /> Vorlage
            </label>
            <button type="button" className="btn btn-secondary btn-small" onClick={next}>
              Nächstes Zeichen →
            </button>
          </div>
          <p className="hint">
            Schreibe das Zeichen auf die Grundlinie (dunkle Linie); Kleinbuchstaben reichen bis zur gestrichelten Mittellinie. Mehrere Varianten wechseln sich
            beim Schreiben automatisch ab. Mit dem Apple Pencil wird die Handfläche ignoriert.
          </p>
        </div>
      </div>
      <div className="creator-preview">
        <span className="slider-label">Testzeile</span>
        <canvas ref={preview} className="creator-preview-canvas" aria-label="Testzeile mit der eigenen Handschrift" role="img" />
      </div>
    </Dialog>
  );
}
