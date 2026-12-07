// Schriftauswahl für iPad und Desktop.
//
// Hochformat / schmale Fenster: Bottom Sheet mit drei Höhen (≈30 / 55 / 88 %),
// Ziehgriff und Knöpfen. Querformat: ein- und ausblendbare, in der Breite
// verstellbare Seitenleiste (ab ~560 px zweispaltig). Kopfzeile, Suche und
// Kategorien bleiben fest, es gibt genau einen Scrollbereich. Die Auswahl bleibt
// beim Antippen offen, die Seitenvorschau aktualisiert sich sofort.

import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { GlyphFont } from '../engine/hb';
import type { Settings } from '../engine/types';
import { importFontFile, loadFont, removeCustomFont, type FontEntry } from '../fonts/manager';
import { FALLBACK_FONT_ID, PICKER_CATEGORIES, PREVIEW_SAMPLES, SAMPLE_SENTENCE } from '../fonts/registry';
import { moveFavoriteFont, setPrefs, toggleFavoriteFont, usePrefs, type PreviewMode } from '../data/prefs';
import { useRemoteConfig } from '../backend/remoteConfig';
import { SampleCanvas } from './FontPicker';
import { Slider } from './ui';

export type FontBrowserLayout = 'sheet' | 'side';

interface Props {
  layout: FontBrowserLayout;
  fonts: FontEntry[];
  settings: Settings;
  /** Dokumenttext für die Vorschau „Eigener Dokumenttext“. */
  docText: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  onFontsChanged: (selectId?: string) => void;
  onCreateHandwriting: (editId?: string) => void;
  onScanTemplate?: () => void;
  /** Platz, den die Auswahl einnimmt (Sheet: Höhe, Seitenleiste: Breite). */
  onInset?: (px: number) => void;
}

const SNAP = [0.3, 0.55, 0.88] as const;
const SIZE_LABEL = ['klein', 'mittel', 'groß'];
const SIDE_KEY = 'scriptavelle.fontSide.w';
const SHEET_KEY = 'scriptavelle.fontSheet.size';
const CAT_KEY = 'scriptavelle.fontBrowser.cat';
const SIDE_MIN = 300;

const PREVIEW_OPTIONS: { id: PreviewMode; label: string }[] = [
  { id: 'standard', label: 'Standardsatz' },
  { id: 'document', label: 'Eigener Dokumenttext' },
  { id: 'alphabet', label: 'Alphabet' },
  { id: 'math', label: 'Zahlen und Mathe' },
  { id: 'custom', label: 'Eigener Text …' },
];

function read<T>(key: string, fallback: T, store: Storage | undefined = typeof sessionStorage === 'undefined' ? undefined : sessionStorage): T {
  try {
    const v = store?.getItem(key);
    return v === null || v === undefined ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown, store: Storage | undefined = typeof sessionStorage === 'undefined' ? undefined : sessionStorage) {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    /* privat/voll – egal */
  }
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Sichtbarer Bereich inkl. Bildschirmtastatur (visualViewport). */
function useViewport() {
  const get = () => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const h = vv ? vv.height : window.innerHeight;
    const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    return { h: Math.round(h), w: window.innerWidth, kb: kb > 60 ? kb : 0 };
  };
  const [v, setV] = useState(get);
  useEffect(() => {
    const on = () => setV((old) => {
      const n = get();
      return n.h === old.h && n.w === old.w && n.kb === old.kb ? old : n;
    });
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    window.visualViewport?.addEventListener('scroll', on);
    return () => {
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('scroll', on);
    };
  }, []);
  return v;
}

/** Erster sinnvoller Satz aus dem Dokument – ohne Markdown- und Formelzeichen. */
export function documentSample(text: string): string {
  for (const raw of text.split('\n')) {
    const line = raw
      .replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ')
      .replace(/^\s*(#{1,6}|[-*+]|\d+[.)]|>)\s*/, '')
      .replace(/[*_`~]|\\[a-zA-Z]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (line.replace(/[^\p{L}\p{N}]/gu, '').length >= 3) {
      if (line.length <= 60) return line;
      const cut = line.slice(0, 60);
      return cut.slice(0, Math.max(20, cut.lastIndexOf(' '))).trim();
    }
  }
  return SAMPLE_SENTENCE;
}

export function FontBrowser({ layout, fonts: allFonts, settings, docText, onSelect, onClose, onFontsChanged, onCreateHandwriting, onScanTemplate, onInset }: Props) {
  const prefs = usePrefs();
  const { flags, hiddenFonts } = useRemoteConfig();
  const vp = useViewport();
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [cat, setCatState] = useState<string>(() => read(CAT_KEY, 'alle'));
  const [query, setQuery] = useState('');
  const [allCats, setAllCats] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [fallback, setFallback] = useState<GlyphFont | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const initialFont = useRef(settings.fontId);

  // --- Größe: Sheet-Höhe bzw. Seitenleisten-Breite -------------------------
  const [size, setSizeState] = useState<number>(() => clamp(read(SHEET_KEY, 1), 0, 2));
  const [dragH, setDragH] = useState<number | null>(null);
  const [sideW, setSideW] = useState<number>(() => read(SIDE_KEY, 380, typeof localStorage === 'undefined' ? undefined : localStorage));
  const sideMax = Math.max(SIDE_MIN, Math.min(680, Math.round(vp.w * 0.6)));
  const width = clamp(sideW, SIDE_MIN, sideMax);
  const minH = Math.min(220, vp.h * 0.4);
  const height = Math.round(dragH ?? clamp(SNAP[size] * vp.h, minH, vp.h - 24));
  const setSize = (n: number) => {
    const v = clamp(n, 0, 2);
    setSizeState(v);
    write(SHEET_KEY, v);
  };
  const setCat = (c: string) => {
    setCatState(c);
    write(CAT_KEY, c);
    setSorting(false);
    scroller.current?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    onInset?.(layout === 'sheet' ? height + vp.kb : width);
  }, [layout, height, width, vp.kb, onInset]);
  useEffect(() => () => onInset?.(0), [onInset]);

  useEffect(() => {
    loadFont(FALLBACK_FONT_ID).then(setFallback, () => undefined);
  }, []);

  // Esc schließt (außer beim Tippen in der Suche mit Inhalt)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.modal-backdrop')) return;
      const t = e.target as HTMLElement | null;
      if (t?.matches('input[type="search"]') && (t as HTMLInputElement).value) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // --- Ziehen (Sheet) --------------------------------------------------------
  const drag = useRef<{ y0: number; h0: number; t0: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const dragMove = (clientY: number) => {
    const d = drag.current;
    if (!d) return;
    const dy = clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 6) return; // erst ab echter Bewegung, damit Antippen ein Klick bleibt
    d.moved = true;
    setDragH(clamp(d.h0 - dy, 120, vp.h - 16));
  };
  const dragEnd = (clientY: number, cancelled: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved || cancelled) return setDragH(null);
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 350);
    const h = clamp(d.h0 - (clientY - d.y0), 0, vp.h);
    const v = (clientY - d.y0) / Math.max(1, performance.now() - d.t0); // px/ms, > 0 = nach unten
    setDragH(null);
    if (h < vp.h * 0.2 || (v > 1.1 && h < SNAP[0] * vp.h + 40)) return onClose();
    const fr = h / vp.h;
    let best = SNAP.reduce((bi, s, i) => (Math.abs(s - fr) < Math.abs(SNAP[bi] - fr) ? i : bi), 0);
    // schnelles Wischen: zur nächsten Stufe in Wischrichtung
    if (v > 0.5) best = [2, 1, 0].find((i) => SNAP[i] < fr + 0.02) ?? 0;
    if (v < -0.5) best = [0, 1, 2].find((i) => SNAP[i] > fr - 0.02) ?? 2;
    setSize(best);
  };
  // Bewegung über window verfolgen: Maus/Trackpad (iPad mit Tastatur) verlassen das Blatt beim Hochziehen sofort;
  // Touch und Pencil sind ohnehin implizit gebunden. Keine Zeigerbindung – sonst ginge der Klick auf den Griff verloren.
  const onDragStart = (e: RPointerEvent<HTMLDivElement>) => {
    if (layout !== 'sheet' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target as HTMLElement;
    // nur Griff und Kopfzeile ziehen – Kategorien und Suche bleiben normal bedienbar
    if (!t.closest('.fb-grip, .fb-head') || (t.closest('button') && !t.closest('.fb-grip'))) return;
    if (e.pointerType === 'mouse') e.preventDefault(); // keine Textauswahl beim Ziehen
    drag.current = { y0: e.clientY, h0: height, t0: performance.now(), moved: false };
    const id = e.pointerId;
    const move = (ev: PointerEvent) => ev.pointerId === id && dragMove(ev.clientY);
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      dragEnd(ev.clientY, ev.type === 'pointercancel');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const onGripKey = (e: RKeyboardEvent) => {
    if (e.key === 'ArrowUp') (e.preventDefault(), setSize(size + 1));
    if (e.key === 'ArrowDown') (e.preventDefault(), size === 0 ? onClose() : setSize(size - 1));
  };

  // --- Breite (Seitenleiste) -------------------------------------------------
  const resize = useRef<{ x0: number; w0: number } | null>(null);
  const setWidth = (w: number) => {
    const v = clamp(Math.round(w), SIDE_MIN, sideMax);
    setSideW(v);
    write(SIDE_KEY, v, localStorage);
  };
  const onResizeKey = (e: RKeyboardEvent) => {
    if (e.key === 'ArrowLeft') (e.preventDefault(), setWidth(width + 24));
    if (e.key === 'ArrowRight') (e.preventDefault(), setWidth(width - 24));
    if (e.key === 'Home') (e.preventDefault(), setWidth(SIDE_MIN));
    if (e.key === 'End') (e.preventDefault(), setWidth(sideMax));
  };

  // --- Liste -----------------------------------------------------------------
  const fonts = useMemo(() => (hiddenFonts.length ? allFonts.filter((f) => f.id === settings.fontId || !hiddenFonts.includes(f.id)) : allFonts), [allFonts, hiddenFonts, settings.fontId]);
  const byId = useMemo(() => new Map(fonts.map((f) => [f.id, f])), [fonts]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { alle: fonts.length, favoriten: prefs.favoriteFonts.filter((id) => byId.has(id)).length, zuletzt: prefs.recentFonts.filter((id) => byId.has(id)).length };
    for (const k of PICKER_CATEGORIES) c[k.id] = fonts.filter((f) => k.test(f)).length;
    return c;
  }, [fonts, byId, prefs.favoriteFonts, prefs.recentFonts]);
  const cats = useMemo(
    () => [
      { id: 'alle', label: 'Alle' },
      { id: 'favoriten', label: 'Favoriten' },
      { id: 'zuletzt', label: 'Zuletzt verwendet' },
      ...PICKER_CATEGORIES.filter((c) => !c.more || counts[c.id] > 0),
    ],
    [counts],
  );
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    let list: FontEntry[];
    if (cat === 'favoriten') list = prefs.favoriteFonts.map((id) => byId.get(id)).filter((f): f is FontEntry => !!f);
    else if (cat === 'zuletzt') list = prefs.recentFonts.map((id) => byId.get(id)).filter((f): f is FontEntry => !!f);
    else {
      const c = PICKER_CATEGORIES.find((x) => x.id === cat);
      list = c ? fonts.filter((f) => c.test(f)) : fonts;
    }
    if (q) {
      const labels = (f: FontEntry) => PICKER_CATEGORIES.filter((c) => c.test(f)).map((c) => c.label).join(' ');
      list = list.filter((f) => `${f.name} ${f.description} ${f.family ?? ''} ${labels(f)}`.toLowerCase().includes(q));
    }
    return list;
  }, [cat, q, fonts, byId, prefs.favoriteFonts, prefs.recentFonts]);

  const sampleText = useMemo(() => {
    switch (prefs.previewMode) {
      case 'document':
        return documentSample(docText);
      case 'alphabet':
        return PREVIEW_SAMPLES.alphabet;
      case 'math':
        return PREVIEW_SAMPLES.math;
      case 'custom':
        return prefs.previewText.trim() || SAMPLE_SENTENCE;
      default:
        return SAMPLE_SENTENCE;
    }
  }, [prefs.previewMode, prefs.previewText, docText]);

  // Proben hängen nicht von der gewählten Schrift ab: Auswahl zeichnet nicht alles neu
  const { fontId: _ignored, ...rest } = settings;
  void _ignored;
  const restKey = JSON.stringify(rest);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sampleBase = useMemo(() => ({ ...settings, fontId: '' }), [restKey]);

  // gewählte Schrift sichtbar halten (beim Öffnen und beim Kategoriewechsel)
  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('.fb-card.selected');
    el?.scrollIntoView({ block: 'nearest' });
    // nur beim Öffnen / Kategoriewechsel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, layout]);
  // aktive Kategorie sichtbar halten
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('.fb-cat.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [cat, allCats]);

  const select = useCallback((id: string) => onSelect(id), [onSelect]);
  const current = byId.get(settings.fontId);
  const previous = initialFont.current !== settings.fontId ? byId.get(initialFont.current) : undefined;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setMsg(null);
    try {
      const res = await importFontFile(file);
      onFontsChanged(res.entry.id);
      setMsg(res.warning ? { kind: 'info', text: res.warning } : { kind: 'info', text: `„${res.entry.name}“ wurde importiert und bleibt auf diesem Gerät gespeichert.` });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message || 'Die Datei konnte nicht gelesen werden.' });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const style = layout === 'sheet' ? { height, bottom: vp.kb } : { width };
  const cls = `fb fb-${layout}${dragH !== null ? ' dragging' : ''}${layout === 'sheet' ? ` size-${size}` : ''}${layout === 'side' && width >= 560 ? ' fb-two' : ''}`;

  return (
    <div ref={root} className={cls} style={style} role="dialog" aria-modal="false" aria-label="Schrift wählen">
      {layout === 'side' && (
        <div
          className="fb-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Breite der Schriftauswahl"
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax}
          aria-valuenow={width}
          tabIndex={0}
          onKeyDown={onResizeKey}
          onDoubleClick={() => setWidth(380)}
          onPointerDown={(e) => {
            resize.current = { x0: e.clientX, w0: width };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => resize.current && setWidth(resize.current.w0 - (e.clientX - resize.current.x0))}
          onPointerUp={() => (resize.current = null)}
          onPointerCancel={() => (resize.current = null)}
        />
      )}
      <div className="fb-top" onPointerDown={onDragStart}>
        {layout === 'sheet' && (
          <button
            type="button"
            className="fb-grip"
            aria-label={`Höhe der Schriftauswahl: ${SIZE_LABEL[size]}. Antippen oder ziehen zum Ändern.`}
            onKeyDown={onGripKey}
            onClick={() => !justDragged.current && setSize(size === 2 ? 0 : size + 1)}
          >
            <span aria-hidden />
          </button>
        )}
        <header className="fb-head">
          <div className="fb-title">
            <strong>Schrift</strong>
            {current && <span className="fb-current">{current.name}</span>}
          </div>
          <div className="fb-head-actions">
            {previous && (
              <button type="button" className="btn btn-ghost btn-small fb-restore" onClick={() => select(previous.id)} title={`Zurück zu „${previous.name}“`} aria-label={`Zurück zu „${previous.name}“`}>
                ↺ <span className="fb-restore-name">{previous.name}</span>
              </button>
            )}
            {layout === 'sheet' && (
              <button type="button" className="icon-btn fb-size-btn" onClick={() => setSize(size === 2 ? 1 : 2)} aria-label={size === 2 ? 'Schriftauswahl verkleinern' : 'Schriftauswahl vergrößern'}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
                  <path d={size === 2 ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            <button type="button" className="btn btn-primary btn-small fb-done" onClick={onClose}>
              Fertig
            </button>
          </div>
        </header>
        <div className="fb-tools">
          <label className="search-field fb-search">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
              <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Schrift suchen" aria-label="Schrift suchen" enterKeyHint="search" />
          </label>
          <label className="fb-preview-select">
            <span className="visually-hidden">Vorschautext</span>
            <select value={prefs.previewMode} onChange={(e) => setPrefs({ previewMode: e.target.value as PreviewMode })} aria-label="Vorschautext">
              {PREVIEW_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {prefs.previewMode === 'custom' && (
          <input
            className="text-field fb-custom-text"
            value={prefs.previewText}
            maxLength={120}
            onChange={(e) => setPrefs({ previewText: e.target.value })}
            placeholder={`Eigener Vorschautext – z. B. „${SAMPLE_SENTENCE}“`}
            aria-label="Eigener Vorschautext"
          />
        )}
        <nav className={`fb-cats${allCats ? ' all' : ''}`} aria-label="Kategorien">
          <div className="fb-cat-row" role="group">
            {cats.map((c) => (
              <button key={c.id} type="button" className={`fb-cat${cat === c.id ? ' active' : ''}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                {c.id === 'favoriten' && <span aria-hidden>♥ </span>}
                {c.label}
                <span className="fb-count">{counts[c.id] ?? 0}</span>
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn fb-cats-toggle" aria-expanded={allCats} aria-label={allCats ? 'Kategorien einklappen' : 'Alle Kategorien zeigen'} onClick={() => setAllCats((v) => !v)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              {allCats ? (
                <path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v6H4zM14 15h6v6h-6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              )}
            </svg>
          </button>
        </nav>
      </div>

      <div className="fb-scroll" ref={scroller}>
        {cat === 'favoriten' && shown.length > 1 && !q && (
          <div className="fb-list-head">
            <span className="hint">Reihenfolge gilt auf allen Geräten.</span>
            <button type="button" className="btn btn-ghost btn-small" aria-pressed={sorting} onClick={() => setSorting((v) => !v)}>
              {sorting ? 'Fertig sortiert' : 'Reihenfolge ändern'}
            </button>
          </div>
        )}
        <div className="fb-grid" role="list" aria-label={`Schriften: ${cats.find((c) => c.id === cat)?.label ?? 'Alle'}`}>
          {shown.map((f, i) => (
            <FontCard
              key={f.id}
              entry={f}
              selected={settings.fontId === f.id}
              favorite={prefs.favoriteFonts.includes(f.id)}
              tweak={prefs.fontTweaks[f.id]}
              sampleBase={sampleBase}
              fallback={fallback}
              text={sampleText}
              sorting={sorting}
              first={i === 0}
              last={i === shown.length - 1}
              infoOpen={info === f.id}
              confirmRemove={confirmRemove === f.id}
              onSelect={select}
              onInfo={(id) => setInfo((v) => (v === id ? null : id))}
              onEditDrawn={onCreateHandwriting}
              onAskRemove={setConfirmRemove}
              onRemoved={async (id) => {
                setConfirmRemove(null);
                await removeCustomFont(id);
                onFontsChanged();
              }}
            />
          ))}
        </div>
        {!shown.length && (
          <p className="hint fb-empty">
            {cat === 'favoriten' && !q ? 'Noch keine Favoriten – tippe auf das Herz einer Schrift.' : cat === 'zuletzt' && !q ? 'Noch keine zuletzt verwendeten Schriften.' : 'Keine passende Schrift gefunden.'}
          </p>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".ttf,.otf,font/ttf,font/otf,application/x-font-ttf,application/x-font-otf,application/font-sfnt"
          hidden
          onChange={(e) => onFile(e.target.files?.[0])}
          data-testid="font-input"
        />
        <div className="fb-more">
          {flags.handwriting_creator && (
            <button type="button" className="btn btn-secondary" onClick={() => onCreateHandwriting()}>
              ✎ Eigene Handschrift erstellen
            </button>
          )}
          {onScanTemplate && flags.template_scan && (
            <button type="button" className="btn btn-secondary" onClick={onScanTemplate}>
              Handschrift aus Vorlage scannen
            </button>
          )}
          {flags.font_import && (
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={importing}>
              {importing ? 'Schrift wird geprüft …' : '+ Schrift importieren (TTF/OTF)'}
            </button>
          )}
        </div>
        {msg && (
          <p className={`note ${msg.kind === 'error' ? 'note-error' : 'note-info'}`} role={msg.kind === 'error' ? 'alert' : 'status'}>
            {msg.text}
          </p>
        )}
      </div>
    </div>
  );
}

interface CardProps {
  entry: FontEntry;
  selected: boolean;
  favorite: boolean;
  tweak?: { size: number; wordSpacing: number };
  sampleBase: Settings;
  fallback: GlyphFont | null;
  text: string;
  sorting: boolean;
  first: boolean;
  last: boolean;
  infoOpen: boolean;
  confirmRemove: boolean;
  onSelect: (id: string) => void;
  onInfo: (id: string) => void;
  onEditDrawn: (id: string) => void;
  onAskRemove: (id: string | null) => void;
  onRemoved: (id: string) => void;
}

const FontCard = memo(function FontCard({ entry: f, selected, favorite, tweak, sampleBase, fallback, text, sorting, first, last, infoOpen, confirmRemove, onSelect, onInfo, onEditDrawn, onAskRemove, onRemoved }: CardProps) {
  const labels = PICKER_CATEGORIES.filter((c) => !c.more && c.test(f)).map((c) => c.label);
  return (
    <div className={`fb-card${selected ? ' selected' : ''}`} role="listitem">
      <button type="button" className="fb-card-main" aria-pressed={selected} onClick={() => onSelect(f.id)} data-font={f.id} aria-label={`${f.name}${selected ? ' (ausgewählt)' : ''}`}>
        <span className="fb-card-head">
          <span className="fb-name">{f.name}</span>
          {selected && (
            <span className="fb-check" aria-hidden>
              <svg viewBox="0 0 24 24" width="14" height="14">
                <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </span>
        <SampleCanvas entry={f} settings={sampleBase} fallback={fallback} text={text} />
        {f.description && <span className="fb-desc">{f.description}</span>}
      </button>
      <div className="fb-card-actions">
        {sorting ? (
          <>
            <button type="button" className="icon-btn" disabled={first} aria-label={`${f.name} nach oben`} onClick={() => moveFavoriteFont(f.id, -1)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button type="button" className="icon-btn" disabled={last} aria-label={`${f.name} nach unten`} onClick={() => moveFavoriteFont(f.id, 1)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`icon-btn heart${favorite ? ' on' : ''}`}
              aria-pressed={favorite}
              aria-label={favorite ? `${f.name} aus Favoriten entfernen` : `${f.name} zu Favoriten hinzufügen`}
              onClick={() => toggleFavoriteFont(f.id)}
            >
              <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
                <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
              </svg>
            </button>
            <button type="button" className={`icon-btn fb-info-btn${infoOpen ? ' on' : ''}`} aria-expanded={infoOpen} aria-label={`Informationen und Feinabstimmung zu ${f.name}`} onClick={() => onInfo(f.id)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <path d="M12 11v5.5M12 7.6v.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </>
        )}
      </div>
      {infoOpen && (
        <div className="fb-info">
          <dl>
            {f.family && (
              <>
                <dt>Originalschrift</dt>
                <dd>{f.family}</dd>
              </>
            )}
            {f.author && (
              <>
                <dt>Gestaltung</dt>
                <dd>{f.author.split(' – ')[1] ?? f.author}</dd>
              </>
            )}
            <dt>Lizenz</dt>
            <dd>
              {f.custom ? (
                'Eigene Datei – Nutzungsrechte liegen bei dir'
              ) : f.licenseFile ? (
                <a href={`./fonts/licenses/${f.licenseFile}`} target="_blank" rel="noreferrer">
                  {f.licenseName}
                </a>
              ) : (
                f.licenseName
              )}
            </dd>
            {labels.length > 0 && (
              <>
                <dt>Kategorien</dt>
                <dd>{labels.join(', ')}</dd>
              </>
            )}
          </dl>
          <Slider label="Größe dieser Schrift" value={tweak?.size ?? 100} min={70} max={140} unit=" %" onChange={(v) => setPrefs((p) => ({ fontTweaks: { ...p.fontTweaks, [f.id]: { size: v, wordSpacing: p.fontTweaks[f.id]?.wordSpacing ?? 100 } } }))} />
          <Slider label="Wortabstand dieser Schrift" value={tweak?.wordSpacing ?? 100} min={60} max={160} unit=" %" onChange={(v) => setPrefs((p) => ({ fontTweaks: { ...p.fontTweaks, [f.id]: { size: p.fontTweaks[f.id]?.size ?? 100, wordSpacing: v } } }))} />
          <div className="button-row">
            {tweak && (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() =>
                  setPrefs((p) => {
                    const t = { ...p.fontTweaks };
                    delete t[f.id];
                    return { fontTweaks: t };
                  })
                }
              >
                Feinabstimmung zurücksetzen
              </button>
            )}
            {f.custom && f.drawn && (
              <button type="button" className="btn btn-secondary btn-small" onClick={() => onEditDrawn(f.id)}>
                ✎ Bearbeiten
              </button>
            )}
            {f.custom &&
              (confirmRemove ? (
                <>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => onRemoved(f.id)}>
                    Endgültig entfernen
                  </button>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => onAskRemove(null)}>
                    Behalten
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost btn-small danger-text" onClick={() => onAskRemove(f.id)}>
                  Entfernen …
                </button>
              ))}
          </div>
          <p className="hint">Die Feinabstimmung gilt für alle Dokumente mit dieser Schrift.</p>
        </div>
      )}
    </div>
  );
});
