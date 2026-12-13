// Kleine Hilfe für Vorschauen außerhalb des Editors (Landingpage): lädt eine
// Handschrift samt Ersatzschrift und zeichnet Text mit der echten Engine.

import { useEffect, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument } from '../engine/layout';
import { DEFAULT_SETTINGS } from '../engine/settings';
import type { DocumentLayout, Settings } from '../engine/types';
import { builtinEntries, loadFont } from '../fonts/manager';
import { FALLBACK_FONT_ID } from '../fonts/registry';
import { drawPage } from './canvas';
import { drawSnippet } from './snippet';

const cache = new Map<string, Promise<GlyphFont>>();
const font = (id: string) => {
  let p = cache.get(id);
  if (!p) {
    p = loadFont(id);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
};

export interface HandRenderer {
  snippet(canvas: HTMLCanvasElement, text: string, patch?: Partial<Settings>, opts?: { align?: 'left' | 'center'; pad?: number; maxScale?: number }): void;
  page(canvas: HTMLCanvasElement, text: string, patch: Partial<Settings>, cssWidth: number): void;
  /** Papier und Handschrift getrennt (für Schreibanimationen) */
  layers(text: string, patch: Partial<Settings>, cssWidth: number): { paper: HTMLCanvasElement; ink: HTMLCanvasElement; cssWidth: number; cssHeight: number };
  /** Reines Layout (z. B. für die Radierer-Demo der Startseite). */
  layout(text: string, patch: Partial<Settings>): DocumentLayout;
}

/** Liefert einen Renderer, sobald die Schriften geladen sind (sonst null). */
export function useHandRenderer(fontIds: string[], enabled = true): HandRenderer | null {
  const key = fontIds.join(',');
  const [fonts, setFonts] = useState<Map<string, GlyphFont> | null>(null);
  const [fallback, setFallback] = useState<GlyphFont | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    Promise.all([font(FALLBACK_FONT_ID), ...key.split(',').map((id) => font(id).then((f) => [id, f] as const))])
      .then(([fb, ...list]) => {
        if (!alive) return;
        setFallback(fb as GlyphFont);
        setFonts(new Map(list as (readonly [string, GlyphFont])[]));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, enabled]);
  if (!fonts || !fallback) return null;
  const entries = builtinEntries();
  const layoutFor = (text: string, s: Settings) => {
    const main = fonts.get(s.fontId) ?? fonts.values().next().value!;
    const profile = entries.find((e) => e.id === s.fontId)?.profile ?? entries[0].profile;
    return layoutDocument(text, s, { main, profile, fallback });
  };
  return {
    snippet(canvas, text, patch = {}, opts = {}) {
      const s: Settings = {
        ...DEFAULT_SETTINGS,
        ...patch,
        pattern: 'blank',
        margin: 'none',
        paperColor: 'transparent',
        holes: false,
        header: false,
        format: 'A4',
        orientation: 'landscape',
        lineSpacing: patch.lineSpacing ?? 8,
        pageMargins: { top: 10, bottom: 10, left: 10, right: 10 },
      };
      drawSnippet(canvas, layoutFor(text, s), { pad: 6, ...opts });
    },
    page(canvas, text, patch, cssWidth) {
      const s: Settings = { ...DEFAULT_SETTINGS, ...patch };
      const layout = layoutFor(text, s);
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const scale = (cssWidth * dpr) / layout.paper.width;
      canvas.width = Math.round(layout.paper.width * scale);
      canvas.height = Math.round(layout.paper.height * scale);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${Math.round((cssWidth * layout.paper.height) / layout.paper.width)}px`;
      drawPage(canvas.getContext('2d')!, layout, 0, scale, { background: 'paper' });
    },
    layers(text, patch, cssWidth) {
      const s: Settings = { ...DEFAULT_SETTINGS, ...patch };
      const layout = layoutFor(text, s);
      const empty = layoutFor('', s);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const scale = (cssWidth * dpr) / layout.paper.width;
      const mk = () => {
        const c = document.createElement('canvas');
        c.width = Math.round(layout.paper.width * scale);
        c.height = Math.round(layout.paper.height * scale);
        return c;
      };
      const paper = mk();
      const ink = mk();
      drawPage(paper.getContext('2d')!, empty, 0, scale, { background: 'paper' });
      drawPage(ink.getContext('2d')!, layout, 0, scale, { background: 'transparent' });
      return { paper, ink, cssWidth, cssHeight: Math.round((cssWidth * layout.paper.height) / layout.paper.width) };
    },
    layout(text, patch) {
      return layoutFor(text, { ...DEFAULT_SETTINGS, ...patch });
    },
  };
}

/** true, sobald das Element in die Nähe des sichtbaren Bereichs kommt. */
export function useNearViewport(ref: React.RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') return setNear(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}
