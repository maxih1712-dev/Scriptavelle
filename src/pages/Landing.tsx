// Landingpage. Alle Handschrift-Beispiele werden live mit der echten Engine
// gezeichnet – keine vorgefertigten Bilder, keine erfundenen Bewertungen oder Zahlen.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { openNewDoc } from '../data/actions';
import { allDocs, initDocs, useLibrary } from '../data/docs';
import { STARTERS, paper } from '../data/starters';
import { DEFAULT_SETTINGS, STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';
import { navigate, routes } from '../router';
import { useAuth } from '../backend/auth';
import { useHandRenderer, useNearViewport, type HandRenderer } from '../render/useHandRenderer';
import { SAMPLE_TEXT } from '../sample';

const HERO_TEXT = `# Biologie – Fotosynthese

Pflanzen wandeln **Lichtenergie** in chemische Energie um.

\\[6\\,CO_2 + 6\\,H_2O \\rightarrow C_6H_{12}O_6 + 6\\,O_2\\]

- findet in den Chloroplasten statt
- braucht Licht, Wasser und CO₂
`;

const PREVIEW_FONTS = [
  { id: 'mynerve', label: 'Natürlich' },
  { id: 'schulschrift', label: 'Schulschrift' },
  { id: 'fuellerschrift', label: 'Füller' },
  { id: 'druckschrift', label: 'Druckschrift' },
  { id: 'krakelig', label: 'Krakelig' },
];
const COMPARE = ['clean', 'everyday', 'quick', 'fountain', 'pencil'];
const COMPARE_TEXT = 'Die Würde des Menschen ist unantastbar.';

async function startWriting() {
  await initDocs();
  // Vorhandenes, noch unverändertes Beispiel wiederverwenden statt immer neue Kopien anzulegen
  const existing = allDocs().find((d) => d.sample && !d.deletedAt);
  if (existing) {
    navigate(routes.doc(existing.id));
    return existing;
  }
  return openNewDoc({ text: SAMPLE_TEXT, title: 'Mein erstes Blatt', sample: true, settings: { ...DEFAULT_SETTINGS, ...STARTERS[0].settings } as Settings });
}

function Canvas({ draw, className, label }: { draw: (c: HTMLCanvasElement) => void; className?: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) draw(ref.current);
  });
  return <canvas ref={ref} className={className} role="img" aria-label={label} />;
}

function HeroSheet({ r }: { r: HandRenderer | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(420);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="hero-sheet" ref={box}>
      {r ? (
        <Canvas
          label="Beispielseite in Handschrift: Biologie-Notizen zur Fotosynthese"
          draw={(c) => r.page(c, HERO_TEXT, { ...paper('liniert8'), format: 'A5', fontId: 'mynerve', ...STYLE_PRESETS.find((p) => p.id === 'ipad')!.values, seed: 7 }, w)}
        />
      ) : (
        <div className="sheet-skeleton" aria-hidden />
      )}
    </div>
  );
}

function TryIt({ r }: { r: HandRenderer | null }) {
  const [text, setText] = useState('Heute lerne ich für die Mathearbeit: x² − 5x + 6 = 0');
  const [fontId, setFontId] = useState('mynerve');
  const [style, setStyle] = useState('everyday');
  const values = STYLE_PRESETS.find((p) => p.id === style)!.values;
  return (
    <div className="try">
      <label className="try-input">
        <span className="group-label">Dein Text</span>
        <textarea className="text-field textarea" value={text} maxLength={160} rows={3} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="try-options">
        <div className="chips wrap" role="radiogroup" aria-label="Handschrift">
          {PREVIEW_FONTS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={fontId === f.id} className={`chip${fontId === f.id ? ' active' : ''}`} onClick={() => setFontId(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="chips wrap" role="radiogroup" aria-label="Schreibstil">
          {STYLE_PRESETS.filter((p) => p.id !== 'math').map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={style === p.id} className={`chip${style === p.id ? ' active' : ''}`} onClick={() => setStyle(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="try-out paper-strip">
        {r ? <Canvas className="try-canvas" label={`Vorschau: ${text}`} draw={(c) => r.snippet(c, text || ' ', { ...values, fontId, seed: 3 }, { maxScale: 2.2 })} /> : <div className="sheet-skeleton small" />}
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
  { title: 'Export für Goodnotes', text: 'PDF mit Vektorschrift, mit oder ohne Papier, PNG mit transparentem Hintergrund, SVG und mehrseitig.', icon: '⇪' },
  { title: 'Funktioniert offline', text: 'Als App installierbar. Ohne Konto bleibt alles auf deinem Gerät – mit Konto auf allen Geräten synchron.', icon: '☁' },
  { title: 'Ohne Tracking', text: 'Keine Werbung, keine Analyse-Tools, keine fremden Schriftdienste. Deine Texte gehören dir.', icon: '◎' },
];

const FAQ: { q: string; a: ReactNode }[] = [
  { q: 'Brauche ich ein Konto?', a: 'Nein. Du kannst sofort loslegen – alles wird auf deinem Gerät gespeichert. Ein Konto brauchst du nur, wenn du deine Dokumente auf mehreren Geräten nutzen möchtest.' },
  {
    q: 'Wie bekomme ich ein Blatt in Goodnotes?',
    a: 'Tippe im Editor auf „Goodnotes“. Scriptavelle erstellt ein PDF und öffnet das Teilen-Menü deines iPads. Dort wählst du Goodnotes aus. Alternativ kannst du die Handschrift als PNG ohne Hintergrund auf eine bestehende Seite legen.',
  },
  { q: 'Darf ich damit Hausaufgaben abgeben?', a: 'Das entscheidet deine Lehrkraft. Scriptavelle ist zum Lernen, Strukturieren und Gestalten gedacht. Unterschriften oder Dokumente, mit denen andere getäuscht werden, sind ausdrücklich nicht erlaubt.' },
  { q: 'Funktioniert das auf dem iPad?', a: 'Ja – in Safari, mit Touch und Apple Pencil. Über „Teilen → Zum Home-Bildschirm“ startet Scriptavelle wie eine App im Vollbild, auch ohne Internet.' },
  { q: 'Was passiert mit meiner eigenen Handschrift?', a: 'Sie wird nur verwendet, um deinen Text darzustellen. Ohne Konto bleibt sie auf deinem Gerät, mit Konto ist sie nur für dich sichtbar. Lade nur deine eigene Handschrift hoch – und keine Unterschriften.' },
  { q: 'Kann ich Formeln aus ChatGPT einfügen?', a: 'Ja. Formeln in LaTeX-Schreibweise wie \\frac{a}{b} oder \\sqrt{x} werden beim Einfügen erkannt und handschriftlich gesetzt.' },
];

export function Landing() {
  const auth = useAuth();
  const lib = useLibrary();
  const hasDocs = lib.docs.some((d) => !d.sample);
  const lower = useRef<HTMLDivElement>(null);
  const nearLower = useNearViewport(lower);
  const r = useHandRenderer(['mynerve', 'schulschrift', 'fuellerschrift', 'druckschrift', 'krakelig']);
  const rLower = useHandRenderer(['mynerve', 'schulschrift', 'druckschrift'], nearLower);
  const accounts = auth.status !== 'disabled';

  return (
    <div className="landing">
      <header className="land-top">
        <a href="#/" className="land-brand" aria-label={`${BRAND.product} – Startseite`}>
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
          {accounts && auth.status !== 'signed-in' && (
            <button type="button" className="btn btn-ghost" onClick={() => navigate(routes.account('anmelden'))}>
              Anmelden
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => (hasDocs ? navigate(routes.dashboard()) : startWriting())}>
            {hasDocs ? 'Zur Bibliothek' : 'Jetzt losschreiben'}
          </button>
        </div>
      </header>

      <main>
        <section className="land-hero">
          <div className="hero-copy">
            <p className="eyebrow">{BRAND.slogan}</p>
            <h1>
              Your words.
              <br />
              <em>Your style.</em>
            </h1>
            <p className="hero-lead">{BRAND.product} verwandelt getippten Text in natürliche Handschrift auf echtem Heftpapier – mit Formeln, Graphen und deiner eigenen Schrift. Fertig für Goodnotes.</p>
            <div className="hero-cta">
              <button type="button" className="btn btn-primary btn-large" onClick={() => void startWriting()}>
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
          </div>
          <HeroSheet r={r} />
        </section>

        <section className="land-section" id="ausprobieren">
          <h2>Probier es aus</h2>
          <p className="section-lead">Tippe etwas ein und wähle Schrift und Stil – die Vorschau entsteht direkt hier in deinem Browser.</p>
          <TryIt r={r} />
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
                  <strong>Teilen</strong> – auf „Goodnotes“ tippen und im Teilen-Menü Goodnotes wählen. Fertig.
                </li>
              </ol>
              <p className="hint">Goodnotes ist eine Marke der Goodnotes Limited. Scriptavelle ist ein unabhängiges Projekt und nicht mit Goodnotes verbunden.</p>
            </div>
            <div className="ipad-frame" aria-hidden>
              <div className="ipad-screen">{rLower ? <Canvas label="" draw={(c) => rLower.page(c, EXAMPLES[0].text, { ...EXAMPLES[0].settings, format: 'A5', seed: 4 }, 260)} /> : <div className="sheet-skeleton" />}</div>
            </div>
          </section>

          <section className="land-section">
            <h2>Beispiele</h2>
            <p className="section-lead">Diese Seiten wurden gerade eben in deinem Browser erzeugt.</p>
            <Examples r={rLower} />
          </section>
        </div>

        <section className="land-section">
          <h2>Warum {BRAND.product}?</h2>
          <div className="benefits">
            <div>
              <h3>Deine Daten bleiben bei dir</h3>
              <p>Ohne Konto verlässt kein Dokument dein Gerät. Mit Konto sind deine Inhalte nur für dich lesbar – auch wir sehen sie nicht.</p>
            </div>
            <div>
              <h3>Lesbar und ordentlich</h3>
              <p>Die Variation ist natürlich, aber nie chaotisch: Wörter bleiben lesbar, Formeln sauber gesetzt, Zeilen auf der Linie.</p>
            </div>
            <div>
              <h3>Sofort startklar</h3>
              <p>Keine Installation nötig. Öffnen, tippen, als PDF teilen – auf iPad, Laptop oder Handy.</p>
            </div>
          </div>
        </section>

        <section className="land-section" id="faq">
          <h2>Häufige Fragen</h2>
          <div className="faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="land-cta">
          <h2>Make it yours.</h2>
          <p>{accounts ? 'Leg direkt los – und erstelle ein Konto, wenn du deine Blätter auf allen Geräten haben möchtest.' : 'Leg direkt los – deine Blätter werden auf diesem Gerät gespeichert.'}</p>
          <div className="hero-cta center">
            <button type="button" className="btn btn-primary btn-large" onClick={() => void startWriting()}>
              Jetzt losschreiben
            </button>
            {accounts && auth.status === 'signed-out' && (
              <>
                <button type="button" className="btn btn-secondary btn-large" onClick={() => navigate(routes.account('registrieren'))}>
                  Konto erstellen
                </button>
                <button type="button" className="btn btn-ghost btn-large" onClick={() => navigate(routes.account('anmelden'))}>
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
          <p className="hint">
            {BRAND.claim} Ein Produkt von {BRAND.studio}.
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
          <a href={`#/${routes.legal('impressum')}`}>Impressum</a>
          <a href={`#/${routes.legal('datenschutz')}`}>Datenschutz</a>
          <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a>
        </div>
      </footer>
    </div>
  );
}
