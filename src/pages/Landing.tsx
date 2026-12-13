// Landingpage. Alle Handschrift-Beispiele werden live mit der echten Engine
// gezeichnet – keine vorgefertigten Bilder, keine erfundenen Bewertungen oder Zahlen.

import { Component, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { BRAND } from '../branding/brand';
import { AccountButton } from '../components/AccountButton';
import { BrandLogo } from '../components/Brand';
import { AppIcon, InstallPromoInline, useInstallGuide } from '../components/InstallGuide';
import { WritingSheet } from '../components/WritingSheet';
import { openNewDoc } from '../data/actions';
import { allDocs, initDocs, useLibrary } from '../data/docs';
import { STARTERS, paper } from '../data/starters';
import { DEFAULT_SETTINGS, STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';
import { navigate, routes } from '../router';
import { goToAccount } from '../data/authReturn';
import { useAuth } from '../backend/auth';
import { useHandRenderer, useNearViewport, type HandRenderer } from '../render/useHandRenderer';
import { SAMPLE_TEXT } from '../sample';

const PREVIEW_FONTS = [
  { id: 'mynerve', label: 'Natürlich' },
  { id: 'schulschrift', label: 'Schulschrift' },
  { id: 'fuellerschrift', label: 'Füller' },
  { id: 'druckschrift', label: 'Druckschrift' },
  { id: 'krakelig', label: 'Krakelig' },
];
const COMPARE = ['clean', 'everyday', 'quick', 'fountain', 'pencil'];
const COMPARE_TEXT = 'Die Würde des Menschen ist unantastbar.';

/** Zustand der Demo „Probier es aus“ – bestimmt, womit „Jetzt losschreiben“ startet. */
interface DemoState {
  text: string;
  fontId: string;
  style: string;
  /** Hat die Person Text, Schrift oder Stil bewusst verändert? */
  touched: boolean;
}
const DEMO_DEFAULT: DemoState = { text: 'Heute lerne ich für die Mathearbeit: x² − 5x + 6 = 0', fontId: 'mynerve', style: 'everyday', touched: false };

/** Einstellungen eines neuen Dokuments aus der Demo: gleiche Schrift, gleicher Stil, gleiche Variante wie die Vorschau. */
function demoSettings(demo: Pick<DemoState, 'fontId' | 'style'>): Settings {
  const values = STYLE_PRESETS.find((p) => p.id === demo.style)?.values ?? {};
  return { ...DEFAULT_SETTINGS, ...STARTERS[0].settings, ...values, stylePreset: demo.style, fontId: demo.fontId, seed: DEMO_SEED } as Settings;
}
const DEMO_SEED = 3;

let opening = false;
async function startWriting(demo?: DemoState) {
  if (opening) return; // doppeltes Antippen erzeugt kein zweites Dokument
  opening = true;
  try {
    await initDocs();
    if (demo?.touched) {
      // Eigene Eingabe übernehmen – auch bewusst geleert (dann leeres Blatt mit gewählter Schrift)
      return await openNewDoc({ text: demo.text.trim() ? demo.text : '', settings: demoSettings(demo) });
    }
    // Vorhandenes, noch unverändertes Beispiel wiederverwenden statt immer neue Kopien anzulegen
    const existing = allDocs().find((d) => d.sample && !d.deletedAt);
    if (existing) {
      navigate(routes.doc(existing.id));
      return existing;
    }
    return await openNewDoc({ text: SAMPLE_TEXT, title: 'Mein erstes Blatt', sample: true, settings: { ...DEFAULT_SETTINGS, ...STARTERS[0].settings } as Settings });
  } finally {
    window.setTimeout(() => (opening = false), 800);
  }
}

function Canvas({ draw, className, label }: { draw: (c: HTMLCanvasElement) => void; className?: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) draw(ref.current);
  });
  return <canvas ref={ref} className={className} role="img" aria-label={label} />;
}

function TryIt({ r, demo, onChange, onOpen }: { r: HandRenderer | null; demo: DemoState; onChange: (d: DemoState) => void; onOpen: () => void }) {
  const { text, fontId, style } = demo;
  const set = (p: Partial<DemoState>) => onChange({ ...demo, ...p, touched: true });
  const values = STYLE_PRESETS.find((p) => p.id === style)!.values;
  return (
    <div className="try">
      <label className="try-input">
        <span className="group-label">Dein Text</span>
        <textarea className="text-field textarea" value={text} maxLength={160} rows={3} onChange={(e) => set({ text: e.target.value })} />
      </label>
      <div className="try-options">
        <div className="chips wrap" role="radiogroup" aria-label="Handschrift">
          {PREVIEW_FONTS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={fontId === f.id} className={`chip${fontId === f.id ? ' active' : ''}`} onClick={() => set({ fontId: f.id })}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="chips wrap" role="radiogroup" aria-label="Schreibstil">
          {STYLE_PRESETS.filter((p) => p.id !== 'math').map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={style === p.id} className={`chip${style === p.id ? ' active' : ''}`} onClick={() => set({ style: p.id })}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="try-out paper-strip">
        {r ? <Canvas className="try-canvas" label={`Vorschau: ${text}`} draw={(c) => r.snippet(c, text || ' ', { ...values, fontId, seed: DEMO_SEED }, { maxScale: 2.2 })} /> : <div className="sheet-skeleton small" />}
      </div>
      <div className="try-actions">
        <button type="button" className="btn btn-primary" onClick={onOpen} data-action="demo-open">
          Im Editor öffnen
        </button>
        <span className="hint">{text.trim() ? 'Übernimmt deinen Text mit dieser Schrift und diesem Stil.' : 'Öffnet ein leeres Blatt mit dieser Schrift und diesem Stil.'}</span>
      </div>
    </div>
  );
}

function Compare({ r }: { r: HandRenderer | null }) {
  return (
    <div className="compare">
      {COMPARE.map((id) => {
        const p = STYLE_PRESETS.find((x) => x.id === id)!;
        return (
          <figure key={id} className="compare-item">
            <div className="paper-strip">{r ? <Canvas className="compare-canvas" label={`${p.label}: ${COMPARE_TEXT}`} draw={(c) => r.snippet(c, COMPARE_TEXT, { ...p.values, fontId: 'mynerve', seed: 11 })} /> : <div className="sheet-skeleton small" />}</div>
            <figcaption>
              <strong>{p.label}</strong> · {p.hint}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

const EXAMPLES: { title: string; text: string; settings: Partial<Settings> }[] = [
  {
    title: 'Mathe mit Graph',
    text: '# Quadratische Funktionen\n\n\\[f(x) = 0{,}5x^2 - 2\\]\n\n```graph\nx: -4 bis 4\ny: -3 bis 6\nf(x) = 0,5x^2 - 2\nN(2|0)\n```\n',
    settings: { ...paper('kariert5'), ...STYLE_PRESETS.find((p) => p.id === 'math')!.values, fontId: 'mynerve' },
  },
  {
    title: 'Cornell-Notizen',
    text: '# Französische Revolution\n\n**1789** Sturm auf die Bastille\n\nForderungen: Freiheit, Gleichheit, Brüderlichkeit\n\nEnde des Absolutismus in Frankreich\n',
    settings: { ...paper('cornell'), fontId: 'schulschrift', ...STYLE_PRESETS.find((p) => p.id === 'fountain')!.values },
  },
  {
    title: 'Vokabeln',
    text: '# Vocabulary – Unit 4\n\n| Deutsch | Englisch |\n|---|---|\n| die Umwelt | the environment |\n| nachhaltig | sustainable |\n| der Abfall | the waste |\n| verringern | to reduce |\n',
    settings: { ...paper('liniert8'), fontId: 'druckschrift', ...STYLE_PRESETS.find((p) => p.id === 'clean')!.values },
  },
];

function Examples({ r }: { r: HandRenderer | null }) {
  return (
    <div className="examples">
      {EXAMPLES.map((ex, i) => (
        <figure key={ex.title} className="example">
          <div className="example-sheet">{r ? <Canvas label={`Beispiel: ${ex.title}`} draw={(c) => r.page(c, ex.text, { ...ex.settings, format: 'A5', seed: 20 + i }, 300)} /> : <div className="sheet-skeleton" />}</div>
          <figcaption>{ex.title}</figcaption>
        </figure>
      ))}
    </div>
  );
}

const FEATURES: { title: string; text: string; icon: ReactNode }[] = [
  { title: 'Natürliche Handschrift', text: 'Jeder Buchstabe sitzt ein wenig anders – mit Variation pro Wort, Zeile und Absatz. Reproduzierbar über einen Zufallswert.', icon: '✎' },
  { title: 'Über 40 Handschriften', text: 'Von sauberer Schulschrift bis Marker-Notiz, mit Suche, Favoriten und Feinabstimmung pro Schrift.', icon: 'Aa' },
  { title: 'Mathe, wie von Hand', text: 'Brüche, Wurzeln, Integrale, Matrizen, griechische Buchstaben – und Funktionsgraphen oder Geometrie, gezeichnet wie mit Lineal und Zirkel.', icon: '∑' },
  { title: 'Jedes Papier', text: 'Liniert, kariert, gepunktet, Millimeter, Cornell oder blanko – A4 oder A5, mit Rand, Lochung und Seitenzahlen.', icon: '▤' },
  { title: 'Deine eigene Schrift', text: 'Zeichne Buchstaben mit dem Apple Pencil oder scanne eine ausgefüllte Vorlage ein. Bleibt privat.', icon: '✍' },
  { title: 'Export für Goodnotes', text: 'Mit Scriptavelle Ink kannst du in Goodnotes einzelne Buchstaben radieren. PDF, PNG und SVG stehen ebenfalls zur Auswahl.', icon: '⇪' },
  { title: 'Funktioniert offline', text: 'Als App auf den Home-Bildschirm legen und auch ohne Internet weiterschreiben. Deine Dokumente werden auf deinem Gerät gespeichert.', icon: '☁' },
  { title: 'Ohne Tracking', text: 'Keine Werbung, keine Analyse-Tools, keine fremden Schriftdienste. Deine Texte gehören dir.', icon: '◎' },
];

const ACCOUNT_BENEFITS = [
  { icon: '☁', title: 'Cloud-Speicher', text: 'Dokumente, Ordner und Papierkorb in deinem Konto – für andere Nutzer nicht sichtbar.' },
  { icon: '⇄', title: 'Auf allen Geräten', text: 'iPad, Mac, Laptop oder Handy – automatisch synchron, auch nach Offline-Phasen.' },
  { icon: '✎', title: 'Deine Handschriften', text: 'Eigene Handschrift, Lieblingsschriften und Schreibprofile überall dabei.' },
  { icon: '↺', title: 'Versionsverlauf', text: 'Bis zu 50 ältere Fassungen je Dokument ansehen und wiederherstellen.' },
  { icon: '▤', title: 'Persönliche Bibliothek', text: 'Ordner mit Farben, Unterordnern und angehefteten Dokumenten.' },
  { icon: '⇩', title: 'Deine Daten gehören dir', text: 'Jederzeit alles exportieren oder das Konto samt Daten löschen.' },
];

const faqFor = (accounts: boolean): { q: string; a: ReactNode }[] => [
  {
    q: 'Brauche ich ein Konto?',
    a: accounts
      ? 'Nein. Alle Funktionen, Schriften und Exporte gibt es ohne Konto – gespeichert wird dann auf deinem Gerät. Ein kostenloses Konto brauchst du nur, wenn du deine Dokumente auf mehreren Geräten nutzen und in der Cloud sichern möchtest.'
      : 'Nein. Du kannst sofort loslegen – alle Funktionen, Schriften und Exporte sind enthalten, und alles wird auf deinem Gerät gespeichert.',
  },
  {
    q: 'Wie bekomme ich ein Blatt in Goodnotes?',
    a: 'Tippe im Editor auf „Für Goodnotes teilen“. Prüfe über den Pfeil, ob „Radierbar“ ausgewählt ist. Wähle im Teilen-Menü Goodnotes. Du kannst die .goodnotes-Datei auch speichern und in Goodnotes importieren.',
  },
  {
    q: 'Kann ich die Handschrift in Goodnotes radieren?',
    a: 'Ja. Mit Scriptavelle Ink enthält die .goodnotes-Datei einzelne Stiftstriche. Du kannst Buchstaben radieren, während die Papierlinien stehen bleiben. Eine PDF eignet sich zum Drucken, ein transparentes PNG zum Einfügen als Bild.',
  },
  { q: 'Darf ich damit Hausaufgaben abgeben?', a: 'Das entscheidet deine Lehrkraft. Scriptavelle ist zum Lernen, Strukturieren und Gestalten gedacht. Unterschriften oder Dokumente, mit denen andere getäuscht werden, sind ausdrücklich nicht erlaubt.' },
  { q: 'Funktioniert das auf dem iPad?', a: 'Ja – in Safari, mit Touch und Apple Pencil. Über „Teilen → Zum Home-Bildschirm“ startest du Scriptavelle mit einem Tipp wie eine App. Nach dem ersten Laden funktioniert der Editor auch ohne Internet.' },
  {
    q: 'Was passiert mit meiner eigenen Handschrift?',
    a: accounts
      ? 'Sie wird nur verwendet, um deinen Text darzustellen. Ohne Konto bleibt sie auf deinem Gerät. Mit Konto wird sie verschlüsselt (HTTPS) übertragen und beim Anbieter gespeichert; Zugriffsregeln sorgen dafür, dass andere Nutzer sie nicht sehen. Lade nur deine eigene Handschrift hoch – und keine Unterschriften.'
      : 'Sie wird nur verwendet, um deinen Text darzustellen, und bleibt auf deinem Gerät. Lade nur deine eigene Handschrift hoch – und keine Unterschriften.',
  },
  { q: 'Kann ich Formeln aus ChatGPT einfügen?', a: 'Ja. Formeln in LaTeX-Schreibweise wie \\frac{a}{b} oder \\sqrt{x} werden beim Einfügen erkannt und handschriftlich gesetzt.' },
];

type EraserDemoProps = { r: HandRenderer; cssWidth: number; onExit: () => void };

/** Fehler in der Radierer-Demo: zurück zur ursprünglichen Vorschau, Aktion entfällt. */
class DemoBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Beispielseite im iPad-Rahmen; auf Wunsch als kleine Radierer-Demo (bei Bedarf geladen). */
function IpadExample({ r }: { r: HandRenderer | null }) {
  const [mode, setMode] = useState<'off' | 'loading' | 'on' | 'unavailable'>('off');
  const [Demo, setDemo] = useState<ComponentType<EraserDemoProps> | null>(null);
  const tryBtn = useRef<HTMLButtonElement>(null);
  const wasOn = useRef(false);
  const supported = typeof window !== 'undefined' && 'PointerEvent' in window;
  useEffect(() => {
    // Nach „Fertig“ landet der Fokus wieder auf der Aktion
    if (mode === 'off' && wasOn.current) tryBtn.current?.focus({ preventScroll: true });
    wasOn.current = mode === 'on';
  }, [mode]);
  const start = () => {
    setMode('loading');
    import('../components/landing/EraserDemo')
      .then((m) => {
        setDemo(() => m.default);
        setMode('on');
      })
      .catch(() => setMode('unavailable'));
  };
  if (mode === 'on' && Demo && r)
    return (
      <div className="ipad-demo">
        <DemoBoundary onError={() => setMode('unavailable')}>
          <Demo r={r} cssWidth={260} onExit={() => setMode('off')} />
        </DemoBoundary>
      </div>
    );
  return (
    <div className="ipad-demo">
      <div className="ipad-frame" aria-hidden>
        <div className="ipad-screen">{r ? <Canvas label="" draw={(c) => r.page(c, EXAMPLES[0].text, { ...EXAMPLES[0].settings, format: 'A5', seed: 4 }, 260)} /> : <div className="sheet-skeleton" />}</div>
      </div>
      {r && supported && mode !== 'unavailable' && (
        <button ref={tryBtn} type="button" className="btn btn-ghost btn-small eraser-try" onClick={start} disabled={mode === 'loading'}>
          Radierer ausprobieren
        </button>
      )}
    </div>
  );
}

export function Landing() {
  const auth = useAuth();
  const [demo, setDemo] = useState<DemoState>(DEMO_DEFAULT);
  const write = () => void startWriting(demo);
  const lib = useLibrary();
  const hasDocs = lib.docs.some((d) => !d.sample);
  const lower = useRef<HTMLDivElement>(null);
  const nearLower = useNearViewport(lower);
  const r = useHandRenderer(['mynerve', 'schulschrift', 'fuellerschrift', 'druckschrift', 'krakelig']);
  const rLower = useHandRenderer(['mynerve', 'schulschrift', 'druckschrift'], nearLower);
  const accounts = auth.status !== 'disabled';
  const root = useRef<HTMLDivElement>(null);
  // Abschnitte blenden beim Scrollen sanft ein
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const items = [...el.querySelectorAll<HTMLElement>('.land-section, .land-cta')];
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -8% 0px' },
    );
    for (const it of items) {
      if (it.getBoundingClientRect().top > innerHeight) {
        it.classList.add('reveal');
        io.observe(it);
      }
    }
    return () => io.disconnect();
  }, [accounts]);

  return (
    <div className="landing" ref={root}>
      <header className="land-top">
        <a href="#/willkommen" className="land-brand" aria-label={`${BRAND.product} – Startseite`}>
          <BrandLogo size={30} sub />
        </a>
        <nav className="land-nav" aria-label="Seitennavigation">
          <a href="#funktionen" onClick={(e) => (e.preventDefault(), document.getElementById('funktionen')?.scrollIntoView({ behavior: 'smooth' }))}>
            Funktionen
          </a>
          <a href="#ipad" onClick={(e) => (e.preventDefault(), document.getElementById('ipad')?.scrollIntoView({ behavior: 'smooth' }))}>
            iPad &amp; Goodnotes
          </a>
          <a href="#faq" onClick={(e) => (e.preventDefault(), document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' }))}>
            Fragen
          </a>
        </nav>
        <div className="land-actions">
          {accounts && auth.status === 'signed-out' ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => goToAccount('anmelden')}>
                Anmelden
              </button>
              <button type="button" className="btn btn-primary" onClick={() => goToAccount('registrieren')}>
                Kostenlos registrieren
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={() => (hasDocs || auth.status === 'signed-in' ? navigate(routes.dashboard()) : write())}>
                {hasDocs || auth.status === 'signed-in' ? 'Zur Bibliothek' : 'Jetzt losschreiben'}
              </button>
              {auth.status === 'signed-in' && <AccountButton />}
            </>
          )}
        </div>
      </header>

      <main>
        <section className="land-hero">
          <div className="hero-copy">
            <h1>
              Your words.
              <br />
              <em>Your style.</em>
            </h1>
            <p className="hero-lead">{BRAND.product} verwandelt getippten Text in natürliche Handschrift auf echtem Heftpapier – mit Formeln, Graphen und deiner eigenen Schrift. In Goodnotes kannst du einzelne Buchstaben radieren.</p>
            <div className="hero-cta">
              <button type="button" className="btn btn-primary btn-large" onClick={write}>
                Jetzt losschreiben
              </button>
              {hasDocs ? (
                <button type="button" className="btn btn-secondary btn-large" onClick={() => navigate(routes.dashboard())}>
                  Meine Dokumente
                </button>
              ) : (
                <button type="button" className="btn btn-ghost btn-large" onClick={() => document.getElementById('ausprobieren')?.scrollIntoView({ behavior: 'smooth' })}>
                  Erst ausprobieren ↓
                </button>
              )}
            </div>
            <p className="hint">Ohne Anmeldung · läuft im Browser · auch offline</p>
            <InstallPromoInline />
          </div>
          <WritingSheet className="hero-writing" label="Beispielseite, die live in Handschrift geschrieben wird" />
        </section>

        <section className="land-section" id="ausprobieren">
          <h2>Probier es aus</h2>
          <p className="section-lead">Tippe etwas ein und wähle Schrift und Stil – die Vorschau entsteht direkt hier in deinem Browser.</p>
          <TryIt r={r} demo={demo} onChange={setDemo} onOpen={() => void startWriting({ ...demo, touched: true })} />
        </section>

        <section className="land-section">
          <h2>Ein Text, viele Handschriften</h2>
          <p className="section-lead">Dieselbe Zeile in fünf Schreibstilen. Jeder Stil bringt passenden Stift, Tintenfarbe und Unregelmäßigkeit mit.</p>
          <Compare r={r} />
        </section>

        <section className="land-section" id="funktionen">
          <h2>Alles, was ein Blatt braucht</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="feature">
                <span className="feature-icon" aria-hidden>
                  {f.icon}
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <div ref={lower}>
          <section className="land-section split" id="ipad">
            <div>
              <h2>Gemacht fürs iPad</h2>
              <p className="section-lead">Scriptavelle läuft in Safari, reagiert auf Touch und Apple Pencil und lässt sich wie eine App auf den Home-Bildschirm legen.</p>
              <ol className="steps">
                <li>
                  <strong>Schreiben</strong> – Text tippen oder einfügen, auch Formeln aus ChatGPT.
                </li>
                <li>
                  <strong>Gestalten</strong> – Handschrift, Stift und Papier wählen.
                </li>
                <li>
                  <strong>Teilen</strong> – wähle bei „Für Goodnotes teilen“ das Format „Radierbar“. Öffne die Datei in Goodnotes und radiere einzelne Buchstaben mit dem Apple Pencil.
                </li>
              </ol>
              <InstallEntry />
              <p className="hint">Goodnotes ist eine Marke der Goodnotes Limited. Scriptavelle ist ein unabhängiges Projekt und nicht mit Goodnotes verbunden.</p>
            </div>
            <IpadExample r={rLower} />
          </section>

          <section className="land-section">
            <h2>Beispiele</h2>
            <p className="section-lead">Diese Seiten wurden gerade eben in deinem Browser erzeugt.</p>
            <Examples r={rLower} />
          </section>
        </div>

        {accounts && (
          <section className="land-section account-benefits" id="konto">
            <div className="ab-copy">
              <p className="eyebrow">Kostenloses Konto</p>
              <h2>Auf dem iPad anfangen, am Mac weiterschreiben.</h2>
              <p className="section-lead">
                {BRAND.product} bleibt ohne Konto vollständig und gleichwertig. Mit einem kostenlosen Konto kommen deine Blätter überallhin mit – ohne Abo, ohne Werbung.
              </p>
              {auth.status === 'signed-out' && (
                <div className="hero-cta">
                  <button type="button" className="btn btn-primary btn-large" onClick={() => goToAccount('registrieren')}>
                    Kostenlos registrieren
                  </button>
                  <button type="button" className="btn btn-ghost btn-large" onClick={() => goToAccount('anmelden')}>
                    Anmelden
                  </button>
                </div>
              )}
            </div>
            <ul className="ab-list">
              {ACCOUNT_BENEFITS.map((b) => (
                <li key={b.title}>
                  <span className="ab-icon" aria-hidden>
                    {b.icon}
                  </span>
                  <span>
                    <strong>{b.title}</strong>
                    <span>{b.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="land-section">
          <h2>Warum {BRAND.product}?</h2>
          <div className="benefits">
            <div>
              <h3>Deine Daten bleiben bei dir</h3>
              <p>
                Ohne Konto verlässt kein Dokument dein Gerät.
                {accounts ? ' Mit Konto werden deine Inhalte verschlüsselt (HTTPS) übertragen und durch Zugriffsregeln geschützt: Andere Nutzer können sie nicht sehen.' : ''}
              </p>
            </div>
            <div>
              <h3>Lesbar und ordentlich</h3>
              <p>Die Variation ist natürlich, aber nie chaotisch: Wörter bleiben lesbar, Formeln sauber gesetzt, Zeilen auf der Linie.</p>
            </div>
            <div>
              <h3>Sofort startklar</h3>
              <p>Keine Installation nötig. Öffnen, tippen, teilen – auf iPad, Laptop oder Handy.</p>
            </div>
          </div>
        </section>

        <section className="land-section" id="faq">
          <h2>Häufige Fragen</h2>
          <div className="faq">
            {faqFor(accounts).map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="land-cta">
          <h2>{BRAND.campaign}</h2>
          <p>{accounts ? 'Leg direkt los – und erstelle ein Konto, wenn du deine Blätter auf allen Geräten haben möchtest.' : 'Leg direkt los – deine Blätter werden auf diesem Gerät gespeichert.'}</p>
          <div className="hero-cta center">
            <button type="button" className="btn btn-primary btn-large" onClick={write}>
              Jetzt losschreiben
            </button>
            {accounts && auth.status === 'signed-out' && (
              <>
                <button type="button" className="btn btn-secondary btn-large" onClick={() => goToAccount('registrieren')}>
                  Konto erstellen
                </button>
                <button type="button" className="btn btn-ghost btn-large" onClick={() => goToAccount('anmelden')}>
                  Anmelden
                </button>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="land-foot">
        <div>
          <BrandLogo size={24} />
          <p className="hint">{BRAND.claim}</p>
          <p className="brand-attribution">
            {BRAND.attribution} · Version {__APP_VERSION__}
          </p>
        </div>
        <div className="foot-links">
          <span>
            Kontakt:{' '}
            {BRAND.contact.email ? (
              <a href={`mailto:${BRAND.contact.email}`}>{BRAND.contact.email}</a>
            ) : (
              <mark className="placeholder" title="VITE_CONTACT_EMAIL setzen">
                [Kontakt-E-Mail]
              </mark>
            )}
          </span>
          <a href={`#/${routes.about()}`}>Über Scriptavelle</a>
          <a href={`#/${routes.legal('impressum')}`}>Impressum</a>
          <a href={`#/${routes.legal('datenschutz')}`}>Datenschutz</a>
          <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a>
        </div>
      </footer>
    </div>
  );
}

/** Dauerhafter Einstieg zur Home-Bildschirm-Anleitung im Abschnitt „iPad & Goodnotes“. */
function InstallEntry() {
  const g = useInstallGuide();
  return (
    <div className="install-entry">
      <AppIcon size={56} />
      <div>
        <strong>Scriptavelle mit einem Tipp öffnen</strong>
        <p className="hint">Leg Scriptavelle neben Goodnotes auf deinen Home-Bildschirm – das blaue S startet die App ohne Browserleiste.</p>
        <button type="button" className="btn btn-secondary btn-small" onClick={g.open} data-action="install-guide-entry">
          So geht’s
        </button>
      </div>
      {g.sheet}
    </div>
  );
}
