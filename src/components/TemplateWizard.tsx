import { useEffect, useMemo, useRef, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { Settings } from '../engine/types';
import { downloadFile } from '../export/deliver';
import { DrawnFont, type HandwritingSet } from '../fonts/drawn';
import { DRAWN_PREFIX, saveHandwriting } from '../fonts/manager';
import { loadGray, scanTemplate, type ScanResult } from '../handwriting/scan';
import { buildTemplatePdf, TEMPLATE_CHARS, TEMPLATE_PAGES } from '../handwriting/template';
import { drawSnippet } from '../render/snippet';
import { sampleSettings } from './FontPicker';
import { Dialog } from './ui';

interface Props {
  settings: Settings;
  fallback: GlyphFont | null;
  onClose: () => void;
  onSaved: (id: string, persisted: boolean) => void;
}

export function TemplateWizard({ settings, fallback, onClose, onSaved }: Props) {
  const [consent, setConsent] = useState(false);
  const [pages, setPages] = useState<(ScanResult | null)[]>(() => Array(TEMPLATE_PAGES).fill(null));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [name, setName] = useState('Meine Handschrift');
  const [saving, setSaving] = useState(false);
  const [id] = useState(() => `${DRAWN_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);

  const glyphs = useMemo(() => pages.flatMap((p) => p?.glyphs ?? []).filter((g) => !excluded.has(g.ch)), [pages, excluded]);
  const set = useMemo<HandwritingSet | null>(() => {
    if (!glyphs.length) return null;
    const now = Date.now();
    return {
      id,
      name: name.trim() || 'Meine Handschrift',
      glyphs: glyphs.map((g) => ({ ch: g.ch, variant: 0, strokes: [], contours: g.contours })),
      thickness: 58,
      source: 'scan',
      createdAt: now,
      updatedAt: now,
    };
  }, [glyphs, id, name]);

  useEffect(() => {
    const c = preview.current;
    if (!c) return;
    if (!set || !fallback) {
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const font = new DrawnFont(set);
    const lay = layoutDocument('Schüler messen die Größe der Straße. 0123456789', sampleSettings(settings, set.id), {
      main: font,
      profile: { wordSpacing: 1, connected: false, sizeAdjust: 1 },
      fallback,
    });
    drawSnippet(c, lay, { pad: 4 });
  }, [set, fallback, settings]);

  const download = async () => {
    setBusy('Vorlage wird erstellt …');
    setError(null);
    try {
      const bytes = await buildTemplatePdf();
      await downloadFile(new File([bytes as BlobPart], 'Handschrift-Vorlage.pdf', { type: 'application/pdf' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    for (const f of [...files].slice(0, TEMPLATE_PAGES * 2)) {
      setBusy(`${f.name} wird ausgewertet …`);
      try {
        const img = await loadGray(f);
        const res = scanTemplate(img);
        setPages((ps) => ps.map((p, i) => (i === res.page ? res : p)));
      } catch (e) {
        setError(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const save = async () => {
    if (!set) return;
    setSaving(true);
    const persisted = await saveHandwriting({ ...set, updatedAt: Date.now() });
    setSaving(false);
    onSaved(set.id, persisted);
  };

  const found = pages.reduce((n, p) => n + (p?.glyphs.length ?? 0), 0);

  return (
    <Dialog
      title="Handschrift aus Vorlage"
      onClose={onClose}
      wide
      className="template-wizard"
      footer={
        <>
          <span className="hint">
            {found} von {TEMPLATE_CHARS.length} Zeichen erkannt · fehlende Zeichen kommen aus einer mitgelieferten Schrift
          </span>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!set || !consent || saving}>
            {saving ? 'Wird gespeichert …' : 'Speichern & verwenden'}
          </button>
        </>
      }
    >
      <ol className="wizard-steps">
        <li>
          <strong>Vorlage ausdrucken</strong>
          <span className="hint">
            {TEMPLATE_PAGES} A4-Seiten, in Originalgröße (100 %) drucken. Mit dunklem Stift (Kuli, Fineliner) jedes Zeichen in sein Feld schreiben – auf die durchgezogene Linie.
          </span>
          <button type="button" className="btn btn-secondary btn-small" onClick={download} disabled={!!busy}>
            Vorlage herunterladen (PDF)
          </button>
        </li>
        <li>
          <strong>Fotografieren oder scannen</strong>
          <span className="hint">Seite flach hinlegen, gleichmäßiges Licht ohne Schatten, alle vier schwarzen Ecken im Bild. Die Seiten werden automatisch erkannt.</span>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} data-testid="template-input" />
          <button type="button" className="btn btn-secondary btn-small" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            Fotos auswählen …
          </button>
          <div className="wizard-pages">
            {pages.map((p, i) => (
              <span key={i} className={`wizard-page${p ? ' done' : ''}`}>
                Seite {i + 1}: {p ? `${p.glyphs.length} Zeichen erkannt${p.empty.length ? `, ${p.empty.length} leer` : ''}` : 'noch nicht hochgeladen'}
              </span>
            ))}
          </div>
          {pages.flatMap((p) => p?.warnings ?? []).map((w) => (
            <p key={w} className="note note-info">
              {w}
            </p>
          ))}
        </li>
        <li>
          <strong>Prüfen</strong>
          <span className="hint">Tippe ein Zeichen an, um es auszulassen (z. B. wenn es verschmiert ist).</span>
          {found > 0 && (
            <div className="scan-grid" role="group" aria-label="Erkannte Zeichen">
              {pages.flatMap((p) =>
                (p?.glyphs ?? []).map((g) => (
                  <button
                    key={g.ch}
                    type="button"
                    className={`scan-cell${excluded.has(g.ch) ? ' off' : ''}`}
                    aria-pressed={!excluded.has(g.ch)}
                    aria-label={`Zeichen ${g.ch} ${excluded.has(g.ch) ? 'ausgelassen' : 'verwenden'}`}
                    onClick={() =>
                      setExcluded((ex) => {
                        const n = new Set(ex);
                        if (n.has(g.ch)) n.delete(g.ch);
                        else n.add(g.ch);
                        return n;
                      })
                    }
                  >
                    <img src={g.preview} alt="" />
                    <span>{g.ch}</span>
                  </button>
                )),
              )}
            </div>
          )}
          <canvas ref={preview} className="creator-preview" width={900} height={90} aria-label="Vorschau der Handschrift" />
        </li>
        <li>
          <strong>Speichern</strong>
          <input className="text-field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label="Name der Handschrift" />
          <label className="consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Das ist meine eigene Handschrift oder die Person hat zugestimmt. Ich lade keine Unterschriften hoch.</span>
          </label>
          <span className="hint">Die Handschrift wird privat auf diesem Gerät gespeichert. Mit Konto wird sie zusätzlich in dein Konto synchronisiert – nur für dich sichtbar.</span>
        </li>
      </ol>
      {busy && (
        <p className="note note-info" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className="note note-error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
