import { useEffect, useMemo, useRef, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { Settings } from '../engine/types';
import { importFontFile, loadFont, removeCustomFont, type FontEntry } from '../fonts/manager';
import { FALLBACK_FONT_ID, FONT_CATEGORIES, SAMPLE_SENTENCE, type FontTag } from '../fonts/registry';
import { setPrefs, toggleFavoriteFont, usePrefs } from '../data/prefs';
import { Slider } from './ui';
import { useRemoteConfig } from '../backend/remoteConfig';
import { drawSnippet, snippetScale } from '../render/snippet';

/** Einstellungen für Schriftproben: eine Zeile auf transparentem Papier. */
export function sampleSettings(s: Settings, fontId: string): Settings {
  return {
    ...s,
    fontId,
    pattern: 'blank',
    margin: 'none',
    paperColor: 'transparent',
    holes: false,
    header: false,
    format: 'A4',
    orientation: 'landscape',
    lineSpacing: 8,
    sizePct: 100,
    pageMargins: { top: 10, bottom: 10, left: 10, right: 10 },
    mathAuto: false,
  };
}

const COMPACT_SAMPLE = 'Schöne Größe';

function SampleCanvas({ entry, settings, fallback, text }: { entry: FontEntry; settings: Settings; fallback: GlyphFont | null; text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [font, setFont] = useState<GlyphFont | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);

  // Schriften erst laden, wenn die Probe sichtbar wird
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    loadFont(entry.id)
      .then((f) => alive && setFont(f))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [entry.id, visible]);

  const s = useMemo(() => sampleSettings(settings, entry.id), [settings, entry.id]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !font) return;
    const sentence = entry.drawn ? sampleForDrawn(font) : text || SAMPLE_SENTENCE;
    const fonts = { main: font, profile: entry.profile, fallback };
    let lay = layoutDocument(sentence, s, fonts);
    // In hohen Vorschaufeldern zweizeilig setzen, wenn die Schrift dadurch größer wird
    const words = sentence.split(' ');
    const w = c.clientWidth || 260;
    const h = c.clientHeight || 40;
    if (words.length > 3 && h >= 56) {
      const mid = Math.ceil(words.length / 2);
      const two = layoutDocument(`${words.slice(0, mid).join(' ')}\n${words.slice(mid).join(' ')}`, { ...s, lineSpacing: 6.5 }, fonts);
      if (snippetScale(two, w, h) > snippetScale(lay, w, h) * 1.08) lay = two;
    }
    drawSnippet(c, lay, { pad: 2 });
  }, [font, s, entry, fallback, text]);

  if (failed) return <span className="font-sample-error">Vorschau nicht verfügbar</span>;
  return <canvas ref={ref} className="font-sample" aria-hidden />;
}

function sampleForDrawn(font: GlyphFont): string {
  const chars = (font as unknown as { chars?: string[] }).chars ?? [];
  const words = SAMPLE_SENTENCE.split(' ').filter((w) => [...w].every((c) => font.has(c)));
  if (words.length >= 2) return words.join(' ');
  return chars.slice(0, 18).join('') || '…';
}

interface Props {
  fonts: FontEntry[];
  settings: Settings;
  onSelect: (id: string) => void;
  onFontsChanged: (selectId?: string) => void;
  onCreateHandwriting: (editId?: string) => void;
  /** Große Bibliotheksansicht (Raster) statt Seitenleiste */
  large?: boolean;
  onOpenLibrary?: () => void;
  onScanTemplate?: () => void;
}

type Filter = FontTag | 'alle' | 'eigene' | 'favoriten';

export function FontPicker({ fonts: allFonts, settings, onSelect, onFontsChanged, onCreateHandwriting, large, onOpenLibrary, onScanTemplate }: Props) {
  const { flags, hiddenFonts } = useRemoteConfig();
  // vom Betrieb ausgeblendete Schriften (die gerade gewählte bleibt sichtbar)
  const fonts = useMemo(() => (hiddenFonts.length ? allFonts.filter((f) => f.id === settings.fontId || !hiddenFonts.includes(f.id)) : allFonts), [allFonts, hiddenFonts, settings.fontId]);
  const fileRef = useRef<HTMLInputElement>(null);
  const prefs = usePrefs();
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('alle');
  const [query, setQuery] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [fallback, setFallback] = useState<GlyphFont | null>(null);

  useEffect(() => {
    loadFont(FALLBACK_FONT_ID).then(setFallback, () => undefined);
  }, []);

  const byId = useMemo(() => new Map(fonts.map((f) => [f.id, f])), [fonts]);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    let list = fonts;
    if (filter === 'eigene') list = list.filter((f) => f.custom);
    else if (filter === 'favoriten') list = prefs.favoriteFonts.map((id) => byId.get(id)).filter((f): f is FontEntry => !!f);
    else if (filter !== 'alle') list = list.filter((f) => f.tags.includes(filter));
    if (q) {
      const catLabels = (f: FontEntry) => f.tags.map((t) => FONT_CATEGORIES.find((c) => c.tag === t)?.label ?? '').join(' ');
      list = list.filter((f) => `${f.name} ${f.description} ${f.family ?? ''} ${catLabels(f)}`.toLowerCase().includes(q));
    }
    return list;
  }, [fonts, filter, q, prefs.favoriteFonts, byId]);
  const hasCustom = fonts.some((f) => f.custom);
  const showShortcuts = !large && filter === 'alle' && !q;
  const favs = prefs.favoriteFonts.map((id) => byId.get(id)).filter((f): f is FontEntry => !!f);
  const recents = prefs.recentFonts.map((id) => byId.get(id)).filter((f): f is FontEntry => !!f && f.id !== settings.fontId).slice(0, 4);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setMsg(null);
    try {
      const res = await importFontFile(file);
      onFontsChanged(res.entry.id);
      setMsg(
        res.warning
          ? { kind: 'info', text: res.warning }
          : { kind: 'info', text: `„${res.entry.name}“ wurde importiert und bleibt auf diesem Gerät gespeichert.` },
      );
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message || 'Die Datei konnte nicht gelesen werden.' });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const item = (f: FontEntry, compact = false) => {
    const fav = prefs.favoriteFonts.includes(f.id);
    const tweak = prefs.fontTweaks[f.id];
    return (
      <div key={f.id} className={`font-option${settings.fontId === f.id ? ' selected' : ''}${compact ? ' compact' : ''}`}>
        <button type="button" role="radio" aria-checked={settings.fontId === f.id} className="font-option-main" onClick={() => onSelect(f.id)} data-font={f.id}>
          <span className="font-option-head">
            <span className="font-option-name">{f.name}</span>
            {!compact && <span className="font-option-desc">{f.description}</span>}
          </span>
          <SampleCanvas entry={f} settings={settings} fallback={fallback} text={compact ? COMPACT_SAMPLE : prefs.previewText} />
        </button>
        <span className="font-actions">
          <button
            type="button"
            className={`font-action heart${fav ? ' on' : ''}`}
            aria-pressed={fav}
            aria-label={fav ? `${f.name} aus Favoriten entfernen` : `${f.name} zu Favoriten hinzufügen`}
            title={fav ? 'Favorit entfernen' : 'Als Favorit merken'}
            onClick={() => toggleFavoriteFont(f.id)}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
              <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
            </svg>
          </button>
          {!compact && (
            <button type="button" className={`font-action${info === f.id ? ' on' : ''}`} aria-expanded={info === f.id} aria-label={`Informationen zu ${f.name}`} title="Informationen und Feinabstimmung" onClick={() => setInfo(info === f.id ? null : f.id)}>
              i
            </button>
          )}
          {f.custom && f.drawn && (
            <button type="button" className="font-action" aria-label={`${f.name} bearbeiten`} onClick={() => onCreateHandwriting(f.id)}>
              ✎
            </button>
          )}
          {f.custom && (
            <button type="button" className="font-action" aria-label={`${f.name} entfernen`} onClick={() => setConfirmRemove(f.id)}>
              ×
            </button>
          )}
        </span>
        {confirmRemove === f.id && (
          <span className="font-remove-confirm">
            <button
              type="button"
              className="btn btn-small btn-danger"
              onClick={async () => {
                setConfirmRemove(null);
                await removeCustomFont(f.id);
                onFontsChanged();
              }}
            >
              Entfernen
            </button>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setConfirmRemove(null)}>
              Behalten
            </button>
          </span>
        )}
        {info === f.id && !compact && (
          <div className="font-info">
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
              <dd>{f.custom ? 'Eigene Datei – Nutzungsrechte liegen bei dir' : f.licenseFile ? <a href={`./fonts/licenses/${f.licenseFile}`} target="_blank" rel="noreferrer">{f.licenseName}</a> : f.licenseName}</dd>
              {!!f.tags.length && (
                <>
                  <dt>Kategorien</dt>
                  <dd>{f.tags.map((t) => FONT_CATEGORIES.find((c) => c.tag === t)?.label).filter(Boolean).join(', ')}</dd>
                </>
              )}
            </dl>
            <Slider label="Größe dieser Schrift" value={tweak?.size ?? 100} min={70} max={140} unit=" %" onChange={(v) => setPrefs((p) => ({ fontTweaks: { ...p.fontTweaks, [f.id]: { size: v, wordSpacing: p.fontTweaks[f.id]?.wordSpacing ?? 100 } } }))} />
            <Slider label="Wortabstand dieser Schrift" value={tweak?.wordSpacing ?? 100} min={60} max={160} unit=" %" onChange={(v) => setPrefs((p) => ({ fontTweaks: { ...p.fontTweaks, [f.id]: { size: p.fontTweaks[f.id]?.size ?? 100, wordSpacing: v } } }))} />
            {tweak && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setPrefs((p) => { const t = { ...p.fontTweaks }; delete t[f.id]; return { fontTweaks: t }; })}>
                Feinabstimmung zurücksetzen
              </button>
            )}
            <p className="hint">Die Feinabstimmung gilt für alle Dokumente mit dieser Schrift.</p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`font-picker${large ? ' large' : ''}`}>
      <div className="font-tools">
        <label className="search-field">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Schrift suchen" aria-label="Schrift suchen" />
        </label>
        {large && (
          <input
            className="text-field preview-text-field"
            value={prefs.previewText}
            maxLength={120}
            onChange={(e) => setPrefs({ previewText: e.target.value })}
            placeholder={`Eigener Vorschautext – z. B. „${SAMPLE_SENTENCE}“`}
            aria-label="Eigener Vorschautext"
          />
        )}
      </div>
      <div className="chips" role="group" aria-label="Schriften filtern">
        {[
          { tag: 'alle' as const, label: 'Alle' },
          { tag: 'favoriten' as const, label: `♥ Favoriten${favs.length ? ` (${favs.length})` : ''}` },
          ...FONT_CATEGORIES,
          ...(hasCustom ? [{ tag: 'eigene' as const, label: 'Eigene' }] : []),
        ].map((c) => (
          <button key={c.tag} type="button" className={`chip${filter === c.tag ? ' active' : ''}`} aria-pressed={filter === c.tag} onClick={() => setFilter(c.tag)}>
            {c.label}
          </button>
        ))}
      </div>
      {showShortcuts && favs.length > 0 && (
        <div className="font-shortcuts">
          <span className="font-shortcuts-label">Favoriten</span>
          <div className="font-list compact-list" role="radiogroup" aria-label="Favorisierte Handschriften">{favs.slice(0, 6).map((f) => item(f, true))}</div>
        </div>
      )}
      {showShortcuts && recents.length > 0 && (
        <div className="font-shortcuts">
          <span className="font-shortcuts-label">Zuletzt verwendet</span>
          <div className="font-list compact-list" role="radiogroup" aria-label="Zuletzt verwendete Handschriften">{recents.map((f) => item(f, true))}</div>
        </div>
      )}
      <div className="font-list" role="radiogroup" aria-label="Handschrift">
        {shown.map((f) => item(f))}
        {!shown.length && (
          <p className="hint">{filter === 'favoriten' && !q ? 'Noch keine Favoriten – tippe auf das Herz neben einer Schrift.' : 'Keine passende Schrift gefunden.'}</p>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".ttf,.otf,font/ttf,font/otf,application/x-font-ttf,application/x-font-otf,application/font-sfnt"
        hidden
        onChange={(e) => onFile(e.target.files?.[0])}
        data-testid="font-input"
      />
      <div className="font-buttons">
        {onOpenLibrary && (
          <button type="button" className="btn btn-secondary" onClick={onOpenLibrary}>
            Handschriftenbibliothek öffnen
          </button>
        )}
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
  );
}
