import { FORMAT_OPTIONS } from '../engine/paper';
import { useEffect, useRef, useState } from 'react';
import type { DocumentLayout, Settings } from '../engine/types';
import { canShareFiles, clipboardImageSupported, copyImage, downloadFile, shareFile, shareOrDownload, type DeliverResult } from '../export/deliver';
import { checkPageList, formatBytes, makeImages, makePdf, makeSvgs, parsePageList } from '../export/exporters';
import { renderPng, type Background } from '../export/raster';
import { isHosted } from '../platform';
import { buildGnNative, gnFormatHint, readyText, setLastGnFormat, type GnPaper } from '../export/goodnotes';
import type { Selection } from './Preview';
import { Dialog, Segmented, Slider, Toggle } from './ui';

interface Common {
  getLayout: () => DocumentLayout | null;
  currentPage: number;
  pageCount: number;
  baseName: string;
  selection: Selection | null;
  onClose: () => void;
}

type Status = { kind: 'busy'; text: string } | { kind: 'done'; text: string; url?: string } | { kind: 'error'; text: string } | { kind: 'tap'; file: File } | null;

function statusFor(r: DeliverResult, file: File): Status {
  switch (r.kind) {
    case 'shared':
      // Nur der Systemdialog ist beobachtbar – keine Behauptung über die Ziel-App
      return { kind: 'done', text: `${file.name} an das Teilen-Menü übergeben.` };
    case 'saved':
      return { kind: 'done', text: `${file.name} (${formatBytes(file.size)}) gespeichert.` };
    case 'downloaded':
      return { kind: 'done', text: `${file.name} (${formatBytes(file.size)}) heruntergeladen.`, url: r.url };
    case 'cancelled':
      return null;
    case 'needs-tap':
      return { kind: 'tap', file: r.file };
    case 'error':
      return { kind: 'error', text: r.message };
  }
}

function StatusLine({ status, onShareNow }: { status: Status; onShareNow: (f: File) => void }) {
  if (!status) return null;
  if (status.kind === 'busy')
    return (
      <p className="note note-info" role="status">
        <span className="spinner" /> {status.text}
      </p>
    );
  if (status.kind === 'error')
    return (
      <p className="note note-error" role="alert">
        {status.text}
      </p>
    );
  if (status.kind === 'tap')
    return (
      <div className="note note-info ready-share" role="status">
        <span>
          <strong>{readyText(status.file)}</strong> {status.file.name} ({formatBytes(status.file.size)})
        </span>
        <button type="button" className="btn btn-primary btn-small" onClick={() => onShareNow(status.file)}>
          Jetzt teilen
        </button>
      </div>
    );
  return (
    <p className="note note-info" role="status">
      {status.text}{' '}
      {status.url && (
        <a href={status.url} target="_blank" rel="noreferrer">
          Öffnen
        </a>
      )}
    </p>
  );
}

// ---------------------------------------------------------------------------

type Fmt = 'pdf' | 'png' | 'jpg' | 'svg';
type PageMode = 'all' | 'current' | 'list';
type Area = 'page' | 'crop' | 'selection';

export function ExportDialog({
  getLayout,
  currentPage,
  pageCount,
  baseName,
  selection,
  onClose,
  settings,
  onSettings,
  onStartSelect,
}: Common & { settings: Settings; onSettings: (p: Partial<Settings>) => void; onStartSelect: () => void }) {
  const [fmt, setFmt] = useState<Fmt>('pdf');
  const [pageMode, setPageMode] = useState<PageMode>('all');
  const [list, setList] = useState(`1-${pageCount}`);
  const [bg, setBg] = useState<Background>('paper');
  const [dpi, setDpi] = useState(300);
  const [quality, setQuality] = useState(90);
  const [area, setArea] = useState<Area>('page');
  const [name, setName] = useState(baseName);
  const [print, setPrint] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const urlRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      const url = urlRef.current;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    [],
  );

  const hasSel = !!selection && selection.rect.w > 4 && selection.rect.h > 4;
  const pages = (): number[] => {
    if (area === 'selection' && (fmt === 'png' || fmt === 'jpg') && selection) return [selection.page];
    if (pageMode === 'current') return [Math.min(currentPage, pageCount - 1)];
    if (pageMode === 'list') return parsePageList(list, pageCount);
    return Array.from({ length: pageCount }, (_, i) => i);
  };
  const effBg: Background = fmt === 'jpg' && bg === 'transparent' ? 'white' : bg;

  const build = async (): Promise<File> => {
    const layout = getLayout();
    if (!layout) throw new Error('Die Handschrift ist noch nicht geladen.');
    const ps = pages();
    if (!ps.length) throw new Error('Bitte gültige Seitenzahlen angeben (z. B. 1-3, 5).');
    if (fmt === 'pdf') return makePdf(layout, ps, name || baseName, effBg, print && effBg === 'paper');
    if (fmt === 'svg') return makeSvgs(layout, ps, name || baseName, effBg);
    return makeImages(layout, ps, name || baseName, {
      kind: fmt,
      dpi,
      background: effBg,
      area: area === 'selection' && selection ? selection.rect : area === 'crop' ? 'crop' : 'page',
      quality: quality / 100,
    });
  };

  const run = async (how: 'download' | 'share') => {
    setStatus({ kind: 'busy', text: fmt === 'pdf' ? 'PDF wird erstellt …' : fmt === 'svg' ? 'SVG wird erstellt …' : 'Bilder werden erstellt …' });
    try {
      const file = await build();
      const r = how === 'share' ? await shareFile(file) : await downloadFile(file);
      if (r.kind === 'downloaded') urlRef.current = r.url;
      setStatus(statusFor(r, file));
      (window as unknown as { __lastExport?: File }).__lastExport = file;
    } catch (e) {
      setStatus({ kind: 'error', text: (e as Error).message });
    }
  };

  const copy = () => {
    const layout = getLayout();
    if (!layout) return;
    const p = area === 'selection' && selection ? selection.page : Math.min(currentPage, pageCount - 1);
    const blob = renderPng(layout, p, {
      dpi: Math.min(dpi, 300),
      background: fmt === 'jpg' && bg === 'transparent' ? 'white' : bg,
      area: area === 'selection' && selection ? selection.rect : area === 'crop' ? 'crop' : 'page',
    }).then((r) => r.blob);
    setStatus({ kind: 'busy', text: 'Bild wird kopiert …' });
    copyImage(blob).then(
      () => setStatus({ kind: 'done', text: 'Bild in die Zwischenablage kopiert. In Goodnotes: lange tippen → „Einsetzen“.' }),
      (e: Error) => setStatus({ kind: 'error', text: e.message }),
    );
  };

  const share = canShareFiles();
  const multi = pages().length > 1;

  return (
    <Dialog
      title="Exportieren"
      onClose={onClose}
      wide
      footer={
        <>
          {(fmt === 'png' || fmt === 'jpg') && clipboardImageSupported() && (
            <button type="button" className="btn btn-ghost" onClick={copy} disabled={status?.kind === 'busy'}>
              Als Bild kopieren
            </button>
          )}
          {share && (
            <button type="button" className="btn btn-secondary" onClick={() => run('share')} disabled={status?.kind === 'busy'}>
              Teilen …
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => run('download')} disabled={status?.kind === 'busy'} data-autofocus>
            {isHosted ? 'Speichern' : 'Herunterladen'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <span className="slider-label">Dateityp</span>
        <Segmented
          label="Dateityp"
          value={fmt}
          onChange={(f) => {
            setFmt(f);
            if (f === 'jpg' && bg === 'transparent') setBg('paper');
          }}
          options={[
            { value: 'pdf', label: 'PDF' },
            { value: 'png', label: 'PNG' },
            { value: 'jpg', label: 'JPG' },
            { value: 'svg', label: 'SVG' },
          ]}
        />

        <span className="slider-label">Seiten</span>
        <div>
          <Segmented
            label="Seiten"
            value={pageMode}
            onChange={setPageMode}
            options={[
              { value: 'all', label: `Alle (${pageCount})` },
              { value: 'current', label: `Seite ${currentPage + 1}` },
              { value: 'list', label: 'Auswahl' },
            ]}
          />
          {pageMode === 'list' && (
            <input className="text-field" value={list} onChange={(e) => setList(e.target.value)} aria-label="Seiten, z. B. 1-3, 5" placeholder="z. B. 1-3, 5" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
          )}
          {fmt !== 'pdf' && multi && <span className="hint">Mehrere Seiten werden als ZIP-Datei gespeichert.</span>}
        </div>

        <span className="slider-label">Papierformat</span>
        <div>
          <Segmented label="Format" value={settings.format} onChange={(format) => onSettings({ format })} options={FORMAT_OPTIONS} />
          <Segmented
            label="Ausrichtung"
            value={settings.orientation}
            onChange={(orientation) => onSettings({ orientation })}
            options={[
              { value: 'portrait', label: 'Hoch' },
              { value: 'landscape', label: 'Quer' },
            ]}
          />
        </div>

        <span className="slider-label">Hintergrund</span>
        <Segmented
          label="Hintergrund"
          value={effBg}
          onChange={setBg}
          options={[
            { value: 'paper', label: 'Mit Papier' },
            { value: 'white', label: 'Weiß, ohne Linien' },
            ...(fmt !== 'jpg' ? [{ value: 'transparent' as const, label: 'Transparent' }] : []),
          ]}
        />

        {fmt === 'pdf' && effBg === 'paper' && (
          <>
            <span className="slider-label">Druck</span>
            <Toggle label="Druckoptimiert" hint="Weißer Untergrund, kräftigere Linien – gut für Laser- und Tintenstrahldrucker" checked={print} onChange={setPrint} />
          </>
        )}
        {(fmt === 'png' || fmt === 'jpg') && (
          <>
            <span className="slider-label">Auflösung</span>
            <Segmented
              label="Auflösung"
              value={dpi}
              onChange={setDpi}
              options={[
                { value: 150, label: '150 dpi' },
                { value: 300, label: '300 dpi' },
                { value: 600, label: '600 dpi' },
              ]}
            />
            <span className="slider-label">Bereich</span>
            <div>
              <Segmented
                label="Bereich"
                value={area}
                onChange={(a) => (a === 'selection' && !hasSel ? onStartSelect() : setArea(a))}
                options={[
                  { value: 'page', label: 'Ganze Seite' },
                  { value: 'crop', label: 'Auf Schrift zuschneiden' },
                  { value: 'selection', label: hasSel ? 'Markierter Bereich' : 'Bereich wählen …' },
                ]}
              />
              {area === 'selection' && hasSel && (
                <button type="button" className="btn btn-ghost btn-small" onClick={onStartSelect}>
                  Bereich ändern (Seite {selection!.page + 1})
                </button>
              )}
            </div>
          </>
        )}
        {fmt === 'jpg' && (
          <>
            <span className="slider-label">Qualität</span>
            <Slider label="JPG-Qualität" value={quality} min={50} max={100} step={5} unit=" %" onChange={setQuality} />
          </>
        )}

        <span className="slider-label">Dateiname</span>
        <input className="text-field" value={name} onChange={(e) => setName(e.target.value)} aria-label="Dateiname" />
      </div>
      {fmt === 'pdf' && <p className="hint">Die PDF ist vektorbasiert: Schrift und Linien bleiben bei jedem Zoom scharf.</p>}
      {fmt === 'svg' && <p className="hint">SVG ist ein Vektorformat für Grafik- und Layoutprogramme. Die Bleistift-Körnung gibt es nur in PNG/JPG.</p>}
      {bg === 'transparent' && fmt === 'png' && <p className="hint">Transparentes PNG: nur die Handschrift – ideal zum Einfügen auf eine bestehende Goodnotes-Seite.</p>}
      <StatusLine
        status={status}
        onShareNow={async (f) => {
          const r = await shareFile(f);
          setStatus(statusFor(r, f));
        }}
      />
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

interface GoodnotesOption {
  id: 'doc' | 'page-pdf' | 'page-img' | 'transparent' | 'selection' | 'native';
  title: string;
  desc: string;
}

const GN_OPTIONS: GoodnotesOption[] = [
  { id: 'doc', title: 'Ganzes Dokument als PDF', desc: 'Wird in Goodnotes als neues Dokument geöffnet – alle Seiten.' },
  { id: 'page-pdf', title: 'Aktuelle Seite als PDF', desc: 'Nur diese Seite, gestochen scharf.' },
  { id: 'page-img', title: 'Aktuelle Seite als Bild', desc: 'PNG mit Papier, 300 dpi – zum Einfügen in eine Seite.' },
  { id: 'transparent', title: 'Nur Handschrift (transparent)', desc: 'PNG ohne Papier, auf die Schrift zugeschnitten – liegt auf deinem Goodnotes-Papier.' },
  { id: 'selection', title: 'Ausgewählter Bereich als Bild', desc: 'Einen Ausschnitt markieren, z. B. eine einzelne Aufgabe.' },
];

export type GnPages = 'all' | 'current' | 'list';
const GN_PAPER_OPTIONS: { value: GnPaper; label: string }[] = [
  { value: 'original', label: 'Wie im Blatt' },
  { value: 'white', label: 'Weiß' },
  { value: 'plain', label: 'Ohne Linien' },
];

export function GoodnotesSheet({ getLayout, currentPage, pageCount, baseName, selection, onClose, onStartSelect, initialPages = 'all' }: Common & { onStartSelect: () => void; initialPages?: GnPages }) {
  const [status, setStatus] = useState<Status>(null);
  const share = canShareFiles();
  const hasSel = !!selection && selection.rect.w > 4 && selection.rect.h > 4;
  const page = Math.min(currentPage, pageCount - 1);
  // Seitenauswahl und Papier gelten nur für diesen Export (keine Übernahme in andere Dokumente)
  const [gnPages, setGnPages] = useState<GnPages>(pageCount > 1 ? initialPages : 'all');
  const [gnList, setGnList] = useState('');
  const [gnPaper, setGnPaper] = useState<GnPaper>('original');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const run = useRef<AbortController | null>(null);
  const prepared = useRef<{ layout: DocumentLayout | null; key: string } | null>(null);
  const listCheck = gnPages === 'list' ? checkPageList(gnList, pageCount) : null;
  const nativePages = (): number[] => (gnPages === 'current' ? [page] : gnPages === 'list' ? (listCheck?.pages ?? []) : Array.from({ length: pageCount }, (_, i) => i));
  const nativeKey = `${gnPages}|${gnList}|${gnPaper}|${page}`;
  // Eine vorbereitete Datei passt nach einer Änderung der Auswahl nicht mehr
  useEffect(() => {
    if (prepared.current && prepared.current.key !== nativeKey) {
      prepared.current = null;
      setStatus((st) => (st?.kind === 'tap' || st?.kind === 'done' ? null : st));
    }
  }, [nativeKey]);
  // Dialog schließen bricht eine laufende Erstellung ab – ohne verspäteten Download
  useEffect(() => () => run.current?.abort(), []);

  const build = async (id: GoodnotesOption['id']): Promise<File> => {
    const layout = getLayout();
    if (!layout) throw new Error('Die Handschrift ist noch nicht geladen.');
    switch (id) {
      case 'doc':
        return makePdf(layout, Array.from({ length: layout.pages.length }, (_, i) => i), baseName);
      case 'page-pdf':
        return makePdf(layout, [page], `${baseName} - Seite ${page + 1}`);
      case 'page-img':
        return makeImages(layout, [page], `${baseName} - Seite ${page + 1}`, { kind: 'png', dpi: 300, background: 'paper', area: 'page' });
      case 'transparent':
        return makeImages(layout, [page], `${baseName} - Handschrift`, { kind: 'png', dpi: 300, background: 'transparent', area: 'crop' });
      case 'selection':
        if (!selection) throw new Error('Bitte zuerst einen Bereich auswählen.');
        return makeImages(layout, [selection.page], `${baseName} - Ausschnitt`, { kind: 'png', dpi: 300, background: 'transparent', area: selection.rect });
      case 'native':
        return buildGnNative(layout, baseName);
    }
  };

  const [hint, setHint] = useState<string | null>(null);
  const pick = async (id: GoodnotesOption['id']) => {
    if (id !== 'selection') setLastGnFormat(id);
    setHint(gnFormatHint(id));
    if (id === 'selection' && !hasSel) {
      onStartSelect();
      return;
    }
    setStatus({ kind: 'busy', text: 'Datei wird vorbereitet …' });
    try {
      const file = await build(id);
      (window as unknown as { __lastExport?: File }).__lastExport = file;
      const r = await shareOrDownload(file);
      setStatus(statusFor(r, file));
    } catch (e) {
      setStatus({ kind: 'error', text: (e as Error).message });
    }
  };

  /** Radierbare .goodnotes-Datei mit Seitenauswahl, Papierwahl, Fortschritt und Abbruch. */
  const exportNative = async () => {
    if (run.current) return; // Doppeltippen
    const layout = getLayout();
    if (!layout) return setStatus({ kind: 'error', text: 'Die Handschrift ist noch nicht geladen.' });
    const pages = nativePages();
    if (!pages.length) return setStatus({ kind: 'error', text: listCheck?.error ?? 'Bitte mindestens eine Seite wählen.' });
    setLastGnFormat('native');
    setHint(gnFormatHint('native'));
    const ac = new AbortController();
    run.current = ac;
    const key = nativeKey;
    setProgress({ done: 0, total: pages.length });
    setStatus({ kind: 'busy', text: pages.length > 1 ? `Seite 1 von ${pages.length} …` : 'Datei wird vorbereitet …' });
    try {
      const file = await buildGnNative(layout, baseName, pages, {
        paper: gnPaper,
        signal: ac.signal,
        onProgress: (done, total) => {
          setProgress({ done, total });
          if (total > 1 && done < total) setStatus({ kind: 'busy', text: `Seite ${done + 1} von ${total} …` });
        },
      });
      if (ac.signal.aborted) return;
      (window as unknown as { __lastExport?: File }).__lastExport = file;
      prepared.current = { layout, key };
      const r = await shareOrDownload(file);
      if (ac.signal.aborted) return;
      setStatus(statusFor(r, file));
    } catch (e) {
      if (ac.signal.aborted || (e as Error).name === 'AbortError') {
        setStatus({ kind: 'done', text: 'Abgebrochen. Es wurde keine Datei erstellt.' });
        return;
      }
      const msg = (e as Error).message ?? '';
      const memory = e instanceof RangeError || /memory|speicher|allocation/i.test(msg);
      setStatus({ kind: 'error', text: memory ? 'Zu wenig Arbeitsspeicher für so viele Seiten. Wähle weniger Seiten aus und versuche es erneut.' : msg || 'Die Datei konnte nicht erstellt werden.' });
    } finally {
      if (run.current === ac) run.current = null;
      setProgress(null);
    }
  };
  const cancelNative = () => run.current?.abort();
  const busy = status?.kind === 'busy';

  const copy = (transparent: boolean) => {
    const layout = getLayout();
    if (!layout) return;
    const blob = renderPng(layout, page, { dpi: 300, background: transparent ? 'transparent' : 'paper', area: transparent ? 'crop' : 'page' }).then((r) => r.blob);
    setStatus({ kind: 'busy', text: 'Bild wird kopiert …' });
    copyImage(blob).then(
      () => setStatus({ kind: 'done', text: 'Kopiert. In Goodnotes auf die Seite tippen und „Einsetzen“ wählen.' }),
      (e: Error) => setStatus({ kind: 'error', text: e.message }),
    );
  };

  return (
    <Dialog title="In Goodnotes öffnen" onClose={onClose} className="goodnotes-sheet">
      <p className="hint gn-intro">
        {share
          ? 'Wähle, was geteilt werden soll. Im Teilen-Menü dann „Goodnotes“ antippen (ggf. unter „Mehr“).'
          : isHosted
            ? 'In dieser eingebetteten Ansicht ist das Teilen-Menü gesperrt: Die Datei wird gespeichert. Öffne sie danach in Goodnotes über „Importieren“ oder aus der Dateien-App.'
            : 'Dieser Browser kann nicht direkt teilen: Die Datei wird heruntergeladen. In Goodnotes über „Importieren“ öffnen.'}
      </p>
      <div className="gn-native" role="group" aria-labelledby="gn-native-title">
        <div className="gn-native-head">
          <span className="gn-title" id="gn-native-title">
            Radierbare Handschrift (.goodnotes)
          </span>
          <span className="gn-desc">Scriptavelle Ink: jeder Buchstabe als eigene Goodnotes-Stiftstriche – einzeln radierbar, die Papierlinien bleiben.</span>
        </div>
        {pageCount > 1 && (
          <div className="gn-native-row">
            <Segmented
              label="Seiten für Goodnotes"
              value={gnPages}
              onChange={setGnPages}
              options={[
                { value: 'all', label: `Alle Seiten (${pageCount})` },
                { value: 'current', label: `Aktuelle Seite (${page + 1})` },
                { value: 'list', label: 'Seiten auswählen' },
              ]}
            />
            {gnPages === 'list' && (
              <div className="gn-pages-field">
                <input
                  className={`text-field${listCheck?.error && gnList.trim() ? ' invalid' : ''}`}
                  value={gnList}
                  onChange={(e) => setGnList(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !listCheck?.error && exportNative()}
                  aria-label={`Seiten auswählen, 1 bis ${pageCount}`}
                  aria-describedby="gn-pages-msg"
                  aria-invalid={!!listCheck?.error && !!gnList.trim()}
                  placeholder={`z. B. 1–3, 5 (von ${pageCount})`}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  autoFocus
                />
                <span id="gn-pages-msg" className={`hint${listCheck?.error && gnList.trim() ? ' field-error' : ''}`} role={listCheck?.error && gnList.trim() ? 'alert' : undefined}>
                  {!gnList.trim() ? 'Seitenzahlen mit Komma, Bereiche mit Bindestrich.' : (listCheck?.error ?? listCheck?.note ?? `${listCheck?.pages.length === 1 ? '1 Seite' : `${listCheck?.pages.length} Seiten`} ausgewählt.`)}
                </span>
              </div>
            )}
          </div>
        )}
        <details className="gn-paper">
          <summary>Papier: {GN_PAPER_OPTIONS.find((o) => o.value === gnPaper)!.label}</summary>
          <Segmented label="Papier für Goodnotes" value={gnPaper} onChange={setGnPaper} options={GN_PAPER_OPTIONS} />
          <span className="hint">Gilt nur für diesen Export, dein Blatt bleibt unverändert. „Ohne Linien“ behält die Papierfarbe.</span>
        </details>
        <div className="gn-native-actions">
          <button type="button" className="btn btn-primary" data-gn="native" onClick={exportNative} disabled={busy || (gnPages === 'list' && !!listCheck?.error)}>
            {share ? 'Für Goodnotes teilen' : 'Datei speichern'}
          </button>
          {progress && (
            <button type="button" className="btn btn-ghost btn-small" onClick={cancelNative}>
              Abbrechen
            </button>
          )}
        </div>
        {progress && progress.total > 1 && <progress className="gn-progress" max={progress.total} value={progress.done} aria-label="Fortschritt" />}
      </div>
      <span className="slider-label gn-more">Weitere Formate</span>
      <div className="gn-options">
        {GN_OPTIONS.map((o) => (
          <button key={o.id} type="button" className="gn-option" onClick={() => pick(o.id)} disabled={busy} data-gn={o.id}>
            <span className="gn-title">{o.id === 'selection' && hasSel ? `${o.title} (Seite ${selection!.page + 1})` : o.title}</span>
            <span className="gn-desc">{o.id === 'selection' && !hasSel ? 'Tippen, um in der Vorschau einen Bereich zu markieren.' : o.desc}</span>
          </button>
        ))}
        {hasSel && (
          <button type="button" className="btn btn-ghost btn-small" onClick={onStartSelect}>
            Anderen Bereich wählen
          </button>
        )}
      </div>
      {clipboardImageSupported() && (
        <div className="gn-copy">
          <span className="slider-label">Zwischenablage</span>
          <div className="gn-copy-buttons">
            <button type="button" className="btn btn-secondary btn-small" onClick={() => copy(false)}>
              Seite als Bild kopieren
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => copy(true)}>
              Handschrift transparent kopieren
            </button>
          </div>
        </div>
      )}
      {hint && <p className="hint gn-format-hint">{hint}</p>}
      <StatusLine
        status={status}
        onShareNow={async (f) => {
          if (prepared.current && prepared.current.layout !== getLayout()) {
            prepared.current = null;
            setStatus({ kind: 'error', text: 'Das Blatt wurde inzwischen geändert. Bitte die Datei neu erstellen.' });
            return;
          }
          const r = await shareFile(f);
          setStatus(statusFor(r, f));
        }}
      />
      <p className="hint gn-note">
        PDF als Seite · PNG als verschiebbares Bild. PDF- und PNG-Inhalte sind in Goodnotes keine Stiftstriche: Der Radierer entfernt sie nicht.
        Transparente Bilder kannst du mit dem Lasso verschieben oder löschen. Radierbar ist nur die .goodnotes-Datei.
      </p>
    </Dialog>
  );
}
