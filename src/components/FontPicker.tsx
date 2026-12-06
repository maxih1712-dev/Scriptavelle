import { useEffect, useRef, useState } from 'react';
import type { HandFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { Settings } from '../engine/types';
import { importFontFile, loadFont, removeCustomFont, type FontEntry } from '../fonts/manager';
import { SAMPLE_SENTENCE } from '../fonts/registry';

function SampleCanvas({ entry, settings }: { entry: FontEntry; settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [font, setFont] = useState<HandFont | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadFont(entry.id)
      .then((f) => alive && setFont(f))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [entry.id]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !font) return;
    const cssW = c.clientWidth || 260;
    const cssH = c.clientHeight || 40;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const lay = layoutDocument(
      SAMPLE_SENTENCE,
      { ...settings, fontId: entry.id, paper: 'blank', margin: 'none', lineSpacing: 8, sizePct: 100, variation: Math.min(settings.variation, 40) },
      font,
      entry.profile,
    );
    const line = lay.pages[0]?.lines[0];
    ctx.clearRect(0, 0, c.width, c.height);
    if (!line || !line.words.length) return;
    const x0 = line.words[0].x0;
    const x1 = line.words[line.words.length - 1].x1;
    const pitch = lay.paper.pitch;
    const k = Math.min((cssH * dpr) / (pitch * 1.25), (cssW * dpr - 8 * dpr) / (x1 - x0));
    const ox = 4 * dpr - x0 * k;
    const oy = cssH * dpr * 0.68 - line.baseline * k;
    for (const w of line.words) {
      ctx.fillStyle = `rgb(${w.color.map((v) => Math.round(v * 255)).join(',')})`;
      for (const g of w.glyphs) {
        const m = g.m;
        ctx.setTransform(k * m[0], k * m[1], k * m[2], k * m[3], k * m[4] + ox, k * m[5] + oy);
        const o = font.outline(g.glyphId);
        const p = new Path2D();
        for (const cmd of o.cmds) {
          if (cmd.t === 'M') p.moveTo(cmd.v[0], cmd.v[1]);
          else if (cmd.t === 'L') p.lineTo(cmd.v[0], cmd.v[1]);
          else if (cmd.t === 'Q') p.quadraticCurveTo(cmd.v[0], cmd.v[1], cmd.v[2], cmd.v[3]);
          else if (cmd.t === 'C') p.bezierCurveTo(cmd.v[0], cmd.v[1], cmd.v[2], cmd.v[3], cmd.v[4], cmd.v[5]);
          else p.closePath();
        }
        ctx.fill(p);
      }
    }
  }, [font, settings, entry]);

  if (failed) return <span className="font-sample-error">Vorschau nicht verfügbar</span>;
  return <canvas ref={ref} className="font-sample" aria-hidden />;
}

interface Props {
  fonts: FontEntry[];
  settings: Settings;
  onSelect: (id: string) => void;
  onFontsChanged: (selectId?: string) => void;
}

export function FontPicker({ fonts, settings, onSelect, onFontsChanged }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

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

  return (
    <div className="font-picker" role="radiogroup" aria-label="Handschrift">
      {fonts.map((f) => (
        <div key={f.id} className={`font-option${settings.fontId === f.id ? ' selected' : ''}`}>
          <button
            type="button"
            role="radio"
            aria-checked={settings.fontId === f.id}
            className="font-option-main"
            onClick={() => onSelect(f.id)}
            data-font={f.id}
          >
            <span className="font-option-head">
              <span className="font-option-name">{f.name}</span>
              <span className="font-option-desc">{f.description}</span>
            </span>
            <SampleCanvas entry={f} settings={settings} />
          </button>
          {f.custom && (
            confirmRemove === f.id ? (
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
              <button type="button" className="font-remove" aria-label={`${f.name} entfernen`} onClick={() => setConfirmRemove(f.id)}>
                ×
              </button>
            )
          )}
        </div>
      ))}
      <input
        ref={fileRef}
        type="file"
        accept=".ttf,.otf,font/ttf,font/otf,application/x-font-ttf,application/x-font-otf,application/font-sfnt"
        hidden
        onChange={(e) => onFile(e.target.files?.[0])}
        data-testid="font-input"
      />
      <button type="button" className="btn btn-secondary btn-block" onClick={() => fileRef.current?.click()} disabled={importing}>
        {importing ? 'Schrift wird geprüft …' : '+ Eigene Schrift importieren (TTF/OTF)'}
      </button>
      {msg && (
        <p className={`note ${msg.kind === 'error' ? 'note-error' : 'note-info'}`} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
