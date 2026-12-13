import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { lazyPage } from "../lazyPage";
import { countVisibleWords } from "../engine/wordcount";
import { findChatter, optimizeFormatting, removeLines, type ChatterLine } from "../engine/tidy";
// Export (pdf-lib, fflate), Vorlagen-Scan und Handschrift-Editor erst bei Bedarf laden
const ExportDialog = lazyPage(() => import("../components/ExportDialogs").then((m) => m?.ExportDialog));
const GoodnotesSheet = lazyPage(() => import("../components/ExportDialogs").then((m) => m?.GoodnotesSheet));
const HandwritingCreator = lazyPage(() => import("../components/HandwritingCreator").then((m) => m?.HandwritingCreator));
const TemplateWizard = lazyPage(() => import("../components/TemplateWizard").then((m) => m?.TemplateWizard));
const exporters = () => import("../export/exporters");
const HAND_HINT_KEY = "scriptavelle.handAccountHint.v1";
const raster = () => import("../export/raster");
import { FontBrowser, type FontBrowserLayout } from "../components/FontBrowser";
import {
  DetectedList,
  FormulaDialog,
  insertAtCursor,
  mathAt,
  MathToolbar,
  SystemDialog,
} from "../components/MathTools";
import { Preview, type Selection } from "../components/Preview";
import { fontSelectPatch, SettingsPanel } from "../components/SettingsPanel";
import type { GlyphFont } from "../engine/hb";
import { layoutDocument } from "../engine/layout";
import { hasBold, normalizeText, stripBold } from "../engine/parse";
import { markUsed } from "../start";
import {
  buildGnFile,
  effectiveGnFormat,
  getLastGnFormat,
  gnFormatLabel,
  readyText,
} from "../export/goodnotes";
import { convertClipboard } from "../engine/paste";
import type { DocumentLayout, Settings } from "../engine/types";
import { canShareFiles, downloadFile, shareFile } from "../export/deliver";
import {
  builtinEntries,
  listCustomFonts,
  loadFont,
  type FontEntry,
} from "../fonts/manager";
import { DEFAULT_FONT_ID, FALLBACK_FONT_ID } from "../fonts/registry";
import { drawPage } from "../render/canvas";
import { buildSvg } from "../render/svg";
import { isHosted } from "../platform";
import { noteFontUsed, setPrefs, usePrefs } from "../data/prefs";
import { allFolders, folderExportFormat, getDoc, nextAutoTitle, subscribeDocs, updateDoc, type DocRecord } from "../data/docs";
import { effectiveProfile, isSheetProfile, sheetProfile, type FolderExportFormat } from "../data/folderProfiles";
import { migrateSettings } from "../engine/settings";
import { FONTS_CHANGED } from "../fonts/manager";
import { useAuth } from "../backend/auth";
import { goToAccount } from "../data/authReturn";
import { TRY_PAGES_KEY } from "../data/updateIntro";
import { SyncBadge } from "../components/SyncBadge";
import { AccountButton } from "../components/AccountButton";
import { VersionsDialog } from "../components/VersionsDialog";
import { Dialog, Segmented } from "../components/ui";
import { navigate, routes } from "../router";
import { BrandMark } from "../components/Brand";

type Mode = "wide" | "medium" | "narrow";
type View = "text" | "preview";
type Modal =
  | { kind: "export" }
  | { kind: "goodnotes"; pages?: "list" }
  | {
      kind: "formula";
      tex: string;
      display: boolean;
      range: [number, number] | null;
    }
  | { kind: "system" }
  | { kind: "creator"; editId?: string }
  | { kind: "template" }
  | { kind: "versions" }
  | null;

/** Querformat mit genug Breite → Seitenleiste, sonst Bottom Sheet. */
function useFontLayout(): FontBrowserLayout {
  const get = (): FontBrowserLayout =>
    window.innerWidth >= 900 && window.innerWidth > window.innerHeight
      ? "side"
      : "sheet";
  const [l, setL] = useState<FontBrowserLayout>(get);
  useEffect(() => {
    const on = () => setL(get());
    window.addEventListener("resize", on);
    window.addEventListener("orientationchange", on);
    return () => {
      window.removeEventListener("resize", on);
      window.removeEventListener("orientationchange", on);
    };
  }, []);
  return l;
}

function useMode(): Mode {
  const get = (): Mode =>
    window.innerWidth >= 1280
      ? "wide"
      : window.innerWidth >= 900
        ? "medium"
        : "narrow";
  const [mode, setMode] = useState<Mode>(get);
  useEffect(() => {
    const on = () => setMode(get());
    window.addEventListener("resize", on);
    window.addEventListener("orientationchange", on);
    return () => {
      window.removeEventListener("resize", on);
      window.removeEventListener("orientationchange", on);
    };
  }, []);
  return mode;
}

function baseNameFor(title: string): string {
  return (
    (title || "Scriptavelle")
      .replace(/[\\/:*?"<>|]+/g, " ")
      .trim()
      .slice(0, 60) || "Scriptavelle"
  );
}

type SaveStatus = "idle" | "saving" | "saved" | "memory" | "error";

const PANELS_KEY = "scriptavelle.editorPanels";
function readPanels(): { text: boolean; style: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}");
    return { text: v.text !== false, style: v.style !== false };
  } catch {
    return { text: true, style: true };
  }
}

const PanelIcon = ({ side }: { side: "left" | "right" }) => (
  <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden>
    <rect
      x="3.5"
      y="4.5"
      width="17"
      height="15"
      rx="2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
    />
    <path
      d={side === "left" ? "M9.5 4.5v15" : "M14.5 4.5v15"}
      stroke="currentColor"
      strokeWidth="1.9"
    />
  </svg>
);

export function Editor({ doc }: { doc: DocRecord }) {
  const mode = useMode();
  // Startentscheidung: wer den Editor einmal geöffnet hat, startet künftig in der Übersicht
  useEffect(markUsed, []);
  const [panels, setPanelsState] = useState(readPanels);
  const [focusMode, setFocusMode] = useState(false);
  const setPanels = (patch: Partial<{ text: boolean; style: boolean }>) =>
    setPanelsState((p) => {
      const n = { ...p, ...patch };
      localStorage.setItem(PANELS_KEY, JSON.stringify(n));
      return n;
    });
  const auth = useAuth();
  const [text, setText] = useState(doc.text);
  const [isSample, setIsSample] = useState(doc.sample);
  const [settings, setSettings] = useState<Settings>(doc.settings);
  const [currentPage, setCurrentPage] = useState(doc.currentPage);
  const [view, setView] = useState<View>(() =>
    sessionStorage.getItem("scriptavelle.view") === "preview"
      ? "preview"
      : "text",
  );
  const [title, setTitle] = useState(doc.title);
  const [titleLocked, setTitleLocked] = useState(doc.titleLocked);
  const [editingTitle, setEditingTitle] = useState(false);
  const [sideTab, setSideTab] = useState<"text" | "style">("text");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const fontLayout = useFontLayout();
  const [fontOpen, setFontOpen] = useState(
    () => sessionStorage.getItem("scriptavelle.fontOpen") === "1",
  );
  const [fontInset, setFontInset] = useState(0);
  useEffect(() => {
    sessionStorage.setItem("scriptavelle.fontOpen", fontOpen ? "1" : "0");
  }, [fontOpen]);
  const [zoom, setZoom] = useState<"width" | "page">("width");
  const [fonts, setFonts] = useState<FontEntry[]>(builtinEntries());
  const [main, setMain] = useState<{
    font: GlyphFont;
    id: string;
    weight: number;
  } | null>(null);
  const [fallback, setFallback] = useState<GlyphFont | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SaveStatus>("idle");
  const [modal, setModal] = useState<Modal>(null);
  const [selecting, setSelecting] = useState<null | "export" | "goodnotes">(
    null,
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  // „Für Goodnotes teilen“: zuletzt gewähltes Format, vorbereitete Datei, zweiter Tipp
  // Bevorzugtes Exportformat des Fachs (2.3) als Startwert, sonst das zuletzt gewählte Format
  const [lastGn, setLastGn] = useState(() => folderExportFormat(doc.folderId) ?? getLastGnFormat());
  const [gnBusy, setGnBusy] = useState(false);
  // Fachvorgabe aus diesem Blatt (2.3, §14): Ordner des Dokuments und Dialogzustand
  const docFolder = useMemo(() => (doc.folderId ? allFolders().find((f) => f.id === doc.folderId && !f.deletedAt) : undefined), [doc.folderId]);
  const [subjectSave, setSubjectSave] = useState<FolderExportFormat | null>(null);
  const closeSubject = useCallback(() => setSubjectSave(null), []);
  // Konto-Hinweis nach der ersten eigenen Handschrift (2.3, §15): höchstens einmal je Gerät,
  // nur ohne Konto und nur, wenn Konten verfügbar sind. „Später“ wird respektiert.
  const [handHint, setHandHint] = useState(false);
  const offerAccountForHand = (): boolean => {
    if (auth.status !== "signed-out") return false;
    try {
      if (localStorage.getItem(HAND_HINT_KEY)) return false;
      localStorage.setItem(HAND_HINT_KEY, "shown");
    } catch {
      return false;
    }
    setHandHint(true);
    return true;
  };
  const [gnProgress, setGnProgress] = useState<string | null>(null);
  const gnRun = useRef<AbortController | null>(null);
  // Verlassen des Editors bricht eine laufende Erstellung ab (kein verspäteter Teilen-Dialog)
  useEffect(() => () => gnRun.current?.abort(), []);
  const [shareReady, setShareReady] = useState<File | null>(null);
  const prepared = useRef<{ layout: unknown; format: string; page: number; file: File } | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Eigene Schriften laden
  const refreshFonts = useCallback(async (selectId?: string) => {
    const custom = await listCustomFonts();
    setFonts([...builtinEntries(), ...custom]);
    if (selectId) setSettings((s) => ({ ...s, fontId: selectId }));
    else
      setSettings((s) =>
        (s.fontId.startsWith("eigene:") || s.fontId.startsWith("hand:")) &&
        !custom.some((c) => c.id === s.fontId)
          ? { ...s, fontId: DEFAULT_FONT_ID }
          : s,
      );
  }, []);
  useEffect(() => {
    refreshFonts();
    // Handschriften, die die Synchronisierung geholt hat
    const onChange = () => void refreshFonts();
    window.addEventListener(FONTS_CHANGED, onChange);
    return () => window.removeEventListener(FONTS_CHANGED, onChange);
  }, [refreshFonts]);

  // Ersatzschrift für Sonderzeichen
  useEffect(() => {
    loadFont(FALLBACK_FONT_ID).then(setFallback, () => setFallback(null));
  }, []);

  // Gewählte Schrift laden (mit Strichstärke)
  const fontFallback = useRef(false);
  useEffect(() => {
    let alive = true;
    const id = settings.fontId;
    const weight = settings.strokeWeight;
    loadFont(id, weight)
      .then((f) => {
        if (!alive) return;
        setMain({ font: f, id, weight });
        // Nach dem Rückfall auf die Standardschrift bleibt der Hinweis stehen (sonst wäre er sofort weg)
        if (fontFallback.current) fontFallback.current = false;
        else setFontError(null);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setFontError(e.message);
        if (id !== DEFAULT_FONT_ID) {
          fontFallback.current = true;
          setSettings((s) => ({ ...s, fontId: DEFAULT_FONT_ID }));
        }
      });
    return () => {
      alive = false;
    };
  }, [settings.fontId, settings.strokeWeight]);

  // Schriftprofil inkl. persönlicher Feinabstimmung (Größe/Wortabstand pro Schrift)
  const prefs = usePrefs();
  const tweak = main ? prefs.fontTweaks[main.id] : undefined;
  const profile = useMemo(() => {
    const p = fonts.find((f) => f.id === main?.id)?.profile;
    if (!p || !tweak) return p;
    return {
      ...p,
      sizeAdjust: (p.sizeAdjust * tweak.size) / 100,
      wordSpacing: (p.wordSpacing * tweak.wordSpacing) / 100,
    };
  }, [fonts, main, tweak]);
  useEffect(() => {
    if (main?.id) noteFontUsed(main.id);
  }, [main?.id]);

  // Layout: gemeinsame Grundlage für Vorschau und alle Exporte
  const deferredText = useDeferredValue(text);
  const deferredSettings = useDeferredValue(settings);
  const layout = useMemo<DocumentLayout | null>(() => {
    if (!main || !profile || !fallback) return null;
    return layoutDocument(deferredText, deferredSettings, {
      main: main.font,
      profile,
      fallback,
    });
  }, [deferredText, deferredSettings, main, profile, fallback]);
  const busy =
    deferredText !== text ||
    deferredSettings !== settings ||
    (main != null &&
      (main.id !== settings.fontId || main.weight !== settings.strokeWeight));

  /** Immer mit dem aktuellen Stand rechnen (nicht mit der verzögerten Vorschau). */
  const getLayout = useCallback((): DocumentLayout | null => {
    if (!main || !profile || !fallback) return null;
    if (layout && deferredText === text && deferredSettings === settings)
      return layout;
    return layoutDocument(text, settings, {
      main: main.font,
      profile,
      fallback,
    });
  }, [
    main,
    profile,
    fallback,
    layout,
    deferredText,
    deferredSettings,
    text,
    settings,
  ]);

  // „Ausprobieren“ aus der Update-Vorstellung: Goodnotes-Dialog mit „Seiten auswählen“
  const tryPages = useRef<boolean | null>(null);
  useEffect(() => {
    if (tryPages.current === null) {
      try {
        tryPages.current = sessionStorage.getItem(TRY_PAGES_KEY) === doc.id;
        if (tryPages.current) sessionStorage.removeItem(TRY_PAGES_KEY);
      } catch {
        tryPages.current = false;
      }
    }
    // erst öffnen, wenn die Seitenzahl feststeht
    if (!tryPages.current || !layout) return;
    tryPages.current = false;
    setModal({ kind: "goodnotes", pages: "list" });
  }, [doc.id, layout]);

  // Automatisch speichern (lokal, Synchronisierung übernimmt src/sync)
  const first = useRef(true);
  const skipSave = useRef(false);
  const latest = useRef({
    text,
    isSample,
    settings,
    currentPage,
    title,
    titleLocked,
  });
  latest.current = {
    text,
    isSample,
    settings,
    currentPage,
    title,
    titleLocked,
  };

  // Neuere Fassung aus der Cloud (anderes Gerät) übernehmen, solange hier nichts ungespeichert ist
  const knownVersion = useRef(doc.remoteVersion);
  useEffect(
    () =>
      subscribeDocs(() => {
        const d = getDoc(doc.id);
        if (
          !d ||
          d.remoteVersion === null ||
          d.remoteVersion === knownVersion.current
        )
          return;
        knownVersion.current = d.remoteVersion;
        const v = latest.current;
        if (
          d.dirty ||
          (d.text === v.text &&
            JSON.stringify(d.settings) === JSON.stringify(v.settings) &&
            d.title === v.title)
        )
          return;
        skipSave.current = true;
        setText(d.text);
        setSettings(d.settings);
        setTitle(d.title);
        setTitleLocked(d.titleLocked);
        setIsSample(false);
        setNotice(
          "Dieses Dokument wurde auf einem anderen Gerät geändert – die neue Fassung ist geladen.",
        );
      }),
    [doc.id],
  );
  const flush = useCallback(async () => {
    const v = latest.current;
    const ok = await updateDoc(doc.id, {
      text: v.text,
      sample: v.isSample,
      settings: v.settings,
      currentPage: v.currentPage,
      ...(v.titleLocked ? { title: v.title, titleLocked: true } : {}),
    });
    setSaved(ok ? "saved" : "memory");
  }, [doc.id]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setSaved("saving");
    const t = window.setTimeout(() => {
      flush().catch(() => setSaved("error"));
    }, 450);
    return () => window.clearTimeout(t);
  }, [text, isSample, settings, title, titleLocked, flush]);
  // Seitenwechsel ohne „geändert“-Zeitstempel merken
  useEffect(() => {
    updateDoc(doc.id, { currentPage }, { touch: false });
  }, [currentPage, doc.id]);
  useEffect(() => {
    const onHide = () => {
      if (saved === "saving") flush();
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [saved, flush]);
  useEffect(() => () => void flush(), [flush]);
  /** Rettung, wenn der Gerätespeicher versagt: den Text als Datei sichern. */
  const rescueText = useCallback(async () => {
    const v = latest.current;
    const name = `${(v.title || "Dokument").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 60)}.md`;
    const file = new File([v.text], name, { type: "text/markdown" });
    let r = canShareFiles(file) ? await shareFile(file) : await downloadFile(file);
    if (r.kind === "needs-tap") r = await downloadFile(file);
    if (r.kind === "error") setNotice(r.message);
    else if (r.kind !== "cancelled") setNotice("Text gesichert. Du kannst ihn später über „Importieren“ wieder öffnen.");
  }, []);
  useEffect(() => {
    sessionStorage.setItem("scriptavelle.view", view);
  }, [view]);
  // Vorschaubild für die Bibliothek
  useEffect(() => {
    if (!layout) return;
    const t = window.setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        const w = 260;
        c.width = w;
        c.height = Math.round((w * layout.paper.height) / layout.paper.width);
        drawPage(c.getContext("2d")!, layout, 0, w / layout.paper.width, {
          background: "paper",
        });
        updateDoc(
          doc.id,
          {
            thumb: c.toDataURL("image/jpeg", 0.78),
            pageCount: layout.pages.length,
          },
          { touch: false },
        );
      } catch {
        /* ignorieren */
      }
    }, 2500);
    return () => window.clearTimeout(t);
  }, [layout, doc.id]);
  // Titel automatisch (2.3: Überschrift, Fach, ohne Aufgabenpräfixe – alte Dokumente behalten ihre Regel)
  useEffect(() => {
    if (!titleLocked) setTitle(nextAutoTitle(getDoc(doc.id) ?? doc, normalizeText(text)));
  }, [text, titleLocked, doc]);

  const patchSettings = useCallback(
    (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })),
    [],
  );
  const onPageChange = useCallback((p: number) => setCurrentPage(p), []);

  // ---------------- Text-Eingabe ----------------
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
  // Text bereinigen: nur nach Vorschau und bewusster Übernahme, mit Rückgängig.
  // Formatierung wird vorgeschlagen; Chat-Floskeln (Einleitung, Hilfsangebot) entfernt
  // nur, wer sie einzeln anhakt. Der Originaltext bleibt bis zur Übernahme unverändert.
  const [tidyPreview, setTidyPreview] = useState<{ source: string; chatter: ChatterLine[] } | null>(null);
  const [tidyDrop, setTidyDrop] = useState<number[]>([]);
  const [tidyUndo, setTidyUndo] = useState<string | null>(null);
  const tidyable = useMemo(() => optimizeFormatting(deferredText).changes.length > 0 || findChatter(deferredText).length > 0, [deferredText]);
  const tidyResult = useMemo(() => (tidyPreview ? optimizeFormatting(removeLines(tidyPreview.source, tidyDrop)) : null), [tidyPreview, tidyDrop]);
  const openTidy = () => {
    setTidyDrop([]);
    setTidyPreview({ source: text, chatter: findChatter(text) });
  };
  useEffect(() => {
    if (tidyUndo === null) return;
    const t = window.setTimeout(() => setTidyUndo(null), 15000);
    return () => window.clearTimeout(t);
  }, [tidyUndo]);
  const applyTidy = () => {
    if (!tidyPreview || !tidyResult) return;
    setTidyUndo(text);
    setText(tidyResult.text);
    setIsSample(false);
    setTidyPreview(null);
  };
  // Fettdruck mit einem Klick entfernen (mit Rückgängig)
  const [boldUndo, setBoldUndo] = useState<string | null>(null);
  const textHasBold = useMemo(() => hasBold(text), [text]);
  const removeBold = () => {
    const before = text;
    const after = stripBold(before);
    if (after === before) return;
    setText(after);
    setIsSample(false);
    setBoldUndo(before);
  };
  useEffect(() => {
    if (boldUndo === null) return;
    const t = window.setTimeout(() => setBoldUndo(null), 12000);
    return () => window.clearTimeout(t);
  }, [boldUndo]);
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const plain = e.clipboardData.getData("text/plain");
    const html = e.clipboardData.getData("text/html");
    if (!plain && !html) return;
    const converted = normalizeText(convertClipboard(plain, html));
    if (isSample) {
      e.preventDefault();
      replaceAll(converted);
      return;
    }
    if (converted !== normalizeText(plain)) {
      e.preventDefault();
      insertAtCursor(e.currentTarget, converted);
    }
  };
  const pasteFromClipboard = async () => {
    try {
      let plain = "";
      let html = "";
      if (typeof navigator.clipboard?.read === "function") {
        try {
          const items = await navigator.clipboard.read();
          for (const it of items) {
            if (it.types.includes("text/html"))
              html = await (await it.getType("text/html")).text();
            if (it.types.includes("text/plain"))
              plain = await (await it.getType("text/plain")).text();
          }
        } catch {
          plain = await navigator.clipboard.readText();
        }
      } else plain = await navigator.clipboard.readText();
      const t = convertClipboard(plain, html);
      if (t) replaceAll(t);
    } catch {
      textRef.current?.focus();
      textRef.current?.select();
    }
  };

  // ---------------- Formeln ----------------
  const openFormulaEditor = () => {
    const el = textRef.current;
    if (el) {
      const m = mathAt(el.value, el.selectionStart);
      if (m) {
        const inner = el.value.slice(
          m.start + m.open.length,
          m.end - m.close.length,
        );
        setModal({
          kind: "formula",
          tex: inner.trim(),
          display: m.open === "\\[" || m.open === "$$",
          range: [m.start, m.end],
        });
        return;
      }
      const sel = el.value.slice(el.selectionStart, el.selectionEnd);
      if (sel.trim()) {
        setModal({
          kind: "formula",
          tex: sel.trim(),
          display: false,
          range: [el.selectionStart, el.selectionEnd],
        });
        return;
      }
    }
    setModal({ kind: "formula", tex: "", display: true, range: null });
  };
  const insertFormula = (
    tex: string,
    display: boolean,
    range: [number, number] | null,
  ) => {
    const el = textRef.current;
    setModal(null);
    if (!el) return;
    if (isSample) {
      replaceAll(display ? `\\[${tex}\\]` : `\\(${tex}\\)`);
      return;
    }
    if (range) el.setSelectionRange(range[0], range[1]);
    else {
      // nicht mitten in eine bestehende Formel einfügen
      const inside = mathAt(el.value, el.selectionStart);
      if (inside) el.setSelectionRange(inside.end, inside.end);
    }
    const before = el.value.slice(0, el.selectionStart);
    const block = display
      ? `${before && !before.endsWith("\n") ? "\n" : ""}\\[${tex}\\]\n`
      : `\\(${tex}\\)`;
    requestAnimationFrame(() => insertAtCursor(el, block));
  };
  const toggleDetected = (src: string, asMath: boolean) =>
    setSettings((s) => ({
      ...s,
      mathIgnore: asMath
        ? s.mathIgnore.filter((x) => x !== src)
        : [...new Set([...s.mathIgnore, src])],
    }));

  // ---------------- Bereichsauswahl ----------------
  const startSelect = (from: "export" | "goodnotes") => {
    setModal(null);
    setSelecting(from);
    if (mode === "narrow") {
      setView("preview");
      setDrawerOpen(false);
    }
  };
  const finishSelect = () => {
    const from = selecting;
    setSelecting(null);
    if (from) setModal({ kind: from });
  };

  // ---------------- Schnell-PDF ----------------
  const baseName = useMemo(() => baseNameFor(title), [title]);
  const quickPdf = async () => {
    const l = getLayout();
    if (!l || quickBusy) return;
    setQuickBusy(true);
    try {
      const { makePdf } = await exporters();
      const file = await makePdf(
        l,
        l.pages.map((_, i) => i),
        baseName,
      );
      const r = await downloadFile(file);
      (window as unknown as { __lastExport?: File }).__lastExport = file;
      if (r.kind === "error") setNotice(r.message);
      else if (r.kind === "downloaded" || r.kind === "saved")
        setNotice(
          `${file.name} · ${l.pages.length} ${l.pages.length === 1 ? "Seite" : "Seiten"} gespeichert`,
        );
    } catch (e) {
      setNotice(`PDF konnte nicht erstellt werden: ${(e as Error).message}`);
    } finally {
      setQuickBusy(false);
    }
  };

  const gnFormat = effectiveGnFormat(lastGn, layout?.pages.length ?? 1);
  // Vorbereitete Dateien nach Text-, Schrift- oder Papieränderung verwerfen
  useEffect(() => {
    if (prepared.current && prepared.current.layout !== layout) {
      prepared.current = null;
      setShareReady(null);
    }
  }, [layout]);
  const deliverGn = async (file: File) => {
    if (!canShareFiles(file)) {
      const r = await downloadFile(file);
      if (r.kind === "error") setNotice(r.message);
      else if (r.kind !== "cancelled")
        setNotice(
          `${file.name} gespeichert. Öffne die Datei in Goodnotes über „Importieren“ oder aus der Dateien-App.`,
        );
      return;
    }
    const r = await shareFile(file);
    if (r.kind === "needs-tap") setShareReady(file);
    else if (r.kind === "error") setNotice(r.message);
    else setShareReady(null); // geteilt oder abgebrochen: im Dokument bleiben, kein Fehler
  };
  const shareGoodnotes = async () => {
    const l = getLayout();
    if (!l || gnBusy) return;
    const prep = prepared.current;
    if (prep && prep.layout === l && prep.format === gnFormat && prep.page === currentPage) {
      await deliverGn(prep.file);
      return;
    }
    setGnBusy(true);
    const ac = new AbortController();
    gnRun.current = ac;
    try {
      const file = await buildGnFile(l, gnFormat, currentPage, baseName, {
        signal: ac.signal,
        onProgress: (done, total) => setGnProgress(total > 1 && done < total ? `Seite ${done + 1} von ${total} …` : null),
      });
      if (ac.signal.aborted) return;
      if (getLayout() !== l) {
        // Während der Erstellung geändert: alte Datei nicht mehr teilen
        setNotice("Das Blatt wurde während der Erstellung geändert. Tippe erneut auf „Für Goodnotes teilen“.");
        return;
      }
      prepared.current = { layout: l, format: gnFormat, page: currentPage, file };
      (window as unknown as { __lastExport?: File }).__lastExport = file;
      await deliverGn(file);
    } catch (e) {
      if (ac.signal.aborted || (e as Error).name === "AbortError") return;
      const msg = (e as Error).message ?? "";
      setNotice(e instanceof RangeError || /memory|allocation/i.test(msg) ? "Zu wenig Arbeitsspeicher für dieses Dokument. Wähle über den Pfeil einzelne Seiten aus." : `Die Datei konnte nicht erstellt werden: ${msg}`);
    } finally {
      if (gnRun.current === ac) gnRun.current = null;
      setGnBusy(false);
      setGnProgress(null);
    }
  };

  // Test-/Diagnose-Schnittstelle (nur lesend): Vergleich Vorschau ↔ Export.
  useEffect(() => {
    (window as unknown as { __schreibblatt?: unknown }).__schreibblatt = {
      layout,
      settings,
      patch: patchSettings,
      renderPage: (
        i: number,
        widthPx: number,
        background: "paper" | "white" | "transparent" = "paper",
      ) => {
        if (!layout) return null;
        const c = document.createElement("canvas");
        c.width = widthPx;
        c.height = Math.round(
          (widthPx * layout.paper.height) / layout.paper.width,
        );
        drawPage(c.getContext("2d")!, layout, i, widthPx / layout.paper.width, {
          background,
        });
        return c.toDataURL("image/png");
      },
      exportPdf: async (pages?: number[]) => {
        const l = getLayout();
        if (!l) return null;
        const { makePdf } = await exporters();
        const f = await makePdf(l, pages ?? l.pages.map((_, i) => i), baseName);
        return new Uint8Array(await f.arrayBuffer());
      },
      exportImage: async (
        pages: number[],
        opts: {
          kind: "png" | "jpg";
          dpi: number;
          background: "paper" | "white" | "transparent";
          area: "page" | "crop";
          quality?: number;
        },
      ) => {
        const l = getLayout();
        if (!l) return null;
        const { makeImages } = await exporters();
        const f = await makeImages(l, pages, baseName, opts);
        return {
          name: f.name,
          type: f.type,
          bytes: new Uint8Array(await f.arrayBuffer()),
        };
      },
      templatePage: async (page: number, k: number) => {
        const { drawTemplatePage } = await import("../handwriting/template");
        const c = document.createElement("canvas");
        c.width = Math.round(210 * k);
        c.height = Math.round(297 * k);
        drawTemplatePage(c.getContext("2d")!, page, k);
        return c;
      },
      exportSvg: (page: number) => {
        const l = getLayout();
        return l ? buildSvg(l, page, { background: "paper" }) : null;
      },
      pngInfo: async (page: number, dpi: number) => {
        const l = getLayout();
        if (!l) return null;
        const { renderPng } = await raster();
        const r = await renderPng(l, page, {
          dpi,
          background: "transparent",
          area: "page",
        });
        return { width: r.width, height: r.height, size: r.blob.size };
      },
    };
  }, [layout, settings, getLayout, baseName, patchSettings]);

  const pageCount = layout?.pages.length ?? 0;
  const showText =
    mode === "narrow"
      ? view === "text"
      : mode === "wide" || sideTab === "text" || focusMode;
  // mittlere Breite: Textbereich weicht der Schrift-Seitenleiste, damit die Vorschau groß bleibt
  const fontSideMedium =
    mode === "medium" &&
    fontOpen &&
    fontLayout === "side" &&
    !focusMode &&
    !selecting;
  const leftOpen =
    mode !== "narrow" && (panels.text || focusMode) && !fontSideMedium;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && focusMode && !modal) setFocusMode(false);
      // ⌘/Strg + Umschalt + F schaltet den Fokusmodus um
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setFocusMode((f) => !f);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode, modal]);
  const fontVisible =
    fontOpen &&
    !focusMode &&
    !selecting &&
    (fontLayout === "side" || mode !== "narrow" || view === "preview");
  const rightOpen =
    mode === "wide" &&
    panels.style &&
    !focusMode &&
    !(fontVisible && fontLayout === "side");
  const openFonts = () => {
    setDrawerOpen(false);
    if (mode === "narrow") setView("preview");
    setFontOpen(true);
  };
  const showPreview = mode !== "narrow" || view === "preview";
  const showSideSettings =
    mode === "wide" || (mode === "medium" && sideTab === "style");
  const drawerVisible =
    mode === "narrow" && view === "preview" && drawerOpen && !selecting;
  const detected = layout?.detected ?? [];

  const closeFonts = useCallback(() => setFontOpen(false), []);
  const settingsPanel = (
    <SettingsPanel
      settings={settings}
      fonts={fonts}
      onChange={patchSettings}
      onOpenFonts={openFonts}
      detectedCount={detected.length}
      scope={
        <div className="scope-note" data-scope>
          <p className="hint">Änderungen hier gelten nur für dieses Blatt.</p>
          {docFolder && (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setSubjectSave(gnFormat === "doc" ? "doc" : "native")} data-action="save-subject">
              Als Vorgabe für „{docFolder.name}“ speichern
            </button>
          )}
        </div>
      }
    />
  );

  // nur sichtbare Wörter (ohne #, **, Tabellenstriche und Trennzeilen)
  const words = useMemo(() => countVisibleWords(text), [text]);
  const previewFonts = useMemo(
    () => ({ main: main?.font ?? null, fallback, profile }),
    [main, fallback, profile],
  );

  const textPanel = (
    <div className="text-panel" hidden={!showText}>
      {isSample && (
        <div className="sample-banner" role="note">
          <p>
            <strong>Beispieltext.</strong> Füge einfach deinen eigenen Text ein
            – auch komplette ChatGPT-Antworten mit Formeln. Er ersetzt das
            Beispiel vollständig.
          </p>
          <div className="sample-actions">
            {!isHosted && (
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={pasteFromClipboard}
              >
                Aus Zwischenablage einfügen
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => replaceAll("")}
            >
              Leeren
            </button>
          </div>
        </div>
      )}
      <MathToolbar
        textRef={textRef}
        onEditFormula={openFormulaEditor}
        onSystem={() => setModal({ kind: "system" })}
      />
      <label htmlFor="text" className="visually-hidden">
        Dein Text
      </label>
      <textarea
        id="text"
        ref={textRef}
        className={`text-input${isSample ? " is-sample" : ""}`}
        value={text}
        spellCheck
        lang="de"
        placeholder={
          "Text hier einfügen …\n\n# Überschrift\nAbsatz mit Formel \\(x^2\\) …\n1. Aufgabe"
        }
        onChange={(e) => {
          setText(e.target.value);
          setIsSample(false);
          setBoldUndo(null);
        }}
        onPaste={onPaste}
        onFocus={(e) => {
          if (isSample) {
            const el = e.currentTarget;
            window.setTimeout(() => el.select(), 0);
          }
        }}
      />
      {settings.mathAuto && (
        <DetectedList
          detected={detected}
          ignored={settings.mathIgnore}
          onToggle={toggleDetected}
        />
      )}
      <div className="text-footer">
        <span>
          {words} {words === 1 ? "Wort" : "Wörter"} · {pageCount}{" "}
          {pageCount === 1 ? "Seite" : "Seiten"}
        </span>
        {boldUndo !== null ? (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              setText(boldUndo);
              setBoldUndo(null);
            }}
          >
            Fettdruck wiederherstellen
          </button>
        ) : textHasBold ? (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={removeBold}
            title="Entfernt **…**, __…__ und <b> im ganzen Text. Überschriften und Tabellenköpfe bleiben hervorgehoben."
            data-action="remove-bold"
          >
            Fettdruck entfernen
          </button>
        ) : null}
        {tidyUndo !== null ? (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              setText(tidyUndo);
              setTidyUndo(null);
            }}
            data-action="tidy-undo"
          >
            Bereinigung rückgängig
          </button>
        ) : tidyable ? (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={openTidy}
            title="Vereinheitlicht Aufzählungen, Überschriften, Tabellen und Leerzeilen. Einleitungen und Hilfsangebote aus Chat-Antworten kannst du gezielt entfernen. Alles lokal, mit Vorschau."
            data-action="tidy"
          >
            Text bereinigen
          </button>
        ) : null}
        <span className="hint">
          # Überschrift · **fett** · 1. Aufgabe · \(x^2\)
        </span>
      </div>
    </div>
  );

  const localSave =
    saved === "error"
      ? ({ label: "Speichern fehlgeschlagen", tone: "error" } as const)
      : saved === "memory"
        ? ({
            label: "Nur in dieser Sitzung gespeichert",
            tone: "warn",
          } as const)
        : null;
  return (
    <div
      className={`app mode-${mode}${focusMode ? " focus-mode" : ""}${!leftOpen && mode !== "narrow" ? " text-hidden" : ""}`}
    >
      <header className="topbar">
        <button
          type="button"
          className="btn btn-ghost back-btn"
          onClick={() => navigate(routes.dashboard())}
          aria-label="Zur Bibliothek"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <BrandMark size={22} />
        </button>
        {editingTitle ? (
          <input
            className="title-input"
            autoFocus
            defaultValue={title}
            maxLength={80}
            aria-label="Titel des Dokuments"
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v && v !== title) {
                setTitle(v);
                setTitleLocked(true);
              }
              setEditingTitle(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setEditingTitle(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="doc-title"
            onClick={() => setEditingTitle(true)}
            title="Titel ändern"
          >
            {title}
          </button>
        )}
        {mode === "narrow" && (
          <div
            className="segmented view-switch"
            role="tablist"
            aria-label="Ansicht"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === "text"}
              className={view === "text" ? "active" : ""}
              onClick={() => setView("text")}
            >
              Text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "preview"}
              className={view === "preview" ? "active" : ""}
              onClick={() => setView("preview")}
            >
              Vorschau
            </button>
          </div>
        )}
        <div className="topbar-spacer" />
        {auth.status === "signed-in" && (
          <button
            type="button"
            className="btn btn-ghost icon-only"
            onClick={() => setModal({ kind: "versions" })}
            title="Versionsverlauf"
            aria-label="Versionsverlauf"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden>
              <path
                d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4.5H8M12 7.5V12l3 2"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        {mode !== "narrow" && !focusMode && (
          <>
            <button
              type="button"
              className={`btn btn-ghost icon-only${panels.text ? "" : " off"}`}
              onClick={() => setPanels({ text: !panels.text })}
              aria-pressed={panels.text}
              aria-label={
                panels.text
                  ? "Textbereich ausblenden"
                  : "Textbereich einblenden"
              }
              title={
                panels.text
                  ? "Textbereich ausblenden"
                  : "Textbereich einblenden"
              }
            >
              <PanelIcon side="left" />
            </button>
            {mode === "wide" && (
              <button
                type="button"
                className={`btn btn-ghost icon-only${panels.style ? "" : " off"}`}
                onClick={() => setPanels({ style: !panels.style })}
                aria-pressed={panels.style}
                aria-label={
                  panels.style
                    ? "Schrift & Papier ausblenden"
                    : "Schrift & Papier einblenden"
                }
                title={
                  panels.style
                    ? "Schrift & Papier ausblenden"
                    : "Schrift & Papier einblenden"
                }
              >
                <PanelIcon side="right" />
              </button>
            )}
          </>
        )}
        {mode !== "narrow" && (
          <button
            type="button"
            className={`btn btn-ghost btn-small focus-btn${focusMode ? " active" : ""}`}
            onClick={() => setFocusMode((f) => !f)}
            aria-pressed={focusMode}
            title="Fokusmodus: nur Text und Blatt (Esc beendet)"
          >
            {focusMode ? "Fokus beenden" : "Fokus"}
          </button>
        )}
        <SyncBadge
          compact={mode === "narrow"}
          local={localSave}
          saveState={saved}
        />
        <button
          type="button"
          className={`btn btn-secondary font-btn${fontVisible ? " active" : ""}`}
          onClick={() => (fontVisible ? setFontOpen(false) : openFonts())}
          aria-pressed={fontVisible}
          aria-label={`Schrift wählen – aktuell ${fonts.find((f) => f.id === settings.fontId)?.name ?? ""}`}
          title="Schrift wählen"
        >
          <span className="font-btn-icon" aria-hidden>
            Ab
          </span>
          <span className="font-btn-name">
            {fonts.find((f) => f.id === settings.fontId)?.name ?? "Schrift"}
          </span>
        </button>
        {mode === "narrow" && (
          <button
            type="button"
            className={`btn btn-secondary style-btn${drawerVisible ? " active" : ""}`}
            onClick={() => {
              setView("preview");
              setDrawerOpen((o) => (view === "preview" ? !o : true));
            }}
            aria-expanded={drawerVisible}
          >
            Aa <span className="label-long">Stil</span>
          </button>
        )}
        {showPreview && mode !== "narrow" && (
          <button
            type="button"
            className="btn btn-ghost zoom-btn"
            onClick={() => setZoom((z) => (z === "width" ? "page" : "width"))}
          >
            {zoom === "width" ? "Ganze Seite" : "Seitenbreite"}
          </button>
        )}
        <div className="gn-split" role="group" aria-label="Goodnotes">
          <button
            type="button"
            className="btn btn-primary gn-main"
            onClick={() => void shareGoodnotes()}
            disabled={!layout || gnBusy}
            data-action="goodnotes-share"
            aria-label={`Für Goodnotes teilen (${gnFormatLabel(gnFormat)})`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
              <path
                d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="gn-label">
              {gnBusy ? (gnProgress ?? "Wird vorbereitet …") : (
                <>
                  <span className="label-long">Für </span>Goodnotes<span className="label-long"> teilen</span>
                </>
              )}
            </span>
          </button>
          <button
            type="button"
            className="btn btn-primary gn-format"
            onClick={() => setModal({ kind: "goodnotes" })}
            disabled={!layout}
            aria-label={`Format für Goodnotes wählen – aktuell ${gnFormatLabel(gnFormat)}`}
            title="Format wählen"
          >
            <span className="gn-format-name">{gnFormatLabel(gnFormat)}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden>
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          className="btn btn-secondary export-btn"
          onClick={() => setModal({ kind: "export" })}
          disabled={!layout}
        >
          Export<span className="label-long"> …</span>
        </button>
        {mode !== "narrow" && (
          <button
            type="button"
            className="btn btn-ghost btn-pdf"
            onClick={quickPdf}
            disabled={!layout || quickBusy}
            aria-label="PDF herunterladen"
            title="PDF herunterladen"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
              <path
                d="M12 3v12m0 0l-5-5m5 5l5-5M4 19h16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {quickBusy ? "Wird erstellt …" : "PDF"}
          </button>
        )}
        <AccountButton guestCta="icon" />
      </header>

      <main className="workspace">
        {leftOpen && (
          <aside className="side">
            {mode === "medium" && !focusMode && (
              <div
                className="segmented side-tabs"
                role="tablist"
                aria-label="Bereich"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "text"}
                  className={sideTab === "text" ? "active" : ""}
                  onClick={() => setSideTab("text")}
                >
                  Text
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "style"}
                  className={sideTab === "style" ? "active" : ""}
                  onClick={() => setSideTab("style")}
                >
                  Schrift &amp; Papier
                </button>
              </div>
            )}
            {textPanel}
            {mode === "medium" && showSideSettings && !focusMode && (
              <div className="side-scroll">{settingsPanel}</div>
            )}
          </aside>
        )}
        {mode === "narrow" && textPanel}

        <section className="stage" hidden={!showPreview} aria-label="Vorschau">
          <Preview
            layout={layout}
            currentPage={currentPage}
            onPageChange={onPageChange}
            visible={showPreview}
            restoreKey={`${mode}|${view}`}
            zoom={mode === "narrow" ? "width" : zoom}
            bottomInset={
              drawerVisible
                ? Math.round(window.innerHeight * 0.48)
                : fontVisible && fontLayout === "sheet"
                  ? fontInset
                  : 0
            }
            busy={busy}
            selecting={!!selecting}
            selection={selection}
            onSelection={setSelection}
            onSelectDone={finishSelect}
          />
          {drawerVisible && (
            <div
              className="drawer"
              role="dialog"
              aria-label="Schrift und Papier"
            >
              <div className="drawer-head">
                <strong>Schrift &amp; Papier</strong>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setDrawerOpen(false)}
                >
                  Fertig
                </button>
              </div>
              <div className="drawer-body">{settingsPanel}</div>
            </div>
          )}
        </section>

        {rightOpen && (
          <aside className="side side-right">{settingsPanel}</aside>
        )}
        {fontVisible && (
          <FontBrowser
            layout={fontLayout}
            fonts={fonts}
            settings={settings}
            docText={text}
            onSelect={(id) => patchSettings(fontSelectPatch(settings, id))}
            onClose={closeFonts}
            onFontsChanged={refreshFonts}
            onCreateHandwriting={(editId) =>
              setModal({ kind: "creator", editId })
            }
            onScanTemplate={() => setModal({ kind: "template" })}
            onInset={setFontInset}
          />
        )}
      </main>

      <Suspense fallback={null}>
        {modal?.kind === "export" && (
          <ExportDialog
            getLayout={getLayout}
            currentPage={currentPage}
            pageCount={pageCount}
            baseName={baseName}
            selection={selection}
            settings={settings}
            onSettings={patchSettings}
            onStartSelect={() => startSelect("export")}
            onClose={() => setModal(null)}
          />
        )}
        {modal?.kind === "goodnotes" && (
          <GoodnotesSheet
            getLayout={getLayout}
            currentPage={currentPage}
            pageCount={pageCount}
            baseName={baseName}
            selection={selection}
            onStartSelect={() => startSelect("goodnotes")}
            initialPages={modal.pages}
            onClose={() => {
              setLastGn(getLastGnFormat());
              setModal(null);
            }}
          />
        )}
        {modal?.kind === "formula" && (
          <FormulaDialog
            initial={modal.tex}
            display={modal.display}
            replacing={!!modal.range}
            settings={settings}
            fonts={previewFonts}
            onClose={() => setModal(null)}
            onInsert={(tex, display) =>
              insertFormula(tex, display, modal.range)
            }
          />
        )}
        {modal?.kind === "system" && (
          <SystemDialog
            settings={settings}
            fonts={previewFonts}
            onClose={() => setModal(null)}
            onInsert={(tex) => insertFormula(tex, true, null)}
          />
        )}
        {modal?.kind === "template" && (
          <TemplateWizard
            settings={settings}
            fallback={fallback}
            onClose={() => setModal(null)}
            onSaved={async (id, persisted) => {
              setModal(null);
              await refreshFonts(id);
              if (persisted && offerAccountForHand()) return;
              setNotice(
                persisted
                  ? "Deine eingescannte Handschrift ist gespeichert und ausgewählt."
                  : "Deine Handschrift gilt nur bis zum Neuladen (dauerhaftes Speichern ist hier nicht möglich).",
              );
            }}
          />
        )}
        {modal?.kind === "creator" && (
          <HandwritingCreator
            editId={modal.editId}
            settings={settings}
            fallback={fallback}
            onClose={() => setModal(null)}
            onSaved={async (id, persisted) => {
              setModal(null);
              await refreshFonts(id);
              if (persisted && offerAccountForHand()) return;
              setNotice(
                persisted
                  ? "Deine Handschrift ist gespeichert und ausgewählt."
                  : "Deine Handschrift gilt nur bis zum Neuladen (diese Ansicht erlaubt kein dauerhaftes Speichern).",
              );
            }}
          />
        )}
      </Suspense>

      {modal?.kind === "versions" && (
        <VersionsDialog
          docId={doc.id}
          onClose={() => setModal(null)}
          onRestore={(v) => {
            setText(v.body);
            setSettings(migrateSettings(v.settings));
            setIsSample(false);
            if (v.title) {
              setTitle(v.title);
              setTitleLocked(true);
            }
            setNotice(
              "Ältere Fassung wiederhergestellt. Der vorherige Stand bleibt im Verlauf erhalten.",
            );
          }}
        />
      )}

      {subjectSave && docFolder && (
        <Dialog
          title={`Vorgabe für „${docFolder.name}“`}
          onClose={closeSubject}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setSubjectSave(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-action="save-subject-apply"
                data-autofocus
                onClick={() => {
                  const fmt = subjectSave;
                  setPrefs((p) => ({ folderProfiles: { ...p.folderProfiles, [docFolder.id]: sheetProfile(docFolder.name, settings, fmt) } }));
                  setSubjectSave(null);
                  setNotice(`Gespeichert: Neue Blätter in „${docFolder.name}“ starten mit dieser Darstellung. Dieses Blatt bleibt, wie es ist.`);
                }}
              >
                Für das Fach speichern
              </button>
            </>
          }
        >
          <p>
            Neue Blätter im Ordner „{docFolder.name}“ übernehmen Handschrift, Papier, Schriftgröße, Tintenfarbe, Zeilenabstand, Schreibstil und Seitenränder dieses Blatts.
          </p>
          {(() => {
            const cur = effectiveProfile(docFolder.id, prefs, (id) => allFolders().find((f) => f.id === id)?.parentId);
            return cur && cur.folderId === docFolder.id ? (
              <p className="hint">Ersetzt die bisherige Vorgabe {isSheetProfile(cur.profile) ? "aus einem Blatt" : `„${cur.profile.label}“`}.</p>
            ) : null;
          })()}
          <Segmented
            label="Bevorzugter Export"
            value={subjectSave}
            onChange={(v) => setSubjectSave(v)}
            options={[
              { value: "native", label: "Radierbar (.goodnotes)" },
              { value: "doc", label: "PDF" },
            ]}
          />
          <p className="hint">Dieses Blatt und vorhandene Dokumente bleiben unverändert. Was du direkt im Blatt änderst, hat immer Vorrang.</p>
        </Dialog>
      )}
      {tidyPreview && tidyResult && (
        <Dialog
          title="Text bereinigen"
          onClose={() => setTidyPreview(null)}
          className="tidy-dialog"
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setTidyPreview(null)}>
                Abbrechen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={applyTidy}
                data-action="tidy-apply"
                data-autofocus
                disabled={tidyResult.text === tidyPreview.source}
              >
                Übernehmen
              </button>
            </>
          }
        >
          {tidyPreview.chatter.length > 0 && (
            <fieldset className="tidy-chatter">
              <legend>Diese Sätze klingen nach Chat-Antwort. Entfernen?</legend>
              {tidyPreview.chatter.map((c) => {
                const on = tidyDrop.includes(c.line);
                return (
                  <label key={c.line} className={`tidy-chatter-item${on ? " on" : ""}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(e) => setTidyDrop((d) => (e.target.checked ? [...d, c.line] : d.filter((x) => x !== c.line)))}
                      data-chatter={c.where}
                    />
                    <span>
                      <span className="tidy-chatter-where">{c.where === "start" ? "Einleitung" : "Schluss"}</span>
                      <span className="tidy-chatter-text">{c.text}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
          {tidyResult.changes.length > 0 && (
            <>
              <p>Formatierung – deine Wörter bleiben gleich:</p>
              <ul className="tidy-changes">
                {tidyResult.changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </>
          )}
          <p className="field-label">Vorschau</p>
          <pre className="tidy-preview" tabIndex={0} aria-label="Vorschau des bereinigten Textes" data-tidy-preview>
            {tidyResult.text}
          </pre>
          <p className="hint">Nichts wird ohne „Übernehmen“ geändert. Danach kannst du es mit „Bereinigung rückgängig“ zurücknehmen. Alles passiert auf diesem Gerät.</p>
        </Dialog>
      )}
      {(saved === "error" || saved === "memory") && (
        <div className="toast toast-error save-rescue" role="alert" data-rescue>
          <span>
            {saved === "error"
              ? "Speichern fehlgeschlagen. Lass das Dokument geöffnet und versuche es erneut."
              : "Dieser Browser speichert gerade nur bis zum Schließen. Sichere deinen Text, bevor du das Dokument schließt."}
          </span>
          {saved === "error" && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => {
                setSaved("saving");
                flush().catch(() => setSaved("error"));
              }}
              data-action="save-retry"
            >
              Erneut versuchen
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => void rescueText()}
            data-action="save-rescue"
          >
            Text sichern
          </button>
        </div>
      )}
      {fontError || (layout?.mathErrors.length && !notice) ? (
        <div
          className={`toast${fontError ? " toast-error" : ""}`}
          role={fontError ? "alert" : "status"}
        >
          <span>
            {fontError || `Formel nicht lesbar: ${layout!.mathErrors[0]}`}
          </span>
          {fontError && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => setFontError(null)}
            >
              OK
            </button>
          )}
        </div>
      ) : null}
      {shareReady && (
        <div className="toast share-ready" role="status">
          <span>{readyText(shareReady)}</span>
          <button type="button" className="btn btn-primary btn-small" onClick={() => void deliverGn(shareReady)}>
            Jetzt teilen
          </button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Schließen" onClick={() => setShareReady(null)}>
            ×
          </button>
        </div>
      )}
      {handHint && (
        <div className="toast hand-account-hint" role="status" data-hand-hint>
          <span>Deine Handschrift ist auf diesem Gerät gespeichert. Mit einem kostenlosen Konto kannst du sie auch auf deinen anderen Geräten nutzen.</span>
          <span className="hand-account-actions">
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => {
                setHandHint(false);
                void flush().then(() => goToAccount("registrieren"));
              }}
            >
              Kostenloses Konto erstellen
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setHandHint(false)}>
              Später
            </button>
          </span>
        </div>
      )}
      {notice && !fontError && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            aria-label="Schließen"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
