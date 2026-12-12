// „Über Scriptavelle“ und die Ankündigung „Scriptavelle AI“.
//
// Scriptavelle AI ist ausdrücklich NOCH NICHT verfügbar: Die Seite zeigt eine
// gekennzeichnete Demo mit vorbereiteten Beispieltexten. Es werden keine Anfragen an
// KI-Anbieter gestellt und keine Dokumente übertragen (Architektur: docs/AI_ARCHITECTURE.md).

import { useEffect, useState } from 'react';
import { BRAND } from '../branding/brand';
import { BrandLogo } from '../components/Brand';
import { createDoc } from '../data/docs';
import { BUILTIN_FONTS } from '../fonts/registry';
import { navigate, routes } from '../router';

function SimpleTop() {
  return (
    <header className="simple-top">
      <button type="button" className="btn btn-ghost" onClick={() => (history.length > 1 ? history.back() : navigate(routes.dashboard()))}>
        ‹ Zurück
      </button>
      <BrandLogo size={26} />
    </header>
  );
}

const LIBRARIES: [string, string][] = [
  ['React', 'MIT'],
  ['HarfBuzz (harfbuzzjs)', 'MIT'],
  ['pdf-lib', 'MIT'],
  ['perfect-freehand', 'MIT'],
  ['fflate', 'MIT'],
  ['GSAP', 'GreenSock-Standardlizenz'],
  ['Supabase JS', 'MIT'],
];

export function AboutPage() {
  const fonts = BUILTIN_FONTS.filter((f) => !f.hidden);
  const ofl = fonts.filter((f) => f.licenseName === 'SIL Open Font License 1.1').length;
  const apache = fonts.length - ofl;
  return (
    <div className="simple-page">
      <SimpleTop />
      <main className="simple-main about">
        <section className="about-hero">
          <BrandLogo size={56} />
          <h1>Über {BRAND.product}</h1>
          <p className="about-claim">{BRAND.claim}</p>
          <dl className="about-facts">
            <div>
              <dt>Version</dt>
              <dd>{__APP_VERSION__}</dd>
            </div>
            <div>
              <dt>Entwickelt von</dt>
              <dd>{BRAND.studio}</dd>
            </div>
            <div>
              <dt>Gehört zu</dt>
              <dd>{BRAND.umbrella}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>Was Scriptavelle macht</h2>
          <p>{BRAND.description}</p>
          <p>Dokumente liegen zuerst auf deinem Gerät und funktionieren auch offline. Mit einem Konto werden sie zusätzlich verschlüsselt übertragen und zwischen deinen Geräten synchronisiert.</p>
        </section>
        <section>
          <h2>Schriften</h2>
          <p>
            {fonts.length} mitgelieferte Handschriften: {ofl} unter der SIL Open Font License 1.1{apache ? `, ${apache} unter der Apache License 2.0` : ''}. Autorinnen, Autoren und Lizenztexte stehen in der Schriftauswahl unter „ⓘ“ zu jeder Schrift.
          </p>
        </section>
        <section>
          <h2>Verwendete Open-Source-Software</h2>
          <ul className="about-libs">
            {LIBRARIES.map(([name, lic]) => (
              <li key={name}>
                <span>{name}</span>
                <span className="hint">{lic}</span>
              </li>
            ))}
          </ul>
        </section>
        <p className="links">
          <a href={`#/${routes.legal('impressum')}`}>Impressum</a> · <a href={`#/${routes.legal('datenschutz')}`}>Datenschutz</a> ·{' '}
          <a href={`#/${routes.legal('nutzungsbedingungen')}`}>Nutzungsbedingungen</a>
        </p>
        <p className="brand-attribution">{BRAND.attribution}</p>
        <p className="about-copy">© 2026 {BRAND.studio}. Alle Rechte vorbehalten.</p>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scriptavelle AI – Demo mit vorbereiteten Texten

interface DemoCase {
  id: string;
  prompt: string;
  title: string;
  answer: string;
}

/** Vorbereitete Beispiele (von Hand geschrieben, nicht von einer KI erzeugt). */
const DEMO: DemoCase[] = [
  {
    id: 'mitternacht',
    prompt: 'Erkläre mir die Mitternachtsformel in drei Schritten.',
    title: 'Die Mitternachtsformel',
    answer:
      '# Die Mitternachtsformel\n\n**1. Gleichung ordnen:** Bringe sie auf die Form \\(ax^2 + bx + c = 0\\).\n\n**2. Werte einsetzen:**\n\\[x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\\]\n\n**3. Diskriminante prüfen:** Ist \\(b^2 - 4ac\\) positiv, gibt es zwei Lösungen, bei null eine, bei negativen Werten keine reelle Lösung.',
  },
  {
    id: 'photosynthese',
    prompt: 'Fasse die Photosynthese kurz zusammen.',
    title: 'Photosynthese – kurz gefasst',
    answer:
      '# Photosynthese\n\nPflanzen wandeln **Lichtenergie** in chemische Energie um.\n\n\\(6\\,CO_2 + 6\\,H_2O \\rightarrow C_6H_{12}O_6 + 6\\,O_2\\)\n\n- findet in den Chloroplasten statt\n- braucht Licht, Wasser und Kohlenstoffdioxid\n- liefert Traubenzucker und Sauerstoff',
  },
  {
    id: 'gliederung',
    prompt: 'Gliederung für eine Erörterung zum Thema Handyverbot.',
    title: 'Gliederung: Erörterung',
    answer:
      '# Erörterung: Handyverbot\n\n**Einleitung** – aktueller Anlass, Leitfrage\n\n**Hauptteil**\n- Argumente dafür: Konzentration, weniger Ablenkung\n- Argumente dagegen: Recherche, Erreichbarkeit\n- Abwägung\n\n**Schluss** – eigene Meinung, Ausblick',
  },
];

function useTyped(text: string): string {
  const [n, setN] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduce) {
      setN(text.length);
      return;
    }
    setN(0);
    let i = 0;
    const t = window.setInterval(() => {
      i = Math.min(text.length, i + 3);
      setN(i);
      if (i >= text.length) window.clearInterval(t);
    }, 16);
    return () => window.clearInterval(t);
  }, [text]);
  return text.slice(0, n);
}

export function AiPage() {
  const [pick, setPick] = useState<DemoCase>(DEMO[0]);
  const shown = useTyped(pick.answer);
  const done = shown.length === pick.answer.length;
  const open = async () => {
    const doc = await createDoc({ title: `${pick.title} (Beispiel)`, titleLocked: true, text: pick.answer });
    navigate(routes.doc(doc.id));
  };
  return (
    <div className="simple-page">
      <SimpleTop />
      <main className="simple-main ai-page">
        <section className="ai-hero">
          <span className="ai-soon">Demnächst verfügbar</span>
          <h1>
            Scriptavelle <span className="ai-word">AI</span>
          </h1>
          <p className="ai-claim">Think it. Write it.</p>
          <p className="lead">Beschreibe, was du brauchst – Scriptavelle AI formuliert den Text und schreibt ihn direkt in deiner Handschrift aufs Papier.</p>
        </section>

        <section className="ai-demo" aria-labelledby="ai-demo-h">
          <div className="ai-demo-head">
            <h2 id="ai-demo-h">So könnte es aussehen</h2>
            <span className="ai-demo-badge" role="note">
              Demo · vorbereitete Beispiele, keine echte KI
            </span>
          </div>
          <div className="ai-prompts" role="radiogroup" aria-label="Beispiel wählen">
            {DEMO.map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={pick.id === d.id} className={`ai-prompt${pick.id === d.id ? ' on' : ''}`} onClick={() => setPick(d)}>
                {d.prompt}
              </button>
            ))}
          </div>
          <div className="ai-answer" aria-live="polite">
            <pre>{shown}</pre>
          </div>
          <div className="button-row">
            <button type="button" className="btn btn-primary" disabled={!done} onClick={open}>
              Beispiel in Handschrift öffnen
            </button>
          </div>
        </section>

        <section className="ai-facts">
          <h2>Geplante Grundsätze</h2>
          <ul>
            <li>
              <strong>Freiwillig:</strong> Scriptavelle AI wird ausdrücklich eingeschaltet – vorher verlässt kein Text dein Gerät.
            </li>
            <li>
              <strong>Nur was du schickst:</strong> Übertragen wird ausschließlich die Anfrage, die du abschickst – nie deine Bibliothek.
            </li>
            <li>
              <strong>Keine Nutzung zum Training:</strong> Es kommen nur Anbieter infrage, die Anfragen nicht zum Training verwenden und nicht dauerhaft speichern.
            </li>
            <li>
              <strong>Derzeit inaktiv:</strong> Diese Seite stellt keine Verbindung zu einem KI-Dienst her.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
