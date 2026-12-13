// Bibliothek: Begrüßung, Neues Dokument, Zuletzt bearbeitet, Ordner (mit
// Farben, Symbolen und Unterordnern), Favoriten, Handschriften, Schreibprofile
// und Papierkorb. Dokumente lassen sich anheften, per Drag-and-drop sortieren
// oder in Ordner ziehen, mehrfach auswählen und über den Versionsverlauf
// zurücksetzen.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type DragEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useAuth } from '../backend/auth';
import { markRestore } from '../backend/sync';
import { BRAND } from '../branding/brand';
import { AccountButton } from '../components/AccountButton';
import { BrandLogo } from '../components/Brand';
import { FOLDER_COLOR_HEX, FolderGlyph } from '../components/FolderIcon';
import { DocThumb, FolderDialog, Menu, NameDialog, folderOptions, profileChoice, type FolderDraft } from '../components/LibraryParts';
import { effectiveProfile, presetProfile, subjectProfile, type FolderProfile } from '../data/folderProfiles';
import { SyncBadge } from '../components/SyncBadge';
import { AppIcon, useInstallGuide } from '../components/InstallGuide';
import { useBackup } from '../components/BackupUi';
import { closeRecommendation, neverRecommend, pickRecommendation, snoozeRecommendations, type RecoId } from '../data/recommend';
import { isIos } from '../pwa/pwa';
import { isHosted } from '../platform';
import { isStandalone } from '../start';
import { Dialog } from '../components/ui';
import { PasteSheet, type PasteReason } from '../components/PasteSheet';
import { readClipboardText } from '../data/quick';
import { UpdateIntroCard } from '../components/UpdateIntro';
import { dismissUpdateIntro, shouldShowUpdateIntro, TRY_PAGES_KEY, UPDATE_INTRO_VERSION } from '../data/updateIntro';

const QuickSheet = lazy(() => import('../components/QuickSheet'));
import { VersionsDialog } from '../components/VersionsDialog';
import { openNewDoc } from '../data/actions';
import {
  createDoc,
  createFolder,
  deleteFolder,
  duplicateDoc,
  emptyTrash,
  folderPath,
  purgeDoc,
  restoreDoc,
  trashDoc,
  updateDoc,
  updateFolder,
  useLibrary,
  type DocRecord,
  type FolderRecord,
} from '../data/docs';
import { setPrefs, usePrefs } from '../data/prefs';
import { STARTERS } from '../data/starters';
import { DEFAULT_SETTINGS, migrateSettings } from '../engine/settings';
import type { Settings } from '../engine/types';
import { FONTS_CHANGED, HANDS_CHANGED, listCustomFonts, type FontEntry } from '../fonts/manager';
import { BUILTIN_FONTS } from '../fonts/registry';
import { navigate, routes } from '../router';
import { goToAccount } from '../data/authReturn';
import { FestiveGreeting, useFestive } from '../components/Festive';
import { useRemoteConfig } from '../backend/remoteConfig';

/** Einzeilige Begrüßung: mit eigener Arbeit „Willkommen zurück“, sonst die erste Frage. */
function welcome(hasOwn: boolean, name: string): string {
  if (!hasOwn) return 'Was möchtest du schreiben?';
  const n = name.trim();
  return n ? `Willkommen zurück, ${n}.` : 'Willkommen zurück.';
}

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
function when(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Heute, ${timeFmt.format(d)}`;
  const y = new Date(today.getTime() - 86400000);
  if (d.toDateString() === y.toDateString()) return `Gestern, ${timeFmt.format(d)}`;
  return dateFmt.format(d);
}

/** „Zuletzt verwendet“: Heute / Gestern / Letzte 7 Tage / Letzte 30 Tage / Älter */
function recentGroups(list: DocRecord[]): [string, DocRecord[]][] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const day = 86400000;
  const groups: [string, (ts: number) => boolean][] = [
    ['Heute', (ts) => ts >= t0],
    ['Gestern', (ts) => ts >= t0 - day],
    ['Letzte 7 Tage', (ts) => ts >= t0 - 6 * day],
    ['Letzte 30 Tage', (ts) => ts >= t0 - 29 * day],
    ['Älter', () => true],
  ];
  const out = new Map<string, DocRecord[]>();
  for (const d of list) {
    const g = groups.find(([, test]) => test(d.updatedAt))![0];
    out.set(g, [...(out.get(g) ?? []), d]);
  }
  return groups.map(([l]) => [l, out.get(l) ?? []] as [string, DocRecord[]]).filter(([, l]) => l.length > 0);
}

type Sort = 'updated' | 'name' | 'created' | 'manual';
const SORT_KEY = 'scriptavelle.dashSort';
const OPEN_KEY = 'scriptavelle.folderOpen';
const DRAG_DOC = 'application/x-scriptavelle-doc';
const DRAG_FOLDER = 'application/x-scriptavelle-folder';

type Prompt =
  | { kind: 'rename-doc'; doc: DocRecord }
  | { kind: 'folder'; folder?: FolderRecord; parentId?: string | null }
  | { kind: 'delete-folder'; id: string; name: string }
  | { kind: 'empty-trash' }
  | { kind: 'purge-selected'; ids: string[] }
  | { kind: 'versions'; doc: DocRecord }
  | null;

function readSort(): Sort {
  const v = localStorage.getItem(SORT_KEY);
  return v === 'name' || v === 'created' || v === 'manual' ? v : 'updated';
}

function sortDocs(list: DocRecord[], sort: Sort): DocRecord[] {
  const by = [...list];
  if (sort === 'name') by.sort((a, b) => a.title.localeCompare(b.title, 'de'));
  else if (sort === 'created') by.sort((a, b) => b.createdAt - a.createdAt);
  else if (sort === 'manual') by.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || b.updatedAt - a.updatedAt);
  else by.sort((a, b) => b.updatedAt - a.updatedAt);
  // Angeheftete stehen immer vorne
  return [...by.filter((d) => d.pinned), ...by.filter((d) => !d.pinned)];
}

const PasteIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
    <rect x="5" y="4" width="14" height="17" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
    <rect x="8.5" y="2.5" width="7" height="4" rx="1.2" fill="currentColor" />
    <path d="M9 12h6M9 15.5h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);
const PlusIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
    <rect x="5" y="3" width="14" height="18" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
    <path d="M12 8.5v7M8.5 12h7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

const PinIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M9 4h6l-1 5 3.5 3.5v1.5h-11v-1.5L10 9zM12 14v6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
);

export function Dashboard({ view }: { view: string }) {
  const lib = useLibrary();
  const prefs = usePrefs();
  const auth = useAuth();
  const signedIn = auth.status === 'signed-in';
  const festive = useFestive();
  const cfg = useRemoteConfig();
  const [q, setQ] = useState('');
  const [sort, setSortState] = useState<Sort>(readSort);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ kind: 'doc' | 'folder'; id: string } | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [hands, setHands] = useState<FontEntry[]>([]);
  const [openFolders, setOpenFolders] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]'));
    } catch {
      return new Set();
    }
  });
  const importRef = useRef<HTMLInputElement>(null);
  const layoutMode = prefs.dashboardView;
  const [pasteSheet, setPasteSheet] = useState<PasteReason | null>(null);
  const [quickText, setQuickText] = useState<string | null>(null);
  const pasting = useRef(false);

  const setSort = (s: Sort) => {
    setSortState(s);
    localStorage.setItem(SORT_KEY, s);
  };

  useEffect(() => {
    if (/[?&]neu=1/.test(location.hash)) {
      history.replaceState(null, '', '#/start');
      void openNewDoc({ settings: { ...DEFAULT_SETTINGS, ...STARTERS[0].settings } as Settings });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => listCustomFonts().then((l) => alive && setHands(l));
    load();
    window.addEventListener(HANDS_CHANGED, load);
    window.addEventListener(FONTS_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(HANDS_CHANGED, load);
      window.removeEventListener(FONTS_CHANGED, load);
    };
  }, [auth.user?.id]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Auswahl beim Ansichtswechsel aufheben
  useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [view]);

  const folderById = useMemo(() => new Map(lib.folders.map((f) => [f.id, f])), [lib.folders]);
  const childrenOf = useMemo(() => {
    const m = new Map<string | null, FolderRecord[]>();
    for (const f of lib.folders) {
      const p = f.parentId && folderById.has(f.parentId) ? f.parentId : null;
      m.set(p, [...(m.get(p) ?? []), f]);
    }
    return m;
  }, [lib.folders, folderById]);
  const live = useMemo(() => lib.docs.filter((d) => !d.deletedAt), [lib.docs]);
  const countIn = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of live) if (d.folderId) m.set(d.folderId, (m.get(d.folderId) ?? 0) + 1);
    return m;
  }, [live]);

  const isTrash = view === 'papierkorb';
  const isFav = view === 'favoriten';
  const isHome = view === 'alle';
  const isRecent = view === 'zuletzt';
  const isAllDocs = view === 'dokumente';
  const isTemplates = view === 'vorlagen';
  const folderId = view.startsWith('ordner:') ? view.slice(7) : null;
  const folder = folderId ? folderById.get(folderId) : null;
  const trashCount = lib.docs.length - live.length;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = isTrash ? lib.docs.filter((d) => !!d.deletedAt) : live;
    if (isFav) list = list.filter((d) => d.favorite);
    if (isRecent) return [...list].sort((a, b) => b.updatedAt - a.updatedAt).filter((d, i) => i < 12 || d.updatedAt > Date.now() - 30 * 86400000).slice(0, 60);
    if (isTemplates) return [];
    if (folderId) list = list.filter((d) => d.folderId === folderId);
    if (needle) list = (isTrash ? list : live).filter((d) => d.title.toLowerCase().includes(needle) || d.text.toLowerCase().includes(needle));
    return sortDocs(list, isTrash ? 'updated' : sort);
  }, [lib.docs, live, q, isTrash, isFav, isRecent, isTemplates, folderId, sort]);

  const recent = useMemo(() => [...live].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8), [live]);
  // Beispiel-Dokumente zählen nicht als eigene Arbeit
  const lastOwn = useMemo(() => live.filter((d) => !d.sample).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null, [live]);
  const hasOwn = !!lastOwn;
  const hasProfile = prefs.handPresets.length > 0 || hands.some((h) => h.id.startsWith('hand:'));
  /** Web-App ohne eigene Dokumente: vermutlich gerade aus Safari gewechselt */
  const standaloneEmpty = lib.loaded && !hasOwn && isStandalone();
  // Update-Vorstellung 2.3: nur in der Bibliothek, nur für bestehende Nutzer, nicht während Einfügen/Schnellstart
  const showUpdateIntro = lib.loaded && prefs.updateIntroSeen !== UPDATE_INTRO_VERSION && !pasteSheet && quickText === null && shouldShowUpdateIntro(lib.docs);
  const backup = useBackup((text) => setToast({ text }));
  const pinned = useMemo(() => live.filter((d) => d.pinned), [live]);
  const favorites = useMemo(() => live.filter((d) => d.favorite).sort((a, b) => b.updatedAt - a.updatedAt), [live]);
  const favFonts = prefs.favoriteFonts.map((id) => BUILTIN_FONTS.find((f) => f.id === id)).filter((f): f is (typeof BUILTIN_FONTS)[number] => !!f);
  const ownHands = hands.filter((h) => h.drawn !== undefined);

  const toggleOpen = (id: string, force?: boolean) =>
    setOpenFolders((s) => {
      const n = new Set(s);
      if (force ?? !n.has(id)) n.add(id);
      else n.delete(id);
      localStorage.setItem(OPEN_KEY, JSON.stringify([...n]));
      return n;
    });

  // ---------- Text einfügen (Quick) ----------
  // Liest die Zwischenablage nur nach dem Antippen. Ohne Berechtigung/leer → Einfügefeld.
  const pasteText = async () => {
    if (pasting.current) return;
    pasting.current = true;
    try {
      const r = await readClipboardText();
      // Schnellstart (§12): erst Vorschau, ein Dokument entsteht erst mit der gewählten Aktion
      if (r.status === 'ok') setQuickText(r.text);
      else setPasteSheet(r.status);
    } finally {
      pasting.current = false;
    }
  };
  const submitPaste = (text: string) => {
    setPasteSheet(null);
    setQuickText(text);
  };
  const cancelPaste = useCallback(() => setPasteSheet(null), []);
  const closeQuick = useCallback(() => setQuickText(null), []);

  // ---------- Aktionen ----------
  const remove = async (ids: string[]) => {
    for (const id of ids) await trashDoc(id);
    const first = lib.docs.find((d) => d.id === ids[0]);
    setToast({
      text: ids.length === 1 ? `„${first?.title ?? 'Dokument'}“ liegt im Papierkorb.` : `${ids.length} Dokumente liegen im Papierkorb.`,
      undo: () => ids.forEach((id) => restoreDoc(id)),
    });
  };
  const moveTo = async (ids: string[], target: string | null) => {
    for (const id of ids) await updateDoc(id, { folderId: target }, { touch: false });
    const name = target ? folderById.get(target)?.name : null;
    setToast({ text: `${ids.length === 1 ? 'Dokument' : `${ids.length} Dokumente`} verschoben${name ? ` nach „${name}“` : ''}.` });
  };
  const duplicate = async (ids: string[]) => {
    let last: DocRecord | null = null;
    for (const id of ids) last = await duplicateDoc(id);
    if (last) setToast({ text: ids.length === 1 ? `„${last.title}“ erstellt.` : `${ids.length} Kopien erstellt.` });
  };
  const setPinned = async (ids: string[], on: boolean) => {
    for (const id of ids) await updateDoc(id, { pinned: on }, { touch: false });
  };
  const setFavorite = async (ids: string[], on: boolean) => {
    for (const id of ids) await updateDoc(id, { favorite: on }, { touch: false });
  };

  /** Neue Reihenfolge: gezogenes Dokument vor/hinter `targetId`. */
  const reorder = async (dragId: string, targetId: string, after: boolean) => {
    const order = shown.filter((d) => d.id !== dragId).map((d) => d.id);
    let i = order.indexOf(targetId);
    if (i < 0) return;
    if (after) i++;
    order.splice(i, 0, dragId);
    if (sort !== 'manual') setSort('manual');
    for (let k = 0; k < order.length; k++) {
      const d = lib.docs.find((x) => x.id === order[k]);
      const pos = (k + 1) * 1024;
      if (d && d.position !== pos) await updateDoc(d.id, { position: pos }, { touch: false });
    }
  };

  const importFiles = async (files: FileList | null) => {
    if (!files) return;
    let n = 0;
    for (const f of [...files].slice(0, 20)) {
      if (/\.json$/i.test(f.name)) {
        // Sicherung: prüfen, Inhalt zeigen, erst nach Bestätigung importieren (keine Duplikate, nichts überschreiben)
        await backup.openFile(f);
        continue;
      }
      if (f.size > 2_000_000) {
        setToast({ text: `${f.name} ist zu groß (max. 2 MB).` });
        continue;
      }
      const text = await f.text();
      await createDoc({ text: text.replace(/\r\n?/g, '\n'), folderId });
      n++;
    }
    if (n) setToast({ text: `${n} ${n === 1 ? 'Dokument' : 'Dokumente'} importiert.` });
    if (importRef.current) importRef.current.value = '';
  };

  // ---------- Drag-and-drop ----------
  const dragIds = (id: string) => (selected.has(id) ? [...selected] : [id]);
  const onDocDragStart = (e: DragEvent, d: DocRecord) => {
    e.dataTransfer.setData(DRAG_DOC, d.id);
    e.dataTransfer.setData('text/plain', d.title);
    e.dataTransfer.effectAllowed = 'move';
    setDrag({ kind: 'doc', id: d.id });
  };
  const endDrag = () => {
    setDrag(null);
    setDropAt(null);
    setDropFolder(null);
  };
  const folderDropProps = (target: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!drag) return;
      if (drag.kind === 'folder' && (drag.id === target || (target && folderPath(target).some((f) => f.id === drag.id)))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropFolder(target ?? '__root');
    },
    onDragLeave: () => setDropFolder((cur) => (cur === (target ?? '__root') ? null : cur)),
    onDrop: async (e: DragEvent) => {
      e.preventDefault();
      const cur = drag;
      endDrag();
      if (!cur) return;
      if (cur.kind === 'doc') await moveTo(dragIds(cur.id), target);
      else if (cur.id !== target) {
        await updateFolder(cur.id, { parentId: target });
        if (target) toggleOpen(target, true);
      }
    },
  });

  const clickCard = (e: MouseEvent, d: DocRecord) => {
    if (selecting || e.metaKey || e.ctrlKey || e.shiftKey) {
      e.preventDefault();
      setSelecting(true);
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(d.id)) n.delete(d.id);
        else n.add(d.id);
        return n;
      });
      return;
    }
    if (!isTrash) navigate(routes.doc(d.id));
  };

  // ---------- Darstellung ----------
  const folderLabel = (id: string | null) => {
    if (!id) return '';
    return folderPath(id)
      .map((f) => f.name)
      .join(' › ');
  };

  // Langes Drücken (Finger/Stift) bzw. Rechtsklick öffnet das Aktionsmenü der Karte
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  const suppressClick = useRef(false);
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  const pressProps = (d: DocRecord) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' || selecting) return;
      cancelPress();
      const x = e.clientX;
      const y = e.clientY;
      press.current = {
        id: d.id,
        x,
        y,
        timer: window.setTimeout(() => {
          press.current = null;
          suppressClick.current = true;
          window.setTimeout(() => (suppressClick.current = false), 700);
          navigator.vibrate?.(8);
          setMenuFor(d.id);
        }, 480),
      };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress();
    },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onContextMenu: (e: MouseEvent) => {
      if (selecting) return;
      e.preventDefault();
      cancelPress();
      setMenuFor(d.id);
    },
    onClickCapture: (e: MouseEvent) => {
      if (!suppressClick.current) return;
      suppressClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  const docMenu = (d: DocRecord) => (
    <Menu label={`Aktionen für ${d.title}`} open={menuFor === d.id ? true : undefined} onOpenChange={(o) => !o && setMenuFor(null)}>
      {(close) =>
        isTrash ? (
          <>
            <button type="button" role="menuitem" onClick={() => (close(), restoreDoc(d.id))}>
              Wiederherstellen
            </button>
            <button type="button" role="menuitem" className="danger" onClick={() => (close(), setPrompt({ kind: 'purge-selected', ids: [d.id] }))}>
              Endgültig löschen
            </button>
          </>
        ) : (
          <>
            <button type="button" role="menuitem" onClick={() => (close(), navigate(routes.doc(d.id)))}>
              Öffnen
            </button>
            <button type="button" role="menuitem" onClick={() => (close(), setPrompt({ kind: 'rename-doc', doc: d }))}>
              Umbenennen
            </button>
            <button type="button" role="menuitem" onClick={() => (close(), setPinned([d.id], !d.pinned))}>
              {d.pinned ? 'Nicht mehr anheften' : 'Anheften'}
            </button>
            <button type="button" role="menuitem" onClick={() => (close(), duplicate([d.id]))}>
              Duplizieren
            </button>
            {signedIn && d.remoteVersion !== null && (
              <button type="button" role="menuitem" onClick={() => (close(), setPrompt({ kind: 'versions', doc: d }))}>
                Versionsverlauf
              </button>
            )}
            <label className="menu-select">
              <span>Verschieben nach</span>
              <select
                value={d.folderId ?? ''}
                onChange={(e) => {
                  close();
                  void moveTo([d.id], e.target.value || null);
                }}
              >
                <option value="">Kein Ordner</option>
                {folderOptions(lib.folders).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" role="menuitem" onClick={() => (close(), setSelecting(true), setSelected(new Set([d.id])))}>
              Auswählen
            </button>
            <button type="button" role="menuitem" className="danger" onClick={() => (close(), remove([d.id]))}>
              In den Papierkorb
            </button>
          </>
        )
      }
    </Menu>
  );

  const card = (d: DocRecord, opts: { reorder?: boolean; compact?: boolean } = {}) => {
    const isSel = selected.has(d.id);
    const marker = dropAt?.id === d.id ? (dropAt.after ? ' drop-after' : ' drop-before') : '';
    const canReorder = opts.reorder && !isTrash && !q;
    return (
      <article
        key={d.id}
        className={`doc-card${layoutMode === 'list' && !opts.compact ? ' row' : ''}${isSel ? ' selected' : ''}${drag?.id === d.id ? ' dragging' : ''}${marker}`}
        draggable={!isTrash}
        {...pressProps(d)}
        onDragStart={(e) => (cancelPress(), setMenuFor(null), onDocDragStart(e, d))}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          if (!canReorder || drag?.kind !== 'doc' || drag.id === d.id) return;
          e.preventDefault();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const after = layoutMode === 'list' ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
          if (dropAt?.id !== d.id || dropAt.after !== after) setDropAt({ id: d.id, after });
        }}
        onDrop={(e) => {
          if (!canReorder || drag?.kind !== 'doc') return;
          e.preventDefault();
          const cur = drag;
          const at = dropAt;
          endDrag();
          if (cur.id !== d.id) void reorder(cur.id, d.id, at?.after ?? false);
        }}
      >
        {(selecting || isSel) && (
          <label className="doc-check" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={isSel}
              aria-label={`${d.title} auswählen`}
              onChange={() =>
                setSelected((s) => {
                  const n = new Set(s);
                  if (n.has(d.id)) n.delete(d.id);
                  else n.add(d.id);
                  return n;
                })
              }
            />
          </label>
        )}
        <button type="button" className="doc-open" onClick={(e) => clickCard(e, d)} aria-label={selecting ? `${d.title} auswählen` : `${d.title} öffnen`} aria-pressed={selecting ? isSel : undefined}>
          <DocThumb doc={d} small={layoutMode === 'list' && !opts.compact} />
          <span className="doc-meta">
            <strong className="doc-name">
              {d.pinned && (
                <span className="pin-mark" title="Angeheftet">
                  <PinIcon size={13} />
                </span>
              )}
              {d.title}
            </strong>
            <span className="doc-sub">
              {isTrash && d.deletedAt ? `Gelöscht ${when(d.deletedAt)}` : when(d.updatedAt)}
              {d.pageCount ? ` · ${d.pageCount} ${d.pageCount === 1 ? 'Seite' : 'Seiten'}` : ''}
              {d.folderId && folderById.has(d.folderId) && d.folderId !== folderId ? ` · ${folderLabel(d.folderId)}` : ''}
            </span>
          </span>
        </button>
        {!isTrash && (
          <button
            type="button"
            className={`icon-btn heart${d.favorite ? ' on' : ''}`}
            aria-pressed={d.favorite}
            aria-label={d.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
            onClick={() => setFavorite([d.id], !d.favorite)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
            </svg>
          </button>
        )}
        {docMenu(d)}
      </article>
    );
  };

  const folderTile = (f: FolderRecord) => {
    const subs = childrenOf.get(f.id)?.length ?? 0;
    const n = countIn.get(f.id) ?? 0;
    return (
      <div
        key={f.id}
        className={`folder-tile${dropFolder === f.id ? ' drop' : ''}`}
        style={{ '--fc': FOLDER_COLOR_HEX[f.color] } as CSSProperties}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_FOLDER, f.id);
          e.dataTransfer.effectAllowed = 'move';
          setDrag({ kind: 'folder', id: f.id });
        }}
        onDragEnd={endDrag}
        {...folderDropProps(f.id)}
      >
        <button type="button" className="folder-open" onClick={() => navigate(routes.dashboard(`ordner:${f.id}`))}>
          <span className="folder-badge">
            <FolderGlyph icon={f.icon} size={22} />
          </span>
          <span className="folder-text">
            <strong>{f.name}</strong>
            <span>
              {n} {n === 1 ? 'Dokument' : 'Dokumente'}
              {subs ? ` · ${subs} ${subs === 1 ? 'Unterordner' : 'Unterordner'}` : ''}
            </span>
          </span>
        </button>
        <Menu label={`Ordner ${f.name}`}>
          {(close) => (
            <>
              <button type="button" role="menuitem" onClick={() => (close(), setPrompt({ kind: 'folder', folder: f }))}>
                Bearbeiten
              </button>
              <button type="button" role="menuitem" onClick={() => (close(), setPrompt({ kind: 'folder', parentId: f.id }))}>
                Unterordner anlegen
              </button>
              <button type="button" role="menuitem" className="danger" onClick={() => (close(), setPrompt({ kind: 'delete-folder', id: f.id, name: f.name }))}>
                Ordner löschen
              </button>
            </>
          )}
        </Menu>
      </div>
    );
  };

  const navFolder = (f: FolderRecord, depth: number): React.ReactNode => {
    const kids = childrenOf.get(f.id) ?? [];
    const open = openFolders.has(f.id) || (!!folderId && folderPath(folderId).some((p) => p.id === f.id) && f.id !== folderId);
    return (
      <div key={f.id} role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={view === `ordner:${f.id}`}>
        <div
          className={`nav-item folder${view === `ordner:${f.id}` ? ' active' : ''}${dropFolder === f.id ? ' drop' : ''}`}
          style={{ '--fc': FOLDER_COLOR_HEX[f.color], paddingLeft: depth * 14 } as CSSProperties}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_FOLDER, f.id);
            setDrag({ kind: 'folder', id: f.id });
          }}
          onDragEnd={endDrag}
          {...folderDropProps(f.id)}
        >
          {kids.length ? (
            <button type="button" className={`tree-toggle${open ? ' open' : ''}`} aria-label={open ? `${f.name} zuklappen` : `${f.name} aufklappen`} onClick={() => toggleOpen(f.id)}>
              <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden>
                <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : (
            <span className="tree-toggle" aria-hidden />
          )}
          <button type="button" className="nav-folder" onClick={() => (navigate(routes.dashboard(`ordner:${f.id}`)), setNavOpen(false))}>
            <span className="nav-folder-icon">
              <FolderGlyph icon={f.icon} size={16} />
            </span>
            <span className="nav-folder-name">{f.name}</span>
            <span className="nav-count">{countIn.get(f.id) ?? 0}</span>
          </button>
        </div>
        {open && kids.length > 0 && <div role="group">{kids.map((k) => navFolder(k, depth + 1))}</div>}
      </div>
    );
  };

  const starterRow = (
    <div className="starter-row" role="list">
      {STARTERS.filter((st) => st.id !== 'blank').map((st) => (
        <button
          key={st.id}
          type="button"
          role="listitem"
          className={`starter${st.id === 'blank' ? ' primary' : ''}`}
          onClick={() => openNewDoc({ text: st.text, settings: { ...DEFAULT_SETTINGS, ...st.settings } as Settings })}
          data-starter={st.id}
        >
          <strong>{st.label}</strong>
          <span>{st.hint}</span>
        </button>
      ))}
      {prefs.paperTemplates.map((t) => (
        <button key={t.id} type="button" role="listitem" className="starter" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, ...t.values, paperPreset: 'eigen' } as Settings })}>
          <strong>{t.name}</strong>
          <span>Eigene Papiervorlage</span>
        </button>
      ))}
      <button type="button" role="listitem" className="starter ghost" onClick={() => importRef.current?.click()}>
        <strong>Importieren</strong>
        <span>.txt, .md oder Sicherung</span>
      </button>
      <input ref={importRef} type="file" accept=".txt,.md,.markdown,.json,text/plain,text/markdown,application/json" multiple hidden onChange={(e) => importFiles(e.target.files)} />
    </div>
  );

  const nav = (
    <nav className="dash-nav" aria-label="Bibliothek">
      <button type="button" className={`nav-item${isHome ? ' active' : ''}${dropFolder === '__root' ? ' drop' : ''}`} onClick={() => (navigate(routes.dashboard()), setNavOpen(false))} {...folderDropProps(null)}>
        <span>Übersicht</span>
      </button>
      <button type="button" className={`nav-item${isRecent ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('zuletzt')), setNavOpen(false))}>
        <span>Zuletzt verwendet</span>
      </button>
      <button type="button" className={`nav-item${isAllDocs ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('dokumente')), setNavOpen(false))}>
        <span>Alle Dokumente</span>
        <span className="nav-count">{live.length}</span>
      </button>
      <button type="button" className={`nav-item${isFav ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('favoriten')), setNavOpen(false))}>
        <span>Favoriten</span>
        <span className="nav-count">{favorites.length}</span>
      </button>
      <div className="nav-group">
        <span className="nav-label">Meine Ordner</span>
        <button type="button" className="icon-btn small" aria-label="Neuer Ordner" title="Neuer Ordner" onClick={() => setPrompt({ kind: 'folder', parentId: folderId })}>
          +
        </button>
      </div>
      <div role="tree" aria-label="Ordner">
        {(childrenOf.get(null) ?? []).map((f) => navFolder(f, 0))}
      </div>
      {!lib.folders.length && <span className="nav-hint">Noch keine Ordner</span>}
      <button type="button" className={`nav-item${isTemplates ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('vorlagen')), setNavOpen(false))}>
        <span>Vorlagen</span>
        <span className="nav-count">{STARTERS.length + prefs.paperTemplates.length}</span>
      </button>
      <button type="button" className={`nav-item trash${isTrash ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('papierkorb')), setNavOpen(false))}>
        <span>Papierkorb</span>
        <span className="nav-count">{trashCount}</span>
      </button>
      {cfg.flags.ai_teaser && (
        <button type="button" className="nav-item nav-ai" onClick={() => navigate(routes.ai())}>
          <span>Scriptavelle AI</span>
          <span className="nav-soon">Demnächst</span>
        </button>
      )}
      <button type="button" className="nav-item" onClick={() => navigate(routes.settings())}>
        <span>Einstellungen</span>
      </button>
      <button type="button" className="nav-item" onClick={() => navigate(routes.about())}>
        <span>Über Scriptavelle</span>
      </button>
    </nav>
  );

  const title = isTrash ? 'Papierkorb' : isFav ? 'Favoriten' : isRecent ? 'Zuletzt verwendet' : folder ? folder.name : 'Alle Dokumente';
  const selIds = [...selected];
  const selDocs = lib.docs.filter((d) => selected.has(d.id));
  const subfolders = folderId ? (childrenOf.get(folderId) ?? []) : [];

  const docsSection = (
    <section className="dash-docs" aria-label={title}>
      <div className="dash-docs-head">
        <h2>{q ? `Suche: „${q}“` : title}</h2>
        <div className="dash-tools">
          {isTrash && trashCount > 0 && (
            <button type="button" className="btn btn-ghost btn-small danger-text" onClick={() => setPrompt({ kind: 'empty-trash' })}>
              Papierkorb leeren
            </button>
          )}
          {shown.length > 0 && (
            <button type="button" className={`btn btn-small ${selecting ? 'btn-secondary' : 'btn-ghost'}`} aria-pressed={selecting} onClick={() => (setSelecting((s) => !s), setSelected(new Set()))}>
              {selecting ? 'Fertig' : 'Auswählen'}
            </button>
          )}
          {!isTrash && !isRecent && (
            <select className="select small" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sortieren">
              <option value="updated">Zuletzt geändert</option>
              <option value="name">Name</option>
              <option value="created">Erstellt</option>
              <option value="manual">Eigene Reihenfolge</option>
            </select>
          )}
          <div className="segmented small" role="group" aria-label="Ansicht">
            <button type="button" className={layoutMode === 'grid' ? 'active' : ''} aria-pressed={layoutMode === 'grid'} onClick={() => setPrefs({ dashboardView: 'grid' })}>
              Raster
            </button>
            <button type="button" className={layoutMode === 'list' ? 'active' : ''} aria-pressed={layoutMode === 'list'} onClick={() => setPrefs({ dashboardView: 'list' })}>
              Liste
            </button>
          </div>
        </div>
      </div>
      {isTrash && <p className="hint">Dokumente im Papierkorb werden nach 30 Tagen endgültig gelöscht. Bis dahin kannst du sie wiederherstellen.</p>}
      {!isTrash && !isRecent && !q && shown.length > 1 && <p className="hint drag-hint">Tipp: Ziehe Dokumente, um sie zu sortieren, oder auf einen Ordner, um sie zu verschieben.</p>}
      {!lib.loaded ? (
        <p className="hint">Bibliothek wird geladen …</p>
      ) : shown.length ? (
        isRecent && !q ? (
          recentGroups(shown).map(([label, docs]) => (
            <div key={label} className="recent-group">
              <h3 className="recent-label">{label}</h3>
              <div className={layoutMode === 'list' ? 'doc-list' : 'doc-grid'}>{docs.map((d) => card(d))}</div>
            </div>
          ))
        ) : (
          <div className={layoutMode === 'list' ? 'doc-list' : 'doc-grid'}>{shown.map((d) => card(d, { reorder: true }))}</div>
        )
      ) : (
        <div className="empty-state">
          <p>{q ? 'Keine Dokumente für diese Suche gefunden.' : isTrash ? 'Der Papierkorb ist leer.' : isFav ? 'Markiere Dokumente mit dem Herz, um sie hier zu sammeln.' : 'Hier ist noch nichts.'}</p>
          {!isTrash && !q && (
            <button type="button" className="btn btn-primary" onClick={() => openNewDoc({ folderId })}>
              Neues Dokument
            </button>
          )}
          {q && (
            <button type="button" className="btn btn-secondary" onClick={() => setQ('')} data-action="search-clear">
              Suche löschen
            </button>
          )}
        </div>
      )}
    </section>
  );

  return (
    <div className="dash">
      <header className="dash-top">
        <button type="button" className="icon-btn nav-toggle" aria-label="Navigation" aria-expanded={navOpen} onClick={() => setNavOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" className="brand-btn" onClick={() => navigate(routes.landing())} aria-label={`${BRAND.product} Startseite`}>
          <BrandLogo size={30} />
        </button>
        <label className="search-field dash-search">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Dokumente durchsuchen" aria-label="Dokumente durchsuchen" />
        </label>
        <SyncBadge />
        <AccountButton guestCta="login" />
      </header>
      <div className="dash-body">
        {navOpen && <div className="dash-scrim" onClick={() => setNavOpen(false)} aria-hidden />}
        <aside className={`dash-side${navOpen ? ' open' : ''}`}>{nav}</aside>
        <main className={`dash-main${isHome && !q ? ' home' : ''}`}>
          {isHome && !q && (
            <>
              <section className="dash-hero compact">
                <h1>{welcome(hasOwn, signedIn ? auth.displayName : '')}</h1>
                {festive && <FestiveGreeting />}
              </section>

              <section className={`quick-row${lastOwn ? '' : ' no-resume'}`} aria-label="Schnellstart">
                <button type="button" className="quick-action primary" onClick={() => void pasteText()} data-action="paste">
                  <PasteIcon />
                  <span className="quick-text">
                    <strong>Text einfügen</strong>
                    <span>Aus der Zwischenablage, auch Tabellen und Formeln</span>
                  </span>
                </button>
                <button type="button" className="quick-action" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, ...STARTERS[0].settings } as Settings })} data-action="new-sheet">
                  <PlusIcon />
                  <span className="quick-text">
                    <strong>Neues Blatt</strong>
                    <span>{STARTERS[0].hint}</span>
                  </span>
                </button>
                {lastOwn && (
                  <button type="button" className="quick-action resume" onClick={() => navigate(routes.doc(lastOwn.id))} data-action="resume" aria-label={`Weiter an „${lastOwn.title}“, zuletzt ${when(lastOwn.updatedAt)}`}>
                    <span className="quick-thumb" aria-hidden>
                      <DocThumb doc={lastOwn} small />
                    </span>
                    <span className="quick-text">
                      <span className="quick-kicker">Weiterarbeiten</span>
                      <strong className="quick-title">{lastOwn.title}</strong>
                      <span>{when(lastOwn.updatedAt)}</span>
                    </span>
                  </button>
                )}
              </section>

              {standaloneEmpty ? (
                <SafariMoveCard onImport={backup.pick} />
              ) : showUpdateIntro ? (
                <UpdateIntroCard
                  onClose={dismissUpdateIntro}
                  onTry={
                    lastOwn
                      ? () => {
                          dismissUpdateIntro();
                          try {
                            sessionStorage.setItem(TRY_PAGES_KEY, lastOwn.id);
                          } catch {
                            /* ohne Speicher öffnet sich nur das Dokument */
                          }
                          navigate(routes.doc(lastOwn.id));
                        }
                      : null
                  }
                />
              ) : (
                <DashRecommendation hasOwn={hasOwn} hasProfile={hasProfile} />
              )}

              {pinned.length > 0 && (
                <section className="dash-section" aria-labelledby="h-pin">
                  <h2 id="h-pin" className="dash-title">
                    <PinIcon /> Angeheftet
                  </h2>
                  <div className="doc-strip">{pinned.map((d) => card(d, { compact: true }))}</div>
                </section>
              )}

              {recent.length > 0 && (
                <section className="dash-section" aria-labelledby="h-recent">
                  <div className="dash-head">
                    <h2 id="h-recent" className="dash-title">
                      Zuletzt bearbeitet
                    </h2>
                    {live.length > recent.length && (
                      <button type="button" className="btn btn-ghost btn-small" onClick={() => navigate(routes.dashboard('dokumente'))}>
                        Alle {live.length} anzeigen
                      </button>
                    )}
                  </div>
                  <div className="doc-strip">{recent.map((d) => card(d, { compact: true }))}</div>
                </section>
              )}

              <section className="dash-section" aria-labelledby="h-new">
                <h2 id="h-new" className="dash-title">
                  Mit Vorlage beginnen
                </h2>
                {starterRow}
              </section>

              <section className="dash-section" aria-labelledby="h-folders">
                <div className="dash-head">
                  <h2 id="h-folders" className="dash-title">
                    Meine Ordner
                  </h2>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setPrompt({ kind: 'folder' })}>
                    + Neuer Ordner
                  </button>
                </div>
                {lib.folders.length ? (
                  <div className="folder-grid">{(childrenOf.get(null) ?? []).map(folderTile)}</div>
                ) : (
                  <button type="button" className="folder-empty compact" onClick={() => setPrompt({ kind: 'folder' })}>
                    Ordner für deine Fächer anlegen
                  </button>
                )}
              </section>

              {favorites.length > 0 && (
                <section className="dash-section" aria-labelledby="h-fav">
                  <div className="dash-head">
                    <h2 id="h-fav" className="dash-title">
                      Favoriten
                    </h2>
                    {favorites.length > 6 && (
                      <button type="button" className="btn btn-ghost btn-small" onClick={() => navigate(routes.dashboard('favoriten'))}>
                        Alle {favorites.length} anzeigen
                      </button>
                    )}
                  </div>
                  <div className="doc-strip">{favorites.slice(0, 6).map((d) => card(d, { compact: true }))}</div>
                </section>
              )}

              {favFonts.length || ownHands.length || prefs.handPresets.length ? (
                <div className="dash-pair">
                  {(favFonts.length > 0 || ownHands.length > 0) && (
                    <section className="dash-section panel" aria-labelledby="h-hands">
                      <h2 id="h-hands" className="dash-title">
                        Handschriften
                      </h2>
                      <div className="chips wrap">
                        {ownHands.map((h) => (
                          <button key={h.id} type="button" className="chip" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, fontId: h.id } })}>
                            ✎ {h.name}
                          </button>
                        ))}
                        {favFonts.map((f) => (
                          <button key={f.id} type="button" className="chip" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, fontId: f.id } })}>
                            ♥ {f.name}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  {prefs.handPresets.length > 0 && (
                    <section className="dash-section panel" aria-labelledby="h-profiles">
                      <h2 id="h-profiles" className="dash-title">
                        Schreibprofile
                      </h2>
                      <div className="chips wrap">
                        {prefs.handPresets.map((p) => (
                          <button key={p.id} type="button" className="chip" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, ...p.values, handPreset: 'eigen' } as Settings })}>
                            {p.name}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <p className="hint dash-tip">
                  Tipp: Lieblingsschriften markierst du im Editor mit ♥. Unter „Stil“ speicherst du Handschrift, Stift und Papier als Schreibprofil, und mit dem Apple Pencil erstellst du deine eigene Handschrift.
                </p>
              )}
            </>
          )}

          {folder && !q && (
            <>
              <nav className="crumbs" aria-label="Ordnerpfad">
                <button type="button" onClick={() => navigate(routes.dashboard())} {...folderDropProps(null)}>
                  Bibliothek
                </button>
                {folderPath(folder.id).map((f) => (
                  <span key={f.id}>
                    <span aria-hidden> › </span>
                    {f.id === folder.id ? (
                      <strong aria-current="page">{f.name}</strong>
                    ) : (
                      <button type="button" onClick={() => navigate(routes.dashboard(`ordner:${f.id}`))} {...folderDropProps(f.id)}>
                        {f.name}
                      </button>
                    )}
                  </span>
                ))}
              </nav>
              <div className="folder-head" style={{ '--fc': FOLDER_COLOR_HEX[folder.color] } as CSSProperties}>
                <span className="folder-badge big">
                  <FolderGlyph icon={folder.icon} size={30} />
                </span>
                <h1>{folder.name}</h1>
                {(() => {
                  const st = effectiveProfile(folder.id, prefs, (id) => folderById.get(id)?.parentId);
                  return st ? (
                    <p className="folder-profile" data-profile={st.profile.refId}>
                      Neue Blätter: <strong>{st.profile.label}</strong>
                      {st.inherited ? ' (vom übergeordneten Ordner)' : ''}
                      {st.missing ? ' – Profil gelöscht, zuletzt gespeicherte Werte' : ''}
                    </p>
                  ) : null;
                })()}
                <div className="button-row">
                  <button type="button" className="btn btn-primary btn-small" onClick={() => openNewDoc({ folderId })}>
                    + Neues Dokument
                  </button>
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => setPrompt({ kind: 'folder', parentId: folder.id })}>
                    + Unterordner
                  </button>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setPrompt({ kind: 'folder', folder })}>
                    Bearbeiten
                  </button>
                </div>
              </div>
              {subfolders.length > 0 && <div className="folder-grid">{subfolders.map(folderTile)}</div>}
            </>
          )}

          {isTemplates && !q && (
            <section className="dash-section" aria-labelledby="h-templates">
              <h1 id="h-templates">Vorlagen</h1>
              <p className="hint">Tippe eine Vorlage an, um damit ein neues Dokument zu beginnen. Eigene Papiervorlagen speicherst du im Editor unter „Schrift &amp; Papier“ → Papier.</p>
              {starterRow}
              {prefs.paperTemplates.length > 0 && (
                <>
                  <h2 className="dash-title">Eigene Papiervorlagen</h2>
                  <ul className="template-list">
                    {prefs.paperTemplates.map((t) => (
                      <li key={t.id}>
                        <span>
                          <strong>{t.name}</strong>
                          <span className="hint"> · erstellt {when(t.createdAt)}</span>
                        </span>
                        <button type="button" className="btn btn-ghost btn-small danger-text" onClick={() => setPrefs((p) => ({ paperTemplates: p.paperTemplates.filter((x) => x.id !== t.id) }))}>
                          Löschen
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}

          {(!isTemplates || q) && docsSection}

          {isHome && !q && trashCount > 0 && (
            <button type="button" className="trash-row" onClick={() => navigate(routes.dashboard('papierkorb'))}>
              <span>Papierkorb</span>
              <span className="muted">
                {trashCount} {trashCount === 1 ? 'Dokument' : 'Dokumente'} · wiederherstellen oder endgültig löschen ›
              </span>
            </button>
          )}

          {!lib.persistent && lib.loaded && (
            <p className="note note-info">Diese Ansicht erlaubt kein dauerhaftes Speichern auf dem Gerät. Öffne {BRAND.product} direkt im Browser oder melde dich an, damit deine Dokumente erhalten bleiben.</p>
          )}
        </main>
      </div>

      {selecting && (
        <div className="select-bar" role="toolbar" aria-label="Auswahl">
          <strong>{selected.size ? `${selected.size} ausgewählt` : 'Dokumente antippen zum Auswählen'}</strong>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setSelected(new Set(selected.size === shown.length ? [] : shown.map((d) => d.id)))}>
            {selected.size === shown.length && shown.length ? 'Keine' : 'Alle'}
          </button>
          {selected.size > 0 &&
            (isTrash ? (
              <>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => (selIds.forEach((id) => restoreDoc(id)), setSelected(new Set()))}>
                  Wiederherstellen
                </button>
                <button type="button" className="btn btn-danger btn-small" onClick={() => setPrompt({ kind: 'purge-selected', ids: selIds })}>
                  Endgültig löschen
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setFavorite(selIds, !selDocs.every((d) => d.favorite))}>
                  {selDocs.every((d) => d.favorite) ? '♡ Favorit entfernen' : '♥ Favorit'}
                </button>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setPinned(selIds, !selDocs.every((d) => d.pinned))}>
                  {selDocs.every((d) => d.pinned) ? 'Lösen' : 'Anheften'}
                </button>
                <select
                  className="select small"
                  value=""
                  aria-label="Auswahl verschieben"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v) void moveTo(selIds, v === '__none' ? null : v).then(() => setSelected(new Set()));
                  }}
                >
                  <option value="">Verschieben …</option>
                  <option value="__none">Kein Ordner</option>
                  {folderOptions(lib.folders).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => duplicate(selIds)}>
                  Duplizieren
                </button>
                <button type="button" className="btn btn-danger btn-small" onClick={() => (remove(selIds), setSelected(new Set()))}>
                  Papierkorb
                </button>
              </>
            ))}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => (setSelecting(false), setSelected(new Set()))}>
            Fertig
          </button>
        </div>
      )}

      {backup.ui}
      {backup.msg?.kind === 'error' && (
        <div className="toast toast-error" role="alert">
          <span>{backup.msg.text}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => backup.setMsg(null)}>
            OK
          </button>
        </div>
      )}
      {pasteSheet && <PasteSheet reason={pasteSheet} onCancel={cancelPaste} onSubmit={submitPaste} />}
      {quickText !== null && (
        <Suspense fallback={null}>
          <QuickSheet
            text={quickText}
            folders={lib.folders.filter((f) => !f.deletedAt)}
            initialFolderId={folderId}
            onClose={closeQuick}
            onOpenDoc={(d) => {
              setQuickText(null);
              navigate(routes.doc(d.id));
            }}
            onDone={(text) => {
              setQuickText(null);
              setToast({ text });
            }}
          />
        </Suspense>
      )}

      {prompt?.kind === 'rename-doc' && (
        <NameDialog
          title="Dokument umbenennen"
          initial={prompt.doc.title}
          onClose={() => setPrompt(null)}
          onSave={(name) => {
            updateDoc(prompt.doc.id, { title: name, titleLocked: true });
            setPrompt(null);
          }}
        />
      )}
      {prompt?.kind === 'folder' && (
        <FolderDialog
          title={prompt.folder ? 'Ordner bearbeiten' : prompt.parentId ? 'Neuer Unterordner' : 'Neuer Ordner'}
          folders={lib.folders}
          editingId={prompt.folder?.id}
          presets={prefs.handPresets}
          currentProfile={prompt.folder ? (prefs.folderProfiles[prompt.folder.id] ?? null) : null}
          inheritedLabel={(() => {
            const parent = prompt.folder ? prompt.folder.parentId : (prompt.parentId ?? null);
            return parent ? effectiveProfile(parent, prefs, (id) => folderById.get(id)?.parentId)?.profile.label : undefined;
          })()}
          initial={
            prompt.folder
              ? { name: prompt.folder.name, color: prompt.folder.color, icon: prompt.folder.icon, parentId: prompt.folder.parentId, profile: profileChoice(prefs.folderProfiles[prompt.folder.id], prefs.handPresets) }
              : { name: '', color: prompt.parentId ? (folderById.get(prompt.parentId)?.color ?? 'ink') : 'ink', icon: 'folder', parentId: prompt.parentId ?? null, profile: '' }
          }
          onClose={() => setPrompt(null)}
          onSave={async ({ profile, ...d }: FolderDraft) => {
            let id: string;
            if (prompt.folder) {
              id = prompt.folder.id;
              await updateFolder(id, d);
            } else {
              const f = await createFolder(d.name, d);
              id = f.id;
              if (d.parentId) toggleOpen(d.parentId, true);
              navigate(routes.dashboard(`ordner:${f.id}`));
            }
            // Schreibprofil: nur bei Änderung speichern (synchronisiert über die persönlichen Einstellungen)
            if (profile !== 'keep') {
              const cur = prefs.folderProfiles[id];
              const [kind, ref] = (profile ?? '').split(':');
              const preset = kind === 'preset' ? prefs.handPresets.find((p) => p.id === ref) : undefined;
              const next: FolderProfile | null = kind === 'subject' ? subjectProfile(ref) : preset ? presetProfile(preset) : null;
              if ((next?.refId ?? null) !== (cur?.refId ?? null) || (next?.source ?? null) !== (cur?.source ?? null)) {
                setPrefs((p) => {
                  const fp = { ...p.folderProfiles };
                  if (next) fp[id] = next;
                  else delete fp[id];
                  return { folderProfiles: fp };
                });
              }
            }
            setPrompt(null);
          }}
        />
      )}
      {prompt?.kind === 'delete-folder' && (
        <Dialog
          title="Ordner löschen"
          onClose={() => setPrompt(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPrompt(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  const parent = folderById.get(prompt.id)?.parentId ?? null;
                  await deleteFolder(prompt.id);
                  setPrompt(null);
                  navigate(routes.dashboard(parent ? `ordner:${parent}` : 'alle'));
                }}
              >
                Ordner löschen
              </button>
            </>
          }
        >
          <p>
            Der Ordner „{prompt.name}“ wird gelöscht. Dokumente und Unterordner darin bleiben erhalten und rücken eine Ebene nach oben.
          </p>
        </Dialog>
      )}
      {prompt?.kind === 'empty-trash' && (
        <Dialog
          title="Papierkorb leeren"
          onClose={() => setPrompt(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPrompt(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await emptyTrash();
                  setPrompt(null);
                }}
              >
                Endgültig löschen
              </button>
            </>
          }
        >
          <p>
            {trashCount} {trashCount === 1 ? 'Dokument wird' : 'Dokumente werden'} endgültig gelöscht – auch aus deinem Konto, falls synchronisiert.
          </p>
        </Dialog>
      )}
      {prompt?.kind === 'purge-selected' && (
        <Dialog
          title="Endgültig löschen?"
          onClose={() => setPrompt(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPrompt(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  for (const id of prompt.ids) await purgeDoc(id);
                  setSelected(new Set());
                  setPrompt(null);
                }}
              >
                Endgültig löschen
              </button>
            </>
          }
        >
          <p>{prompt.ids.length === 1 ? 'Das Dokument wird' : `${prompt.ids.length} Dokumente werden`} endgültig gelöscht. Das lässt sich nicht rückgängig machen.</p>
        </Dialog>
      )}
      {prompt?.kind === 'versions' && (
        <VersionsDialog
          docId={prompt.doc.id}
          onClose={() => setPrompt(null)}
          onRestore={(v) => {
            markRestore(prompt.doc.id);
            void updateDoc(prompt.doc.id, { text: v.body, settings: migrateSettings(v.settings), sample: false, ...(v.title ? { title: v.title, titleLocked: true } : {}) });
            setPrompt(null);
            setToast({ text: 'Ältere Fassung wiederhergestellt. Der vorherige Stand bleibt im Verlauf erhalten.' });
          }}
        />
      )}
      {toast && (
        <div className={`toast${selecting ? ' above-bar' : ''}`} role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Rückgängig
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Höchstens eine aktive Empfehlung unter den Arbeitsaktionen (Abschnitte 05 und 10). */
function DashRecommendation({ hasOwn, hasProfile }: { hasOwn: boolean; hasProfile: boolean }) {
  const auth = useAuth();
  const guide = useInstallGuide();
  const [gone, setGone] = useState(false);
  const installable = isIos() && !isStandalone() && !isHosted;
  const accountable = auth.status === 'signed-out' && (hasOwn || hasProfile);
  const candidates: RecoId[] = [...(installable ? (['install'] as const) : []), ...(accountable ? (['account'] as const) : [])];
  const key = candidates.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const id = useMemo(() => (key ? pickRecommendation(candidates) : null), [key]);
  if (!id || gone) return guide.sheet;
  const done = (f: () => void) => () => {
    f();
    setGone(true);
  };
  const actions = (primary: ReactNode) => (
    <div className="dash-reco-actions">
      {primary}
      <button type="button" className="btn btn-ghost btn-small" onClick={done(snoozeRecommendations)} data-action="reco-later">
        Später
      </button>
      <button type="button" className="btn btn-ghost btn-small" onClick={done(() => neverRecommend(id))} data-action="reco-never">
        Nicht mehr anzeigen
      </button>
    </div>
  );
  return (
    <aside className="dash-reco" data-reco={id} aria-label="Empfehlung">
      {id === 'install' ? (
        <>
          <AppIcon size={40} />
          <div className="dash-reco-text">
            <strong>Scriptavelle mit einem Tipp öffnen</strong>
            <span>Direkt vom Home-Bildschirm starten.</span>
          </div>
          {actions(
            <button type="button" className="btn btn-secondary btn-small" onClick={guide.open} data-action="install-guide">
              So geht’s
            </button>,
          )}
        </>
      ) : (
        <>
          <span className="dash-reco-icon" aria-hidden>
            <svg viewBox="0 0 24 24" width="24" height="24">
              <path d="M7 18.5h10.2a4.3 4.3 0 00.6-8.56A6 6 0 006.3 9.2 4.7 4.7 0 007 18.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
          </span>
          <div className="dash-reco-text">
            <strong>{hasProfile ? 'Deinen Stil auf allen Geräten nutzen?' : 'Auf einem zweiten Gerät weiterschreiben?'}</strong>
            <span>Mit einem kostenlosen Konto – auch ohne E-Mail-Adresse – synchronisierst du Dokumente, eigene Handschriften und Schreibprofile.</span>
          </div>
          {actions(
            <>
              <button type="button" className="btn btn-primary btn-small" onClick={() => goToAccount('registrieren')} data-action="reco-register">
                {hasProfile ? 'Kostenloses Konto erstellen' : 'Synchronisierung einrichten'}
              </button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => goToAccount('anmelden')}>
                Anmelden
              </button>
            </>,
          )}
        </>
      )}
      <button type="button" className="icon-btn dash-reco-close" aria-label="Empfehlung schließen" onClick={done(closeRecommendation)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {guide.sheet}
    </aside>
  );
}

/** Erster Start als Web-App ohne lokale Dokumente: Safari und Web-App haben getrennte Speicher (Abschnitt 06). */
function SafariMoveCard({ onImport }: { onImport: () => void }) {
  const auth = useAuth();
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem('scriptavelle.safariMove.closed') === '1';
    } catch {
      return false;
    }
  });
  if (closed) return null;
  return (
    <aside className="dash-reco safari-move" aria-label="Aus Safari übernehmen">
      <AppIcon size={40} />
      <div className="dash-reco-text">
        <strong>Schon in Safari gearbeitet?</strong>
        <span>
          Die Web-App hat einen eigenen Speicher. Hol deine Dokumente {auth.status === 'disabled' ? 'mit einer Sicherung' : 'mit deinem Konto oder einer Sicherung'} hierher.
        </span>
      </div>
      <div className="dash-reco-actions">
        {auth.status === 'signed-out' && (
          <button type="button" className="btn btn-secondary btn-small" onClick={() => goToAccount('anmelden')} data-action="safari-login">
            Anmelden
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-small" onClick={onImport} data-action="safari-import">
          Sicherung importieren
        </button>
      </div>
      <button
        type="button"
        className="icon-btn dash-reco-close"
        aria-label="Hinweis schließen"
        onClick={() => {
          try {
            sessionStorage.setItem('scriptavelle.safariMove.closed', '1');
          } catch {
            /* egal */
          }
          setClosed(true);
        }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
}
