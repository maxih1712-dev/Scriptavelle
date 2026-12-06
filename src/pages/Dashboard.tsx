import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { Dialog } from '../components/ui';
import { openNewDoc } from '../data/actions';
import {
  createDoc,
  createFolder,
  deleteFolder,
  duplicateDoc,
  emptyTrash,
  purgeDoc,
  restoreDoc,
  trashDoc,
  updateDoc,
  updateFolder,
  useLibrary,
  type DocRecord,
} from '../data/docs';
import { setPrefs, usePrefs } from '../data/prefs';
import { DEFAULT_SETTINGS, PAPER_PRESETS, STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';
import { BUILTIN_FONTS } from '../fonts/registry';
import { navigate, routes } from '../router';
import { AccountButton } from '../components/AccountButton';
import { SyncBadge } from '../components/SyncBadge';

const paper = (id: string): Partial<Settings> => ({ ...PAPER_PRESETS.find((p) => p.id === id)!.values, paperPreset: id });

const STARTERS: { id: string; label: string; hint: string; text: string; settings: Partial<Settings> }[] = [
  { id: 'blank', label: 'Leeres Blatt', hint: 'Liniert, 8 mm', text: '', settings: paper('liniert8') },
  {
    id: 'mathe',
    label: 'Mathe-Hausaufgabe',
    hint: 'Kariert, Formeln',
    text: '# Mathe\n\n**Aufgabe 1** – \n\n',
    settings: { ...paper('kariert5'), ...STYLE_PRESETS.find((p) => p.id === 'math')!.values, stylePreset: 'math', handPreset: 'eigen' },
  },
  { id: 'cornell', label: 'Cornell-Notizen', hint: 'Stichworte und Zusammenfassung', text: '# Thema\n\n', settings: paper('cornell') },
  {
    id: 'vokabeln',
    label: 'Vokabeln',
    hint: 'Tabelle mit zwei Spalten',
    text: '# Vokabeln\n\n| Deutsch | Englisch |\n|---|---|\n| der Baum | the tree |\n| lernen | to learn |\n',
    settings: paper('liniert8'),
  },
  {
    id: 'graph',
    label: 'Funktionsgraph',
    hint: 'Koordinatensystem von Hand',
    text: '# Funktionen\n\n```graph\nx: -4 bis 4\nf(x) = 0,5x^2 - 2\n```\n',
    settings: paper('kariert5'),
  },
];

function greeting(): string {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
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

function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={(e) => (e.stopPropagation(), setOpen((o) => !o))}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <circle cx="5" cy="12" r="1.8" fill="currentColor" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
          <circle cx="19" cy="12" r="1.8" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="menu" onClick={(e) => e.stopPropagation()}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

type Prompt = { kind: 'rename-doc'; doc: DocRecord } | { kind: 'new-folder' } | { kind: 'rename-folder'; id: string; name: string } | { kind: 'delete-folder'; id: string; name: string } | { kind: 'empty-trash' } | null;

export function Dashboard({ view }: { view: string }) {
  const lib = useLibrary();
  const prefs = usePrefs();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'updated' | 'name' | 'created'>('updated');
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const layoutMode = prefs.dashboardView;

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const folderName = useMemo(() => new Map(lib.folders.map((f) => [f.id, f.name])), [lib.folders]);
  const isTrash = view === 'papierkorb';
  const isFav = view === 'favoriten';
  const folderId = view.startsWith('ordner:') ? view.slice(7) : null;
  const folder = folderId ? lib.folders.find((f) => f.id === folderId) : null;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = lib.docs.filter((d) => (isTrash ? !!d.deletedAt : !d.deletedAt));
    if (isFav) list = list.filter((d) => d.favorite);
    if (folderId) list = list.filter((d) => d.folderId === folderId);
    if (needle) list = list.filter((d) => d.title.toLowerCase().includes(needle) || d.text.toLowerCase().includes(needle));
    const by = [...list];
    if (sort === 'name') by.sort((a, b) => a.title.localeCompare(b.title, 'de'));
    else if (sort === 'created') by.sort((a, b) => b.createdAt - a.createdAt);
    else by.sort((a, b) => b.updatedAt - a.updatedAt);
    return by;
  }, [lib.docs, q, isTrash, isFav, folderId, sort]);

  const recent = useMemo(() => lib.docs.filter((d) => !d.deletedAt).slice(0, 4), [lib.docs]);
  const trashCount = lib.docs.filter((d) => d.deletedAt).length;
  const favFonts = prefs.favoriteFonts.map((id) => BUILTIN_FONTS.find((f) => f.id === id)).filter((f): f is (typeof BUILTIN_FONTS)[number] => !!f);

  const remove = async (d: DocRecord) => {
    await trashDoc(d.id);
    setToast({ text: `„${d.title}“ liegt im Papierkorb.`, undo: () => restoreDoc(d.id) });
  };

  const importFiles = async (files: FileList | null) => {
    if (!files) return;
    let n = 0;
    for (const f of [...files].slice(0, 20)) {
      if (f.size > 2_000_000) {
        setToast({ text: `${f.name} ist zu groß (max. 2 MB).` });
        continue;
      }
      const text = await f.text();
      if (/\.json$/i.test(f.name)) {
        try {
          const data = JSON.parse(text) as { docs?: Partial<DocRecord>[] };
          for (const d of (data.docs ?? []).slice(0, 500)) {
            if (typeof d.text !== 'string') continue;
            await createDoc({ text: d.text, title: typeof d.title === 'string' ? d.title : undefined, titleLocked: !!d.titleLocked, settings: d.settings, favorite: !!d.favorite });
            n++;
          }
        } catch {
          setToast({ text: `${f.name} ist keine gültige Scriptavelle-Sicherung.` });
        }
      } else {
        await createDoc({ text: text.replace(/\r\n?/g, '\n'), folderId });
        n++;
      }
    }
    if (n) setToast({ text: `${n} ${n === 1 ? 'Dokument' : 'Dokumente'} importiert.` });
    if (importRef.current) importRef.current.value = '';
  };

  const title = isTrash ? 'Papierkorb' : isFav ? 'Favoriten' : folder ? folder.name : 'Alle Dokumente';

  const card = (d: DocRecord) => (
    <article key={d.id} className={`doc-card${layoutMode === 'list' ? ' row' : ''}`}>
      <button type="button" className="doc-open" onClick={() => (isTrash ? undefined : navigate(routes.doc(d.id)))} disabled={isTrash} aria-label={`${d.title} öffnen`}>
        <span className="doc-thumb">{d.thumb ? <img src={d.thumb} alt="" loading="lazy" /> : <span className="doc-thumb-empty"><span>{d.text.slice(0, 160)}</span></span>}</span>
        <span className="doc-meta">
          <strong className="doc-name">{d.title}</strong>
          <span className="doc-sub">
            {isTrash && d.deletedAt ? `Gelöscht ${when(d.deletedAt)}` : when(d.updatedAt)}
            {d.folderId && folderName.get(d.folderId) && !folderId ? ` · ${folderName.get(d.folderId)}` : ''}
          </span>
        </span>
      </button>
      {!isTrash && (
        <button
          type="button"
          className={`icon-btn heart${d.favorite ? ' on' : ''}`}
          aria-pressed={d.favorite}
          aria-label={d.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
          onClick={() => updateDoc(d.id, { favorite: !d.favorite }, { touch: false })}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
          </svg>
        </button>
      )}
      <Menu label={`Aktionen für ${d.title}`}>
        {(close) =>
          isTrash ? (
            <>
              <button type="button" role="menuitem" onClick={() => (close(), restoreDoc(d.id))}>
                Wiederherstellen
              </button>
              <button type="button" role="menuitem" className="danger" onClick={() => (close(), purgeDoc(d.id))}>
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
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  close();
                  const c = await duplicateDoc(d.id);
                  if (c) setToast({ text: `„${c.title}“ erstellt.` });
                }}
              >
                Duplizieren
              </button>
              <label className="menu-select">
                <span>Verschieben nach</span>
                <select
                  value={d.folderId ?? ''}
                  onChange={(e) => {
                    close();
                    updateDoc(d.id, { folderId: e.target.value || null }, { touch: false });
                  }}
                >
                  <option value="">Kein Ordner</option>
                  {lib.folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" role="menuitem" className="danger" onClick={() => (close(), remove(d))}>
                In den Papierkorb
              </button>
            </>
          )
        }
      </Menu>
    </article>
  );

  const nav = (
    <nav className="dash-nav" aria-label="Bibliothek">
      {[
        { v: 'alle', label: 'Alle Dokumente', n: lib.docs.filter((d) => !d.deletedAt).length },
        { v: 'favoriten', label: 'Favoriten', n: lib.docs.filter((d) => !d.deletedAt && d.favorite).length },
      ].map((it) => (
        <button key={it.v} type="button" className={`nav-item${view === it.v ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard(it.v)), setNavOpen(false))}>
          <span>{it.label}</span>
          <span className="nav-count">{it.n}</span>
        </button>
      ))}
      <div className="nav-group">
        <span className="nav-label">Ordner</span>
        <button type="button" className="icon-btn small" aria-label="Neuer Ordner" title="Neuer Ordner" onClick={() => setPrompt({ kind: 'new-folder' })}>
          +
        </button>
      </div>
      {lib.folders.map((f) => (
        <div key={f.id} className={`nav-item folder${view === `ordner:${f.id}` ? ' active' : ''}`}>
          <button type="button" className="nav-folder" onClick={() => (navigate(routes.dashboard(`ordner:${f.id}`)), setNavOpen(false))}>
            <span>{f.name}</span>
            <span className="nav-count">{lib.docs.filter((d) => !d.deletedAt && d.folderId === f.id).length}</span>
          </button>
          <Menu label={`Ordner ${f.name}`}>
            {(close) => (
              <>
                <button type="button" role="menuitem" onClick={() => (close(), setPrompt({ kind: 'rename-folder', id: f.id, name: f.name }))}>
                  Umbenennen
                </button>
                <button type="button" role="menuitem" className="danger" onClick={() => (close(), setPrompt({ kind: 'delete-folder', id: f.id, name: f.name }))}>
                  Ordner löschen
                </button>
              </>
            )}
          </Menu>
        </div>
      ))}
      {!lib.folders.length && <span className="nav-hint">Noch keine Ordner</span>}
      <button type="button" className={`nav-item trash${isTrash ? ' active' : ''}`} onClick={() => (navigate(routes.dashboard('papierkorb')), setNavOpen(false))}>
        <span>Papierkorb</span>
        <span className="nav-count">{trashCount}</span>
      </button>
      <button type="button" className="nav-item" onClick={() => navigate(routes.settings())}>
        <span>Einstellungen</span>
      </button>
    </nav>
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
        <AccountButton />
      </header>
      <div className="dash-body">
        <aside className={`dash-side${navOpen ? ' open' : ''}`}>{nav}</aside>
        <main className="dash-main">
          {view === 'alle' && !q && (
            <section className="dash-hero">
              <h1>{greeting()}.</h1>
              <p className="lead">{BRAND.claim} Was schreibst du heute?</p>
              <div className="starter-row" role="list">
                {STARTERS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    role="listitem"
                    className={`starter${st.id === 'blank' ? ' primary' : ''}`}
                    onClick={() => openNewDoc({ text: st.text, settings: { ...DEFAULT_SETTINGS, ...st.settings } as Settings })}
                    data-starter={st.id}
                  >
                    <strong>{st.id === 'blank' ? '+ Neues Blatt' : st.label}</strong>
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
              {(favFonts.length > 0 || prefs.handPresets.length > 0) && (
                <div className="quick-row">
                  {favFonts.length > 0 && (
                    <div className="quick-group">
                      <span className="group-label">Lieblingsschriften</span>
                      <div className="chips wrap">
                        {favFonts.map((f) => (
                          <button key={f.id} type="button" className="chip" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, fontId: f.id } })}>
                            ♥ {f.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {prefs.handPresets.length > 0 && (
                    <div className="quick-group">
                      <span className="group-label">Meine Presets</span>
                      <div className="chips wrap">
                        {prefs.handPresets.map((p) => (
                          <button key={p.id} type="button" className="chip" onClick={() => openNewDoc({ settings: { ...DEFAULT_SETTINGS, ...p.values, handPreset: 'eigen' } as Settings })}>
                            {p.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {recent.length > 0 && (
                <div className="recent">
                  <span className="group-label">Zuletzt bearbeitet</span>
                  <div className="recent-row">
                    {recent.map((d) => (
                      <button key={d.id} type="button" className="recent-item" onClick={() => navigate(routes.doc(d.id))}>
                        <span className="doc-thumb small">{d.thumb ? <img src={d.thumb} alt="" /> : <span className="doc-thumb-empty" />}</span>
                        <span>
                          <strong>{d.title}</strong>
                          <span className="doc-sub">{when(d.updatedAt)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          <section className="dash-docs" aria-label={title}>
            <div className="dash-docs-head">
              <h2>{q ? `Suche: „${q}“` : title}</h2>
              <div className="dash-tools">
                {isTrash && trashCount > 0 && (
                  <button type="button" className="btn btn-ghost btn-small danger-text" onClick={() => setPrompt({ kind: 'empty-trash' })}>
                    Papierkorb leeren
                  </button>
                )}
                {!isTrash && (
                  <select className="select small" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sortieren">
                    <option value="updated">Zuletzt geändert</option>
                    <option value="name">Name</option>
                    <option value="created">Erstellt</option>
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
            {isTrash && <p className="hint">Dokumente im Papierkorb werden nach 30 Tagen endgültig gelöscht.</p>}
            {!lib.loaded ? (
              <p className="hint">Bibliothek wird geladen …</p>
            ) : shown.length ? (
              <div className={layoutMode === 'list' ? 'doc-list' : 'doc-grid'}>{shown.map(card)}</div>
            ) : (
              <div className="empty-state">
                <p>{q ? 'Nichts gefunden.' : isTrash ? 'Der Papierkorb ist leer.' : isFav ? 'Markiere Dokumente mit dem Herz, um sie hier zu sammeln.' : 'Hier ist noch nichts.'}</p>
                {!isTrash && !q && (
                  <button type="button" className="btn btn-primary" onClick={() => openNewDoc({ folderId })}>
                    Neues Dokument
                  </button>
                )}
              </div>
            )}
          </section>
          {!lib.persistent && lib.loaded && (
            <p className="note note-info">Diese Ansicht erlaubt kein dauerhaftes Speichern auf dem Gerät. Öffne {BRAND.product} direkt im Browser oder melde dich an, damit deine Dokumente erhalten bleiben.</p>
          )}
        </main>
      </div>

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
      {prompt?.kind === 'new-folder' && (
        <NameDialog
          title="Neuer Ordner"
          initial=""
          placeholder="z. B. Biologie"
          onClose={() => setPrompt(null)}
          onSave={async (name) => {
            const f = await createFolder(name);
            setPrompt(null);
            navigate(routes.dashboard(`ordner:${f.id}`));
          }}
        />
      )}
      {prompt?.kind === 'rename-folder' && (
        <NameDialog
          title="Ordner umbenennen"
          initial={prompt.name}
          onClose={() => setPrompt(null)}
          onSave={(name) => {
            updateFolder(prompt.id, { name });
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
                  await deleteFolder(prompt.id);
                  setPrompt(null);
                  navigate(routes.dashboard());
                }}
              >
                Ordner löschen
              </button>
            </>
          }
        >
          <p>Der Ordner „{prompt.name}“ wird gelöscht. Die Dokumente darin bleiben erhalten und erscheinen unter „Alle Dokumente“.</p>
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
          <p>{trashCount} {trashCount === 1 ? 'Dokument wird' : 'Dokumente werden'} endgültig gelöscht – auch aus deinem Konto, falls synchronisiert.</p>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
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

function NameDialog({ title, initial, placeholder, onClose, onSave }: { title: string; initial: string; placeholder?: string; onClose: () => void; onSave: (name: string) => void }) {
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
