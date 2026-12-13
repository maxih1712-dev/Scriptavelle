// Bausteine der Bibliothek: Menü, Vorschaubild, Ordner-Dialog, Namensdialog.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { FOLDER_COLORS, FOLDER_ICONS, wouldCycle, type DocRecord, type FolderColor, type FolderIcon, type FolderRecord } from '../data/docs';
import { docThumb } from '../render/docThumb';
import { FOLDER_COLOR_HEX, FOLDER_COLOR_LABEL, FOLDER_ICON_LABEL, FolderGlyph } from './FolderIcon';
import { Dialog } from './ui';
import { isSheetProfile, SUBJECT_PROFILES, type FolderProfile } from '../data/folderProfiles';
import type { HandPreset } from '../data/prefs';

export function Menu({
  label,
  children,
  icon,
  open: openProp,
  onOpenChange,
}: {
  label: string;
  children: (close: () => void) => ReactNode;
  icon?: ReactNode;
  /** von außen gesteuert (z. B. langes Drücken auf eine Karte) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === 'function' ? v(open) : v;
    setOpenState(next);
    onOpenChange?.(next);
  };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  // im sichtbaren Bereich halten: bei Platzmangel links ausrichten bzw. nach oben öffnen
  const [flip, setFlip] = useState<{ x: boolean; v: '' | 'up' | 'down' }>({ x: false, v: '' });
  useLayoutEffect(() => {
    if (!open) return setFlip({ x: false, v: '' });
    const m = ref.current?.querySelector<HTMLElement>('.menu');
    if (!m) return;
    const r = m.getBoundingClientRect();
    const vh = window.visualViewport?.height ?? window.innerHeight;
    setFlip({ x: r.left < 8, v: r.top < 8 ? 'down' : r.bottom > vh - 8 ? 'up' : '' });
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => (e.stopPropagation(), setOpen((o) => !o))}>
        {icon ?? (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <circle cx="5" cy="12" r="1.8" fill="currentColor" />
            <circle cx="12" cy="12" r="1.8" fill="currentColor" />
            <circle cx="19" cy="12" r="1.8" fill="currentColor" />
          </svg>
        )}
      </button>
      {open && (
        <div className={`menu${flip.x ? ' flip-x' : ''}${flip.v ? ` ${flip.v}` : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Echte Vorschau der ersten Seite; fehlt sie, wird sie beim Sichtbarwerden berechnet. */
export function DocThumb({ doc, small }: { doc: DocRecord; small?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const shown = doc.thumb ?? url;
  useEffect(() => {
    if (doc.thumb) return;
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const go = () => docThumb(doc).then((u) => alive && u && setUrl(u));
    if (typeof IntersectionObserver === 'undefined') {
      go();
      return () => {
        alive = false;
      };
    }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        go();
      }
    });
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [doc]);
  return (
    <span className={`doc-thumb${small ? ' small' : ''}`} ref={ref}>
      {shown ? <img src={shown} alt="" loading="lazy" draggable={false} /> : <span className="doc-thumb-empty thumb-loading" />}
    </span>
  );
}

/** Ordner als eingerückte Liste in Baumreihenfolge (für Auswahllisten). */
export function folderOptions(folders: FolderRecord[], exclude?: string): { id: string; label: string; depth: number }[] {
  const kids = new Map<string | null, FolderRecord[]>();
  const ids = new Set(folders.map((f) => f.id));
  for (const f of folders) {
    const p = f.parentId && ids.has(f.parentId) ? f.parentId : null;
    kids.set(p, [...(kids.get(p) ?? []), f]);
  }
  const out: { id: string; label: string; depth: number }[] = [];
  const walk = (p: string | null, depth: number) => {
    for (const f of kids.get(p) ?? []) {
      if (exclude && (f.id === exclude || wouldCycle(exclude, f.id))) continue;
      out.push({ id: f.id, label: `${' '.repeat(depth)}${f.name}`, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export interface FolderDraft {
  name: string;
  color: FolderColor;
  icon: FolderIcon;
  parentId: string | null;
  /** Schreibprofil für neue Blätter: '' = keins, 'subject:<id>', 'preset:<id>' oder 'keep' (unverändert) */
  profile?: string;
}

/** Wert der Profil-Auswahl für ein gespeichertes Profil. */
export function profileChoice(p: FolderProfile | null | undefined, presets: readonly HandPreset[]): string {
  if (!p) return '';
  if (isSheetProfile(p)) return 'keep';
  if (p.source === 'subject') return `subject:${p.refId}`;
  return presets.some((x) => x.id === p.refId) ? `preset:${p.refId}` : 'keep';
}

export function FolderDialog({
  title,
  initial,
  folders,
  editingId,
  onClose,
  onSave,
  presets = [],
  currentProfile = null,
  inheritedLabel,
}: {
  title: string;
  initial: FolderDraft;
  folders: FolderRecord[];
  editingId?: string;
  presets?: readonly HandPreset[];
  currentProfile?: FolderProfile | null;
  /** Profil, das ohne eigene Wahl vom übergeordneten Ordner gilt */
  inheritedLabel?: string;
  onClose: () => void;
  onSave: (d: FolderDraft) => void;
}) {
  const [d, setD] = useState(initial);
  const opts = folderOptions(folders, editingId);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form="folder-form" className="btn btn-primary" disabled={!d.name.trim()}>
            Speichern
          </button>
        </>
      }
    >
      <form
        id="folder-form"
        className="folder-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (d.name.trim()) onSave({ ...d, name: d.name.trim().slice(0, 80) });
        }}
      >
        <div className="folder-preview" style={{ '--fc': FOLDER_COLOR_HEX[d.color] } as React.CSSProperties}>
          <span className="folder-badge">
            <FolderGlyph icon={d.icon} size={26} />
          </span>
          <input className="text-field" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="z. B. Biologie" maxLength={80} aria-label="Name" data-autofocus autoFocus />
        </div>
        <fieldset className="swatches">
          <legend>Farbe</legend>
          {FOLDER_COLORS.map((c) => (
            <label key={c} className="fswatch" title={FOLDER_COLOR_LABEL[c]} style={{ '--fc': FOLDER_COLOR_HEX[c] } as React.CSSProperties}>
              <input type="radio" name="folder-color" checked={d.color === c} onChange={() => setD({ ...d, color: c })} aria-label={FOLDER_COLOR_LABEL[c]} />
              <span aria-hidden />
            </label>
          ))}
        </fieldset>
        <fieldset className="icon-pick">
          <legend>Symbol</legend>
          {FOLDER_ICONS.map((ic) => (
            <label key={ic} className="icon-opt" title={FOLDER_ICON_LABEL[ic]}>
              <input type="radio" name="folder-icon" checked={d.icon === ic} onChange={() => setD({ ...d, icon: ic })} aria-label={FOLDER_ICON_LABEL[ic]} />
              <span>
                <FolderGlyph icon={ic} />
              </span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>Schreibprofil für neue Blätter</span>
          <select className="select" value={d.profile ?? ''} onChange={(e) => setD({ ...d, profile: e.target.value })} data-field="folder-profile">
            <option value="">{inheritedLabel ? `Wie übergeordneter Ordner (${inheritedLabel})` : 'Kein Fachprofil – persönlicher Standard'}</option>
            {currentProfile && d.profile === 'keep' && <option value="keep">{isSheetProfile(currentProfile) ? `${currentProfile.label} (aus einem Blatt übernommen)` : `${currentProfile.label} (gelöscht – zuletzt gespeicherte Werte)`}</option>}
            <optgroup label="Fachvorlagen">
              {SUBJECT_PROFILES.map((sp) => (
                <option key={sp.id} value={`subject:${sp.id}`}>
                  {sp.label} – {sp.hint}
                </option>
              ))}
            </optgroup>
            {presets.length > 0 && (
              <optgroup label="Meine Schreibprofile">
                {presets.map((p) => (
                  <option key={p.id} value={`preset:${p.id}`}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <span className="hint">Gilt nur für neue Blätter in diesem Ordner. Vorhandene Dokumente bleiben, wie sie sind.</span>
        </label>
        <label className="field">
          <span>Liegt in</span>
          <select className="select" value={d.parentId ?? ''} onChange={(e) => setD({ ...d, parentId: e.target.value || null })}>
            <option value="">Oberste Ebene</option>
            {opts.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </form>
    </Dialog>
  );
}

export function NameDialog({ title, initial, placeholder, onClose, onSave }: { title: string; initial: string; placeholder?: string; onClose: () => void; onSave: (name: string) => void }) {
  const [v, setV] = useState(initial);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" form="name-form" className="btn btn-primary" disabled={!v.trim()}>
            Speichern
          </button>
        </>
      }
    >
      <form
        id="name-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) onSave(v.trim().slice(0, 80));
        }}
      >
        <input className="text-field" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} maxLength={80} aria-label="Name" data-autofocus autoFocus />
      </form>
    </Dialog>
  );
}
