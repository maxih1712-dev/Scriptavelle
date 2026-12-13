// Schnellstart (2.3, §12): eingefügter Text → kompakte Vorschau → „Für Goodnotes teilen“.
//
// Es entsteht erst ein Dokument, wenn eine Aktion gewählt wird (Teilen, PDF, Editor) – und
// pro Vorgang genau eines, auch bei mehrfachem Tippen. „Abbrechen“ vorher hinterlässt nichts.
// Vorschau, Datei und Dokument verwenden dieselben Einstellungen (inklusive Seed).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { autoTitle } from '../data/autoTitle';
import { subjectForFolder, type DocRecord, type FolderRecord } from '../data/docs';
import { createFromPastedText, quickSettings } from '../data/quick';
import { fontEntries, paperLabel, quickLayout } from '../data/quickLayout';
import type { DocumentLayout } from '../engine/types';
import { canShareFiles, downloadFile, shareFile } from '../export/deliver';
import { buildGnFile } from '../export/goodnotes';
import { drawPage } from '../render/canvas';
import { Dialog } from './ui';

type Busy = null | 'goodnotes' | 'pdf' | 'editor';

function folderLabel(f: FolderRecord, byId: Map<string, FolderRecord>): string {
  const names = [f.name];
  let p = f.parentId ? byId.get(f.parentId) : undefined;
  for (let i = 0; p && i < 4; i++, p = p.parentId ? byId.get(p.parentId) : undefined) names.unshift(p.name);
  return names.join(' / ');
}

export default function QuickSheet({
  text,
  folders,
  initialFolderId,
  onClose,
  onOpenDoc,
  onDone,
}: {
  text: string;
  folders: FolderRecord[];
  initialFolderId: string | null;
  onClose: () => void;
  onOpenDoc: (d: DocRecord) => void;
  onDone: (message: string) => void;
}) {
  const [seed] = useState(() => 1 + Math.floor(Math.random() * 99998));
  const [folderId, setFolderId] = useState<string | null>(initialFolderId);
  const settings = useMemo(() => quickSettings(folderId, seed), [folderId, seed]);
  const title = useMemo(() => autoTitle(text, subjectForFolder(folderId)), [text, folderId]);
  const [layout, setLayout] = useState<DocumentLayout | null>(null);
  const [fontName, setFontName] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState<File | null>(null);
  const [hasDoc, setHasDoc] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  const created = useRef<{ doc: DocRecord; key: string } | null>(null);
  const run = useRef<AbortController | null>(null);
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const options = useMemo(() => folders.map((f) => ({ id: f.id, label: folderLabel(f, byId) })).sort((a, b) => a.label.localeCompare(b.label, 'de')), [folders, byId]);

  // Layout und Vorschau (erste Seite) – neu bei Fachwechsel
  useEffect(() => {
    let alive = true;
    setLayout(null);
    quickLayout(text, settings)
      .then((l) => alive && setLayout(l))
      .catch(() => alive && setFailed(true));
    fontEntries().then((e) => alive && setFontName(e.find((x) => x.id === settings.fontId)?.name ?? 'Handschrift'));
    return () => {
      alive = false;
    };
  }, [text, settings]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !layout) return;
    const css = 132;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = (css * dpr) / layout.paper.width;
    c.width = Math.round(layout.paper.width * scale);
    c.height = Math.round(layout.paper.height * scale);
    c.style.width = `${css}px`;
    c.style.height = `${Math.round((css * layout.paper.height) / layout.paper.width)}px`;
    drawPage(c.getContext('2d')!, layout, 0, scale, { background: 'paper' });
  }, [layout]);
  useEffect(() => () => run.current?.abort(), []);
  // Hauptaktion fokussieren, sobald sie bereit ist (nur einmal; nicht, wenn der Nutzer schon das Fach wählt)
  useEffect(() => {
    if (!layout || focused.current) return;
    focused.current = true;
    const a = document.activeElement;
    if (!a || a === document.body || !(a instanceof HTMLSelectElement)) primary.current?.focus();
  }, [layout]);

  /** Genau ein Dokument je Vorgang; nach einem Fachwechsel wird es angepasst statt verdoppelt. */
  const ensureDoc = async (): Promise<DocRecord> => {
    const key = `${folderId ?? ''}`;
    if (created.current?.key === key) return created.current.doc;
    if (created.current) {
      const { updateDoc, getDoc } = await import('../data/docs');
      await updateDoc(created.current.doc.id, { folderId, settings, title });
      const d = getDoc(created.current.doc.id) ?? created.current.doc;
      created.current = { doc: d, key };
      return d;
    }
    const d = await createFromPastedText(text, { folderId, settings, title });
    created.current = { doc: d, key };
    setHasDoc(true);
    return d;
  };

  const deliver = async (file: File, what: string) => {
    if (!canShareFiles(file)) {
      const r = await downloadFile(file);
      if (r.kind === 'error') setStatus(r.message);
      else if (r.kind !== 'cancelled') onDone(`${file.name} gespeichert. „${title}“ liegt in deiner Bibliothek.`);
      return;
    }
    const r = await shareFile(file);
    if (r.kind === 'needs-tap') {
      setNeedsTap(file);
      setStatus(`${what} ist bereit. Tippe auf „Jetzt teilen“.`);
    } else if (r.kind === 'error') setStatus(r.message);
    else if (r.kind === 'shared') onDone(`Geteilt. „${title}“ liegt in deiner Bibliothek.`);
    else setStatus(`Nicht geteilt. „${title}“ liegt trotzdem in deiner Bibliothek.`);
  };

  const exportAs = async (kind: 'goodnotes' | 'pdf') => {
    if (busy || !layout) return;
    setBusy(kind);
    setNeedsTap(null);
    setStatus(null);
    const ac = new AbortController();
    run.current = ac;
    try {
      const doc = await ensureDoc();
      const file =
        kind === 'goodnotes'
          ? await buildGnFile(layout, 'native', 0, doc.title, {
              signal: ac.signal,
              onProgress: (done, total) => setStatus(total > 1 && done < total ? `Seite ${done + 1} von ${total} …` : null),
            })
          : await (await import('../export/exporters')).makePdf(layout, layout.pages.map((_, i) => i), doc.title);
      if (ac.signal.aborted) return;
      (window as unknown as { __lastExport?: File }).__lastExport = file;
      await deliver(file, kind === 'goodnotes' ? 'Die Goodnotes-Datei' : 'Das PDF');
    } catch (e) {
      if (ac.signal.aborted || (e as Error).name === 'AbortError') {
        setStatus('Abgebrochen. Es wurde keine Datei erstellt.');
        return;
      }
      const msg = (e as Error).message ?? '';
      setStatus(e instanceof RangeError || /memory|allocation/i.test(msg) ? 'Zu wenig Arbeitsspeicher. Öffne das Dokument im Editor und wähle einzelne Seiten aus.' : `Die Datei konnte nicht erstellt werden: ${msg}`);
    } finally {
      if (run.current === ac) run.current = null;
      setBusy(null);
    }
  };

  const openEditor = async () => {
    if (busy) return;
    setBusy('editor');
    try {
      onOpenDoc(await ensureDoc());
    } finally {
      setBusy(null);
    }
  };

  const close = useCallback(() => {
    run.current?.abort();
    onClose();
  }, [onClose]);

  const pages = layout?.pages.length ?? 0;
  const ready = !!layout && !failed;
  return (
    <Dialog
      title="Text einfügen"
      onClose={close}
      className="quick-sheet"
      footer={
        <div className="qs-actions">
          {needsTap ? (
            <button type="button" className="btn btn-primary" data-quick="share-now" data-autofocus onClick={() => void shareFile(needsTap).then((r) => (r.kind === 'shared' ? onDone(`Geteilt. „${title}“ liegt in deiner Bibliothek.`) : r.kind === 'error' ? setStatus(r.message) : undefined))}>
              Jetzt teilen
            </button>
          ) : (
            <button ref={primary} type="button" className="btn btn-primary" data-quick="goodnotes" data-autofocus disabled={!ready || !!busy} onClick={() => void exportAs('goodnotes')}>
              {busy === 'goodnotes' ? 'Wird erstellt …' : 'Für Goodnotes teilen'}
            </button>
          )}
          <div className="qs-secondary">
            <button type="button" className="btn btn-ghost" data-quick="pdf" disabled={!ready || !!busy} onClick={() => void exportAs('pdf')}>
              {busy === 'pdf' ? 'PDF wird erstellt …' : 'PDF speichern'}
            </button>
            <button type="button" className="btn btn-ghost" data-quick="editor" disabled={!!busy && busy !== 'editor'} onClick={() => void openEditor()}>
              Im Editor bearbeiten
            </button>
            {busy === 'goodnotes' || busy === 'pdf' ? (
              <button type="button" className="btn btn-ghost" data-quick="abort" onClick={() => run.current?.abort()}>
                Abbrechen
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" data-quick="cancel" onClick={close}>
                {hasDoc ? 'Fertig' : 'Abbrechen'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="qs-preview">
        <div className="qs-thumb" aria-hidden="true">
          {ready ? <canvas ref={canvas} /> : <div className="qs-thumb-empty">{failed ? '' : 'Vorschau …'}</div>}
        </div>
        <dl className="qs-facts">
          <dt>Titel</dt>
          <dd data-quick-title>{title}</dd>
          <dt>
            <label htmlFor="qs-subject">Fach</label>
          </dt>
          <dd>
            <select id="qs-subject" className="text-field qs-subject" value={folderId ?? ''} disabled={!!busy} onChange={(e) => setFolderId(e.target.value || null)}>
              <option value="">Ohne Fach</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </dd>
          <dt>Handschrift</dt>
          <dd>{fontName || '…'}</dd>
          <dt>Papier</dt>
          <dd>
            {paperLabel(settings)}
            {pages > 0 ? ` · ${pages} ${pages === 1 ? 'Seite' : 'Seiten'}` : ''}
          </dd>
        </dl>
      </div>
      <p className="hint qs-status" role="status" aria-live="polite">
        {failed ? 'Die Vorschau konnte nicht erstellt werden. Öffne den Text im Editor.' : (status ?? 'Radierbare Handschrift für Goodnotes – alle Seiten. Seiten auswählen und mehr Formate gibt es im Editor.')}
      </p>
    </Dialog>
  );
}
