import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HandFont } from '../engine/hb';
import type { DocumentLayout } from '../engine/types';
import { drawPage } from '../render/canvas';

interface Props {
  layout: DocumentLayout | null;
  font: HandFont | null;
  currentPage: number;
  onPageChange: (p: number) => void;
  visible: boolean;
  /** Ändert sich bei Ansichts-/Layoutwechsel → zur aktuellen Seite springen. */
  restoreKey: string;
  zoom: 'width' | 'page';
  bottomInset: number;
  busy: boolean;
}

const RATIO = 297 / 210;

function PageCanvas({
  layout,
  font,
  index,
  width,
  near,
}: {
  layout: DocumentLayout;
  font: HandFont;
  index: number;
  width: number;
  near: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(width * RATIO);
  useEffect(() => {
    const c = ref.current;
    if (!c || !near || width < 10) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (c.width !== pw) c.width = pw;
    if (c.height !== ph) c.height = ph;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawPage(ctx, layout, index, font, pw / layout.paper.width);
  }, [layout, font, index, width, height, near]);
  return (
    <canvas
      ref={ref}
      className="sheet-canvas"
      style={{ width, height }}
      data-page={index + 1}
      aria-label={`Seite ${index + 1}`}
      role="img"
    />
  );
}

export function Preview({ layout, font, currentPage, onPageChange, visible, restoreKey, zoom, bottomInset, busy }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [nearPages, setNearPages] = useState<Set<number>>(new Set([0, 1]));
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const suppressScroll = useRef(false);
  const pageCount = layout?.pages.length ?? 0;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pad = box.w < 600 ? 12 : 28;
  const fitWidth = Math.max(200, Math.min(box.w - pad * 2, 900));
  const fitPage = Math.max(200, Math.min(fitWidth, (box.h - bottomInset - pad * 2 - 56) / RATIO));
  const pageWidth = Math.floor(zoom === 'page' ? fitPage : fitWidth);

  // Seitenerkennung aus der Scrollposition ist nur aktiv, nachdem die aktuelle
  // Seite nach einem Ansichtswechsel/Drehen wiederhergestellt wurde.
  const restored = useRef(false);
  const suppressTimer = useRef(0);
  const scrollToPage = useCallback((p: number, smooth = false) => {
    const el = scroller.current;
    const target = pageRefs.current[p];
    if (!el || !target) return;
    suppressScroll.current = true;
    window.clearTimeout(suppressTimer.current);
    el.scrollTo({ top: Math.max(0, target.offsetTop - pad), behavior: smooth ? 'smooth' : 'auto' });
    // Erst wieder aktivieren, wenn das Scrollen zur Ruhe gekommen ist.
    let last = -1;
    const settle = () => {
      if (el.scrollTop === last) {
        suppressScroll.current = false;
        return;
      }
      last = el.scrollTop;
      suppressTimer.current = window.setTimeout(settle, 120);
    };
    suppressTimer.current = window.setTimeout(settle, smooth ? 160 : 60);
  }, [pad]);

  useEffect(() => {
    if (!visible) restored.current = false;
  }, [visible]);

  // Nach Ansichtswechsel, Drehen oder Zoom: aktuelle Seite wiederherstellen.
  const lastRestore = useRef('');
  const currentRef = useRef(currentPage);
  useLayoutEffect(() => {
    currentRef.current = currentPage;
  }, [currentPage]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!visible || !pageCount || !el || el.clientWidth === 0 || box.w === 0) return;
    const key = `${restoreKey}|${zoom}|${box.w}|${pageWidth}`;
    if (lastRestore.current === key && restored.current) return;
    lastRestore.current = key;
    scrollToPage(Math.min(currentRef.current, pageCount - 1));
    restored.current = true;
  }, [visible, restoreKey, zoom, box.w, pageWidth, pageCount, scrollToPage]);

  // Seitenzahl begrenzen, wenn der Text kürzer wird.
  useEffect(() => {
    if (pageCount && currentPage > pageCount - 1) onPageChange(pageCount - 1);
  }, [pageCount, currentPage, onPageChange]);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el || !pageCount || el.clientHeight === 0) return null;
    const probe = el.scrollTop + el.clientHeight * 0.35;
    let cur = 0;
    const near = new Set<number>();
    for (let i = 0; i < pageCount; i++) {
      const pr = pageRefs.current[i];
      if (!pr) continue;
      if (pr.offsetTop <= probe) cur = i;
      const top = pr.offsetTop - el.scrollTop;
      if (top < el.clientHeight * 2 && top + pr.offsetHeight > -el.clientHeight) near.add(i);
    }
    // Ganz unten angekommen: letzte Seite.
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) cur = pageCount - 1;
    setNearPages((prev) => {
      if (prev.size === near.size && [...near].every((n) => prev.has(n))) return prev;
      return near;
    });
    return cur;
  }, [pageCount]);

  useEffect(() => {
    measure();
  }, [measure, pageWidth, layout, visible]);

  const raf = useRef(0);
  const onScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const cur = measure();
      if (cur !== null && visible && restored.current && !suppressScroll.current && cur !== currentRef.current) onPageChange(cur);
    });
  };

  const go = (p: number) => {
    const t = Math.max(0, Math.min(pageCount - 1, p));
    onPageChange(t);
    scrollToPage(t, Math.abs(t - currentPage) === 1);
  };

  return (
    <div className="preview">
      <div
        className="preview-scroll"
        ref={scroller}
        onScroll={onScroll}
        style={{ paddingBottom: bottomInset + 72 }}
      >
        {layout && font ? (
          layout.pages.map((_, i) => (
            <div
              key={i}
              className="sheet"
              ref={(el) => {
                pageRefs.current[i] = el;
              }}
              style={{ width: pageWidth, marginTop: i === 0 ? pad : 20 }}
            >
              <PageCanvas layout={layout} font={font} index={i} width={pageWidth} near={nearPages.has(i)} />
              <div className="sheet-number" aria-hidden>
                {i + 1}
              </div>
            </div>
          ))
        ) : (
          <div className="preview-loading">Handschrift wird geladen …</div>
        )}
      </div>
      {pageCount > 0 && (
        <div className="pager" style={{ bottom: bottomInset + 14 }}>
          <button type="button" className="pager-btn" onClick={() => go(currentPage - 1)} disabled={currentPage <= 0} aria-label="Vorherige Seite">
            ‹
          </button>
          <label className="pager-label">
            <span>Seite</span>
            <select value={Math.min(currentPage, pageCount - 1)} onChange={(e) => go(Number(e.target.value))} aria-label="Seite wählen">
              {Array.from({ length: pageCount }, (_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
            <span>von {pageCount}</span>
          </label>
          <button
            type="button"
            className="pager-btn"
            onClick={() => go(currentPage + 1)}
            disabled={currentPage >= pageCount - 1}
            aria-label="Nächste Seite"
          >
            ›
          </button>
          {busy && <span className="pager-busy" aria-label="Wird aktualisiert" />}
        </div>
      )}
    </div>
  );
}
