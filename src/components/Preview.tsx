import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DocumentLayout } from '../engine/types';
import { drawPage } from '../render/canvas';

export interface Selection {
  page: number;
  /** in pt (Seitenkoordinaten) */
  rect: { x: number; y: number; w: number; h: number };
}

interface Props {
  layout: DocumentLayout | null;
  currentPage: number;
  onPageChange: (p: number) => void;
  visible: boolean;
  /** Ändert sich bei Ansichts-/Layoutwechsel → zur aktuellen Seite springen. */
  restoreKey: string;
  zoom: 'width' | 'page';
  bottomInset: number;
  busy: boolean;
  selecting: boolean;
  selection: Selection | null;
  onSelection: (s: Selection | null) => void;
  onSelectDone: () => void;
}

function PageCanvas({ layout, index, width, height, near }: { layout: DocumentLayout; index: number; width: number; height: number; near: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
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
    drawPage(ctx, layout, index, pw / layout.paper.width, { checker: true });
  }, [layout, index, width, height, near]);
  return <canvas ref={ref} className="sheet-canvas" style={{ width, height }} data-page={index + 1} aria-label={`Seite ${index + 1}`} role="img" />;
}

function SelectionLayer({
  index,
  scale,
  selection,
  selecting,
  onSelection,
}: {
  index: number;
  scale: number;
  selection: Selection | null;
  selecting: boolean;
  onSelection: (s: Selection | null) => void;
}) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const pt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const mine = selection && selection.page === index ? selection.rect : null;
  if (!selecting && !mine) return null;
  return (
    <div
      className={`select-layer${selecting ? ' active' : ''}`}
      onPointerDown={(e) => {
        if (!selecting) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = pt(e);
        start.current = { ...p, id: e.pointerId };
        onSelection({ page: index, rect: { x: p.x, y: p.y, w: 0, h: 0 } });
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId) return;
        const p = pt(e);
        onSelection({ page: index, rect: { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) } });
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      {mine && mine.w > 0 && (
        <div className="select-rect" style={{ left: mine.x * scale, top: mine.y * scale, width: mine.w * scale, height: mine.h * scale }} />
      )}
    </div>
  );
}

export function Preview({
  layout,
  currentPage,
  onPageChange,
  visible,
  restoreKey,
  zoom,
  bottomInset,
  busy,
  selecting,
  selection,
  onSelection,
  onSelectDone,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [nearPages, setNearPages] = useState<Set<number>>(new Set([0, 1]));
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const suppressScroll = useRef(false);
  const pageCount = layout?.pages.length ?? 0;
  const ratio = layout ? layout.paper.height / layout.paper.width : 297 / 210;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pad = box.w < 600 ? 12 : 28;
  const maxW = ratio < 1 ? 1200 : 900;
  const fitWidth = Math.max(200, Math.min(box.w - pad * 2, maxW));
  const fitPage = Math.max(200, Math.min(fitWidth, (box.h - bottomInset - pad * 2 - 56) / ratio));
  const pageWidth = Math.floor(zoom === 'page' ? fitPage : fitWidth);
  const pageHeight = Math.round(pageWidth * ratio);
  const scale = layout ? pageWidth / layout.paper.width : 1;

  const restored = useRef(false);
  const suppressTimer = useRef(0);
  const scrollToPage = useCallback(
    (p: number, smooth = false) => {
      const el = scroller.current;
      const target = pageRefs.current[p];
      if (!el || !target) return;
      suppressScroll.current = true;
      window.clearTimeout(suppressTimer.current);
      el.scrollTo({ top: Math.max(0, target.offsetTop - pad), behavior: smooth ? 'smooth' : 'auto' });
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
    },
    [pad],
  );

  useEffect(() => {
    if (!visible) restored.current = false;
  }, [visible]);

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

  const hasSel = !!selection && selection.rect.w > 4 && selection.rect.h > 4;

  return (
    <div className={`preview${selecting ? ' selecting' : ''}`}>
      {selecting && (
        <div className="select-banner" role="status">
          <span>{hasSel ? 'Bereich ausgewählt.' : 'Ziehe mit Finger, Stift oder Maus einen Rahmen um den gewünschten Bereich.'}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => onSelection(null)} disabled={!selection}>
            Neu
          </button>
          <button type="button" className="btn btn-primary btn-small" onClick={onSelectDone} disabled={!hasSel}>
            Fertig
          </button>
        </div>
      )}
      <div className="preview-scroll" ref={scroller} onScroll={onScroll} style={{ paddingBottom: bottomInset + 72, touchAction: selecting ? 'none' : undefined }}>
        {layout ? (
          layout.pages.map((_, i) => (
            <div
              key={i}
              className="sheet"
              ref={(el) => {
                pageRefs.current[i] = el;
              }}
              style={{ width: pageWidth, height: pageHeight, marginTop: i === 0 ? pad : 20 }}
            >
              <PageCanvas layout={layout} index={i} width={pageWidth} height={pageHeight} near={nearPages.has(i)} />
              <SelectionLayer index={i} scale={scale} selection={selection} selecting={selecting} onSelection={onSelection} />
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
          <button type="button" className="pager-btn" onClick={() => go(currentPage + 1)} disabled={currentPage >= pageCount - 1} aria-label="Nächste Seite">
            ›
          </button>
          {busy && <span className="pager-busy" aria-label="Wird aktualisiert" />}
        </div>
      )}
    </div>
  );
}
