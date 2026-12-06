import { useEffect, useMemo, useRef, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { Settings } from '../engine/types';
import { importFontFile, loadFont, removeCustomFont, type FontEntry } from '../fonts/manager';
import { FALLBACK_FONT_ID, FONT_CATEGORIES, SAMPLE_SENTENCE, type FontTag } from '../fonts/registry';
import { drawSnippet } from '../render/snippet';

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

function SampleCanvas({ entry, settings, fallback }: { entry: FontEntry; settings: Settings; fallback: GlyphFont | null }) {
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
    const sentence = entry.drawn ? sampleForDrawn(font) : SAMPLE_SENTENCE;
    const lay = layoutDocument(sentence, s, { main: font, profile: entry.profile, fallback });
    drawSnippet(c, lay, { pad: 2 });
  }, [font, s, entry, fallback]);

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
}

export function FontPicker({ fonts, settings, onSelect, onFontsChanged, onCreateHandwriting }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [filter, setFilter] = useState<FontTag | 'alle' | 'eigene'>('alle');
  const [fallback, setFallback] = useState<GlyphFont | null>(null);

  useEffect(() => {
    loadFont(FALLBACK_FONT_ID).then(setFallback, () => undefined);
  }, []);

  const shown = useMemo(() => {
    if (filter === 'alle') return fonts;
    if (filter === 'eigene') return fonts.filter((f) => f.custom);
    return fonts.filter((f) => f.tags.includes(filter));
  }, [fonts, filter]);
  const hasCustom = fonts.some((f) => f.custom);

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

  return (
    <div className="font-picker">
      <div className="chips" role="group" aria-label="Schriften filtern">
        {[{ tag: 'alle' as const, label: 'Alle' }, ...FONT_CATEGORIES, ...(hasCustom ? [{ tag: 'eigene' as const, label: 'Eigene' }] : [])].map((c) => (
          <button key={c.tag} type="button" className={`chip${filter === c.tag ? ' active' : ''}`} aria-pressed={filter === c.tag} onClick={() => setFilter(c.tag)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="font-list" role="radiogroup" aria-label="Handschrift">
        {shown.map((f) => (
          <div key={f.id} className={`font-option${settings.fontId === f.id ? ' selected' : ''}`}>
            <button type="button" role="radio" aria-checked={settings.fontId === f.id} className="font-option-main" onClick={() => onSelect(f.id)} data-font={f.id}>
              <span className="font-option-head">
                <span className="font-option-name">{f.name}</span>
                <span className="font-option-desc">{f.description}</span>
              </span>
              <SampleCanvas entry={f} settings={settings} fallback={fallback} />
            </button>
            {f.custom &&
              (confirmRemove === f.id ? (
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
              ) : (
                <span className="font-actions">
                  {f.drawn && (
                    <button type="button" className="font-action" aria-label={`${f.name} bearbeiten`} onClick={() => onCreateHandwriting(f.id)}>
                      ✎
                    </button>
                  )}
                  <button type="button" className="font-action" aria-label={`${f.name} entfernen`} onClick={() => setConfirmRemove(f.id)}>
                    ×
                  </button>
                </span>
              ))}
          </div>
        ))}
        {!shown.length && <p className="hint">Keine Schrift in dieser Kategorie.</p>}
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
        <button type="button" className="btn btn-secondary" onClick={() => onCreateHandwriting()}>
          ✎ Eigene Handschrift erstellen
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={importing}>
          {importing ? 'Schrift wird geprüft …' : '+ Schrift importieren (TTF/OTF)'}
        </button>
      </div>
      {msg && (
        <p className={`note ${msg.kind === 'error' ? 'note-error' : 'note-info'}`} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
