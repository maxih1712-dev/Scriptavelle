// Schriftproben: eine Zeile echter, gerenderter Handschrift (wird in der
// Schriftauswahl, beim Erstellen eigener Handschriften und in Mathe-Werkzeugen genutzt).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import type { Settings } from '../engine/types';
import { loadFont, type FontEntry } from '../fonts/manager';
import { SAMPLE_SENTENCE } from '../fonts/registry';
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

export function SampleCanvas({ entry, settings, fallback, text }: { entry: FontEntry; settings: Settings; fallback: GlyphFont | null; text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [font, setFont] = useState<GlyphFont | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [width, setWidth] = useState(0);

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
    // bei geänderter Breite (Seitenleiste vergrößert, iPad gedreht) neu zeichnen
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => setWidth(Math.round(el.clientWidth / 8)));
    ro?.observe(el);
    return () => {
      io.disconnect();
      ro?.disconnect();
    };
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
    const sentence = entry.drawn ? sampleForDrawn(font, text) : text || SAMPLE_SENTENCE;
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
  }, [font, s, entry, fallback, text, width]);

  if (failed) return <span className="font-sample-error">{typeof navigator !== "undefined" && navigator.onLine === false ? "Offline noch nicht verfügbar" : "Vorschau nicht verfügbar"}</span>;
  return <canvas ref={ref} className="font-sample" aria-hidden />;
}

function sampleForDrawn(font: GlyphFont, text = ''): string {
  const chars = (font as unknown as { chars?: string[] }).chars ?? [];
  const own = (text || '').split(' ').filter((w) => w && [...w].every((c) => font.has(c)));
  if (own.length >= 2) return own.join(' ');
  const words = SAMPLE_SENTENCE.split(' ').filter((w) => [...w].every((c) => font.has(c)));
  if (words.length >= 2) return words.join(' ');
  return chars.slice(0, 18).join('') || '…';
}
