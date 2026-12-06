import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Preview } from './components/Preview';
import { SettingsPanel } from './components/SettingsPanel';
import type { HandFont } from './engine/hb';
import { layoutDocument } from './engine/layout';
import { normalizeText } from './engine/parse';
import { normalizeLineSpacing } from './engine/paper';
import type { DocumentLayout, Settings } from './engine/types';
import { builtinEntries, listCustomFonts, loadFont, type FontEntry } from './fonts/manager';
import { DEFAULT_FONT_ID } from './fonts/registry';
import { drawPage } from './render/canvas';
import { buildPdf } from './render/pdf';
import { downloadErrorMessage, hostDownloads, isHosted } from './platform';
import { SAMPLE_TEXT } from './sample';
import { loadState, saveState } from './storage';

const DEFAULT_SETTINGS: Settings = {
  fontId: DEFAULT_FONT_ID,
  sizePct: 100,
  ink: 'blue',
  variation: 35,
  paper: 'lined',
  lineSpacing: 8,
  margin: 'right',
  wordSpacing: 'normal',
  seed: 1,
};

type Mode = 'wide' | 'medium' | 'narrow';
type View = 'text' | 'preview';

function useMode(): Mode {
  const get = (): Mode => (window.innerWidth >= 1280 ? 'wide' : window.innerWidth >= 900 ? 'medium' : 'narrow');
  const [mode, setMode] = useState<Mode>(get);
  useEffect(() => {
    const on = () => setMode(get());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return mode;
}

function fileNameFor(text: string): string {
  const first = normalizeText(text)
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .find(Boolean);
  // Nur ASCII: manche Browser verwerfen sonst den Dateinamen.
  const base = (first || 'Schreibblatt')
    .replace(/[äÄöÖüÜß]/g, (c) => ({ ä: 'ae', Ä: 'Ae', ö: 'oe', Ö: 'Oe', ü: 'ue', Ü: 'Ue', ß: 'ss' })[c] ?? c)
    .replace(/[–—]/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 50)
    .trim();
  return `${base || 'Schreibblatt'}.pdf`;
}

interface ExportResult {
  url: string;
  name: string;
  file: File;
  pages: number;
}

const initial = (() => {
  const saved = loadState();
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(saved?.settings ?? {}) };
  settings.lineSpacing = normalizeLineSpacing(settings.paper, settings.lineSpacing);
  const hasDraft = saved && typeof saved.text === 'string' && saved.isSample === false;
  return {
    text: hasDraft ? (saved!.text as string) : SAMPLE_TEXT,
    isSample: !hasDraft,
    settings,
    currentPage: saved?.currentPage ?? 0,
    view: (saved?.view as View) ?? 'text',
  };
})();

export default function App() {
  const mode = useMode();
  const [text, setText] = useState(initial.text);
  const [isSample, setIsSample] = useState(initial.isSample);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [currentPage, setCurrentPage] = useState(initial.currentPage);
  const [view, setView] = useState<View>(initial.view);
  const [sideTab, setSideTab] = useState<'text' | 'style'>('text');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [zoom, setZoom] = useState<'width' | 'page'>('width');
  const [fonts, setFonts] = useState<FontEntry[]>(builtinEntries());
  const [font, setFont] = useState<HandFont | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [saved, setSaved] = useState<'idle' | 'saved' | 'error'>('idle');
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Eigene Schriften laden
  const refreshFonts = useCallback(async (selectId?: string) => {
    const custom = await listCustomFonts();
    setFonts([...builtinEntries(), ...custom]);
    if (selectId) setSettings((s) => ({ ...s, fontId: selectId }));
    else setSettings((s) => (s.fontId.startsWith('eigene:') && !custom.some((c) => c.id === s.fontId) ? { ...s, fontId: DEFAULT_FONT_ID } : s));
  }, []);
  useEffect(() => {
    refreshFonts();
  }, [refreshFonts]);

  // Gewählte Schrift laden
  useEffect(() => {
    let alive = true;
    setFontError(null);
    loadFont(settings.fontId)
      .then((f) => alive && setFont(f))
      .catch((e: Error) => {
        if (!alive) return;
        setFontError(e.message);
        if (settings.fontId !== DEFAULT_FONT_ID) setSettings((s) => ({ ...s, fontId: DEFAULT_FONT_ID }));
      });
    return () => {
      alive = false;
    };
  }, [settings.fontId]);

  const profile = useMemo(
    () => fonts.find((f) => f.id === font?.key)?.profile,
    [fonts, font],
  );

  // Layout: gemeinsame Grundlage für Vorschau und PDF
  const deferredText = useDeferredValue(text);
  const deferredSettings = useDeferredValue(settings);
  const laid = useMemo<{ layout: DocumentLayout; font: HandFont } | null>(() => {
    if (!font || !profile) return null;
    return { layout: layoutDocument(deferredText, deferredSettings, font, profile), font };
  }, [deferredText, deferredSettings, font, profile]);
  const busy = deferredText !== text || deferredSettings !== settings || (font != null && font.key !== settings.fontId);

  // Automatisch speichern
  useEffect(() => {
    const t = window.setTimeout(() => {
      const ok = saveState({ text, isSample, settings, currentPage, view });
      setSaved(ok ? 'saved' : 'error');
    }, 350);
    return () => window.clearTimeout(t);
  }, [text, isSample, settings, currentPage, view]);

  useEffect(() => {
    const flush = () => saveState({ text, isSample, settings, currentPage, view });
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [text, isSample, settings, currentPage, view]);

  const patchSettings = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), []);
  const onPageChange = useCallback((p: number) => setCurrentPage(p), []);

  // Text-Eingabe
  const replaceAll = (t: string) => {
    setText(normalizeText(t));
    setIsSample(false);
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
        el.scrollTop = 0;
      }
    });
  };
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!isSample) return;
    const t = e.clipboardData.getData('text/plain');
    if (!t) return;
    e.preventDefault();
    replaceAll(t);
  };
  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) replaceAll(t);
    } catch {
      textRef.current?.focus();
      textRef.current?.select();
    }
  };

  // PDF
  const exportPdf = async () => {
    if (!font || !profile || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      // Immer mit dem aktuellen Stand rechnen (nicht mit einer verzögerten Vorschau).
      const layout = layoutDocument(text, settings, font, profile);
      const name = fileNameFor(text);
      const bytes = await buildPdf(layout, font, { title: name.replace(/\.pdf$/, '') });
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const file = new File([blob], name, { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const downloads = isHosted ? await hostDownloads() : null;
      if (downloads) {
        // Auf claude.ai: über die Download-Funktion der Plattform speichern
        // (iPad/iPhone-App: Teilen-Menü mit „In Dateien sichern“).
        try {
          await downloads.save({ filename: name, data: blob });
        } catch (err) {
          URL.revokeObjectURL(url);
          const msg = downloadErrorMessage(err);
          if (msg) setExportError(msg);
          return;
        }
      } else if (isHosted) {
        URL.revokeObjectURL(url);
        setExportError('PDF-Speichern ist in dieser Ansicht nicht verfügbar. Bitte die Seite neu laden.');
        return;
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setExported((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, name, file, pages: layout.pages.length };
      });
      (window as unknown as { __lastPdf?: Uint8Array }).__lastPdf = bytes;
    } catch (e) {
      setExportError(`PDF konnte nicht erstellt werden: ${(e as Error).message}`);
    } finally {
      setExporting(false);
    }
  };
  const canShare = useMemo(() => {
    if (!exported || isHosted || typeof navigator.canShare !== 'function') return false;
    try {
      return navigator.canShare({ files: [exported.file] });
    } catch {
      return false;
    }
  }, [exported]);
  const share = async () => {
    if (!exported) return;
    try {
      await navigator.share({ files: [exported.file], title: exported.name });
    } catch {
      /* abgebrochen */
    }
  };

  // Test-/Diagnose-Schnittstelle (nur lesend): erlaubt den Vergleich Vorschau ↔ PDF.
  useEffect(() => {
    (window as unknown as { __schreibblatt?: unknown }).__schreibblatt = {
      layout: laid?.layout,
      settings,
      renderPage: (i: number, widthPx: number) => {
        if (!laid) return null;
        const c = document.createElement('canvas');
        c.width = widthPx;
        c.height = Math.round((widthPx * laid.layout.paper.height) / laid.layout.paper.width);
        drawPage(c.getContext('2d')!, laid.layout, i, laid.font, widthPx / laid.layout.paper.width);
        return c.toDataURL('image/png');
      },
    };
  }, [laid, settings]);

  const pageCount = laid?.layout.pages.length ?? 0;
  const showText = mode === 'narrow' ? view === 'text' : mode === 'wide' || sideTab === 'text';
  const showPreview = mode !== 'narrow' || view === 'preview';
  const showSideSettings = mode === 'wide' || (mode === 'medium' && sideTab === 'style');
  const drawerVisible = mode === 'narrow' && view === 'preview' && drawerOpen;

  const settingsPanel = (
    <SettingsPanel settings={settings} fonts={fonts} onChange={patchSettings} onFontsChanged={refreshFonts} />
  );

  const words = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);

  const textPanel = (
    <div className="text-panel" hidden={!showText}>
      {isSample && (
        <div className="sample-banner" role="note">
          <p>
            <strong>Beispieltext.</strong> Füge einfach deinen eigenen Text ein – er ersetzt das Beispiel vollständig.
          </p>
          <div className="sample-actions">
            {!isHosted && (
              <button type="button" className="btn btn-primary btn-small" onClick={pasteFromClipboard}>
                Aus Zwischenablage einfügen
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-small" onClick={() => replaceAll('')}>
              Leeren
            </button>
          </div>
        </div>
      )}
      <label htmlFor="text" className="visually-hidden">
        Dein Text
      </label>
      <textarea
        id="text"
        ref={textRef}
        className={`text-input${isSample ? ' is-sample' : ''}`}
        value={text}
        spellCheck
        lang="de"
        placeholder={'Text hier einfügen …\n\n# Überschrift\nAbsatz …\n1. Aufgabe'}
        onChange={(e) => {
          setText(e.target.value);
          setIsSample(false);
        }}
        onPaste={onPaste}
        onFocus={(e) => {
          if (isSample) {
            const el = e.currentTarget;
            window.setTimeout(() => el.select(), 0);
          }
        }}
      />
      <div className="text-footer">
        <span>
          {words} {words === 1 ? 'Wort' : 'Wörter'} · {pageCount} {pageCount === 1 ? 'Seite' : 'Seiten'}
        </span>
        <span className="hint"># Überschrift · 1. Aufgabe · - Punkt</span>
      </div>
    </div>
  );

  return (
    <div className={`app mode-${mode}`}>
      <header className="topbar">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
            <rect x="5" y="3" width="20" height="26" rx="2.5" fill="#fff" stroke="#1a3399" strokeWidth="2" />
            <path d="M9 11h12M9 16h12M9 21h8" stroke="#9fb0c8" strokeWidth="1.6" />
            <path d="M26.5 6.5l2 2-10 10-3 1 1-3z" fill="#1a3399" />
          </svg>
          <span className="brand-name">Schreibblatt</span>
        </div>
        {mode === 'narrow' && (
          <div className="segmented view-switch" role="tablist" aria-label="Ansicht">
            <button type="button" role="tab" aria-selected={view === 'text'} className={view === 'text' ? 'active' : ''} onClick={() => setView('text')}>
              Text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'preview'}
              className={view === 'preview' ? 'active' : ''}
              onClick={() => setView('preview')}
            >
              Vorschau
            </button>
          </div>
        )}
        <div className="topbar-spacer" />
        <span className={`save-state ${saved}`} aria-live="polite">
          {saved === 'error' ? 'Speichern nicht möglich' : saved === 'saved' ? 'Auf dem Gerät gespeichert' : ''}
        </span>
        {mode === 'narrow' && (
          <button
            type="button"
            className={`btn btn-secondary${drawerVisible ? ' active' : ''}`}
            onClick={() => {
              setView('preview');
              setDrawerOpen((o) => (view === 'preview' ? !o : true));
            }}
            aria-expanded={drawerVisible}
          >
            Aa Stil
          </button>
        )}
        {showPreview && mode !== 'narrow' && (
          <button type="button" className="btn btn-ghost zoom-btn" onClick={() => setZoom((z) => (z === 'width' ? 'page' : 'width'))}>
            {zoom === 'width' ? 'Ganze Seite' : 'Seitenbreite'}
          </button>
        )}
        <button type="button" className="btn btn-primary btn-pdf" onClick={exportPdf} disabled={!laid || exporting}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 3v12m0 0l-5-5m5 5l5-5M4 19h16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {exporting ? 'Wird erstellt …' : 'PDF herunterladen'}
        </button>
      </header>

      <main className="workspace">
        {mode !== 'narrow' && (
          <aside className="side">
            {mode === 'medium' && (
              <div className="segmented side-tabs" role="tablist" aria-label="Bereich">
                <button type="button" role="tab" aria-selected={sideTab === 'text'} className={sideTab === 'text' ? 'active' : ''} onClick={() => setSideTab('text')}>
                  Text
                </button>
                <button type="button" role="tab" aria-selected={sideTab === 'style'} className={sideTab === 'style' ? 'active' : ''} onClick={() => setSideTab('style')}>
                  Schrift &amp; Papier
                </button>
              </div>
            )}
            {textPanel}
            {mode === 'medium' && showSideSettings && <div className="side-scroll">{settingsPanel}</div>}
          </aside>
        )}
        {mode === 'narrow' && textPanel}

        <section className="stage" hidden={!showPreview} aria-label="Vorschau">
          <Preview
            layout={laid?.layout ?? null}
            font={laid?.font ?? null}
            currentPage={currentPage}
            onPageChange={onPageChange}
            visible={showPreview}
            restoreKey={`${mode}|${view}`}
            zoom={mode === 'narrow' ? 'width' : zoom}
            bottomInset={drawerVisible ? Math.round(window.innerHeight * 0.48) : 0}
            busy={busy}
          />
          {drawerVisible && (
            <div className="drawer" role="dialog" aria-label="Schrift und Papier">
              <div className="drawer-head">
                <strong>Schrift &amp; Papier</strong>
                <button type="button" className="btn btn-ghost" onClick={() => setDrawerOpen(false)}>
                  Fertig
                </button>
              </div>
              <div className="drawer-body">{settingsPanel}</div>
            </div>
          )}
        </section>

        {mode === 'wide' && <aside className="side side-right">{settingsPanel}</aside>}
      </main>

      {(fontError || exportError) && (
        <div className="toast toast-error" role="alert">
          <span>{exportError || fontError}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => { setExportError(null); setFontError(null); }}>
            OK
          </button>
        </div>
      )}
      {exported && !exportError && (
        <div className="toast" role="status">
          <span>
            <strong>{exported.name}</strong> · {exported.pages} {exported.pages === 1 ? 'Seite' : 'Seiten'}
          </span>
          {isHosted ? (
            <span className="toast-note">gespeichert</span>
          ) : (
            <a className="btn btn-ghost btn-small" href={exported.url} target="_blank" rel="noreferrer">
              Öffnen
            </a>
          )}
          {canShare && (
            <button type="button" className="btn btn-ghost btn-small" onClick={share}>
              Teilen / In Dateien sichern
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-small" aria-label="Schließen" onClick={() => setExported(null)}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
