// Erzeugt das statische HTML der Seite (läuft in Node, beim Entwickeln und Bauen).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import photosJson from '../data/photos.json';
import manifest from '../data/images.generated.json';
import { brands, group, navItems, sampleSentence, type Brand, type Project } from '../data/site';
import { PAPER, continuationOffset } from './paper';

type PhotoMeta = {
  alt: string;
  caption: string;
  credit: string;
  license: string;
  licenseUrl: string;
  source: string;
  changes: string;
  focus?: { landscape?: [number, number]; portrait?: [number, number] };
};
const photos = photosJson.photos as unknown as Record<string, PhotoMeta>;
const images = manifest as Record<string, { width: number; height: number; widths: number[]; fallback: number; tone: number }>;

const ROOT = resolve(import.meta.dirname, '..', '..');
const brandSvg = (name: string) =>
  readFileSync(resolve(ROOT, 'public', 'brand', name), 'utf8')
    .trim()
    .replace(/<title>.*?<\/title>/, '')
    .replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true" focusable="false"')
    .replace(/ width="[\d.]+" height="[\d.]+"/, '');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const usedPhotos = new Set<string>();

interface PicOpts {
  sizes: string;
  eager?: boolean;
  cls?: string;
  alt?: string;
  /** Art Direction: anderer Ausschnitt unterhalb dieser Breite */
  narrow?: { id: string; maxWidth: number };
}
export function picture(id: string, o: PicOpts): string {
  const m = images[id];
  const p = photos[id];
  if (!m || !p) throw new Error(`Bild ${id} fehlt (npm run images ausführen)`);
  usedPhotos.add(id);
  const set = (pid: string) => images[pid].widths.map((w) => `/img/${pid}-${w}.webp ${w}w`).join(', ');
  const fl = p.focus?.landscape ?? [0.5, 0.5];
  const fp = p.focus?.portrait ?? fl;
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  const style = `--fx:${pct(fl[0])};--fy:${pct(fl[1])};--px:${pct(fp[0])};--py:${pct(fp[1])};--tone:rgb(${m.tone} ${m.tone} ${m.tone})`;
  const narrow = o.narrow
    ? `<source media="(max-width: ${o.narrow.maxWidth}px)" type="image/webp" srcset="${set(o.narrow.id)}" sizes="${o.sizes}">`
    : '';
  if (o.narrow) usedPhotos.add(o.narrow.id);
  return `<picture class="pic ${o.cls ?? ''}" style="${style}">${narrow}<source type="image/webp" srcset="${set(id)}" sizes="${o.sizes}"><img src="/img/${id}-${m.fallback}.jpg" width="${m.width}" height="${m.height}" alt="${esc(o.alt ?? p.alt)}" ${o.eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"'} decoding="async"></picture>`;
}

const credit = (id: string) => {
  const p = photos[id];
  const own = p.license === 'eigenes Material';
  return `<figcaption class="caption"><span class="caption__text">${esc(p.caption)}</span>${own ? '' : ` <span class="caption__credit">Foto: ${esc(p.credit)} · ${esc(p.license)}</span>`}</figcaption>`;
};

const statusTag = (pr: Project) =>
  `<span class="status${pr.tone === 'active' ? ' status--active' : ''}"><span class="status__dot" aria-hidden="true"></span>${esc(pr.status)}</span>`;

const external = (url: string, label: string, cls = 'link-cta') =>
  `<a class="${cls}" href="${url}" rel="noopener">${esc(label)}<span class="link-cta__arrow" aria-hidden="true">↗</span></a>`;

const host = (url: string) => new URL(url).host;

/* ---------- Kopfbereich ---------- */

export function renderHead(): string {
  const hero = images['titel-ballon'];
  const heroSet = hero.widths.map((w) => `/img/titel-ballon-${w}.webp ${w}w`).join(', ');
  const introSet = images['intro-kante'].widths.map((w) => `/img/intro-kante-${w}.webp ${w}w`).join(', ');
  return `
    <title>${esc(group.title)}</title>
    <meta name="description" content="${esc(group.description)}">
    <meta name="theme-color" content="#15140F">
    <meta property="og:title" content="${esc(group.name)}">
    <meta property="og:description" content="${esc(group.description)}">
    <meta property="og:type" content="website">
    <meta property="og:image" content="/img/titel-ballon-1280.webp">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <link rel="preload" href="/fonts/syne-800.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/fonts/plex-mono-400.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" as="image" type="image/webp" imagesrcset="${heroSet}" imagesizes="100vw" fetchpriority="high">
    <script>
      // Entscheidet vor dem ersten Bild, ob das Intro läuft (siehe src/intro/README.md).
      (function () {
        var d = document.documentElement;
        d.classList.add('js');
        try {
          var q = /[?&]intro=([01])/.exec(location.search);
          var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
          var deep = location.hash.length > 1;
          var seen = sessionStorage.getItem('mint-intro') === 'gesehen';
          var play = q ? q[1] === '1' : !seen && !reduce && !deep;
          if (play && !window.Animation) play = false;
          if (play) {
            d.classList.add('intro-pending');
            var l = document.createElement('link');
            l.rel = 'preload'; l.as = 'image'; l.type = 'image/webp';
            l.setAttribute('imagesrcset', '${introSet}'); l.setAttribute('imagesizes', '100vw');
            l.setAttribute('fetchpriority', 'high');
            document.head.appendChild(l);
          }
        } catch (e) {}
      })();
    </script>`;
}

/* ---------- Intro (austauschbare Komponente, Markup) ---------- */

function renderIntroTemplate(): string {
  const set = (id: string) => images[id].widths.map((w) => `/img/${id}-${w}.webp ${w}w`).join(', ');
  const fb = (id: string) => `/img/${id}-${images[id].fallback}.jpg`;
  const shot = (n: number, id: string) =>
    `<div class="intro__shot intro__shot--${n}" data-shot="${n}"><picture><source type="image/webp" srcset="${set(id)}" sizes="100vw"><img src="${fb(id)}" alt="" decoding="async"${n === 1 ? ' fetchpriority="high"' : ''}></picture></div>`;
  return `
  <template id="intro-template">
    <div class="intro" id="intro" data-state="laden">
      <div class="intro__stage" aria-hidden="true">
        ${shot(1, 'intro-kante')}
        ${shot(2, 'intro-sonde')}
        ${shot(3, 'titel-ballon')}
        <div class="intro__grain"></div>
      </div>
      <div class="intro__mark" aria-hidden="true"></div>
      <button class="intro__skip" type="button">Intro überspringen</button>
    </div>
  </template>
  <script>
    if (document.documentElement.classList.contains('intro-pending')) {
      document.body.prepend(document.getElementById('intro-template').content.cloneNode(true));
    }
  </script>`;
}

/* ---------- Kopfzeile ---------- */

function renderHeader(): string {
  return `
  <a class="skip-link" href="#inhalt">Zum Inhalt springen</a>
  <header class="site-header" data-state="oben">
    <a class="site-header__brand" href="#start" aria-label="${esc(group.name)} – zum Seitenanfang">
      <img src="/brand/mint-signatur-nacht.svg" alt="" width="1340" height="184">
    </a>
    <nav class="site-nav" aria-label="Hauptnavigation">
      <button class="site-nav__toggle" type="button" aria-expanded="false" aria-controls="nav-liste">
        <span class="site-nav__toggle-label">Menü</span><span class="site-nav__toggle-icon" aria-hidden="true"></span>
      </button>
      <ul class="site-nav__list" id="nav-liste">
        ${navItems.map((n) => `<li><a href="#${n.id}" data-nav="${n.id}"><span class="site-nav__dot" aria-hidden="true"></span>${esc(n.label)}</a></li>`).join('')}
      </ul>
    </nav>
  </header>`;
}

/* ---------- Einstieg ---------- */

function renderHero(): string {
  return `
  <section class="hero" id="start" aria-labelledby="hero-titel">
    ${picture('titel-ballon', { sizes: '100vw', eager: true, cls: 'hero__media' })}
    <div class="hero__shade" aria-hidden="true"></div>
    <h1 class="hero__logo" id="hero-titel"><span class="sr-only">${esc(group.name)}</span>${brandSvg('mint-logo-nacht.svg')}</h1>
    <p class="hero__credit">Foto: ESO/G. Gillet · CC BY 4.0</p>
  </section>
  <div class="lead" id="inhalt">
    <div class="lead__inner">
      <p class="lead__statement">${esc(group.statement)}</p>
      <p class="lead__text">${esc(group.intro)}</p>
    </div>
  </div>`;
}

/* ---------- Die Gruppe ---------- */

function renderGroup(): string {
  const tree = brands
    .map((b) => {
      const pr = b.projects[0];
      const link = pr.url ? external(pr.url, host(pr.url), 'link-plain') : `<a class="link-plain" href="#${b.id}">${esc(b.name)}</a>`;
      return `
      <li class="tree__brand">
        <p class="tree__name">${esc(b.name)}</p>
        <p class="tree__task">${esc(b.task)}</p>
        <div class="tree__project">
          <span class="tree__project-name">${esc(pr.name)}</span>
          ${statusTag(pr)}
        </div>
        <p class="tree__link">${link}</p>
      </li>`;
    })
    .join('');
  return `
  <section class="section section--light group" id="gruppe" aria-labelledby="gruppe-titel">
    <div class="wrap group__grid">
      <header class="group__head">
        <p class="eyebrow">Die Gruppe</p>
        <h2 class="display" id="gruppe-titel">Erst die Arbeit. Dann das Wort.</h2>
      </header>
      <ol class="principles">
        ${group.principles.map((p, i) => `<li class="principles__item"><span class="principles__no" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></li>`).join('')}
      </ol>
      <div class="group__tree">
        <p class="tree__root"><img src="/brand/mint-signatur.svg" alt="${esc(group.name)}" width="1340" height="184"></p>
        <ul class="tree" aria-label="Aufbau der Gruppe">${tree}</ul>
      </div>
    </div>
  </section>`;
}

/* ---------- MHL-Foundation Inc. ---------- */

function renderFoundation(b: Brand): string {
  const pr = b.projects[0];
  const facts = (pr.facts ?? [])
    .map((f) => `<div class="facts__row${f.value ? '' : ' facts__row--open'}"><dt>${esc(f.label)}</dt><dd>${f.value ? esc(f.value) : '–'}</dd></div>`)
    .join('');
  return `
  <section class="section section--dark foundation" id="${b.id}" aria-labelledby="${b.id}-titel">
    <div class="foundation__opener">
      <figure class="foundation__image">
        ${picture('intro-sonde', { sizes: '(min-width: 1000px) 64vw, 100vw', cls: 'fill' })}
        ${credit('intro-sonde')}
      </figure>
      <header class="foundation__head">
        <p class="eyebrow eyebrow--brand"><img class="brand-mark" src="${b.logo!.src}" alt="" width="${b.logo!.width}" height="${b.logo!.height}">${esc(b.name)}</p>
        <h2 class="display" id="${b.id}-titel">${esc(pr.title)}</h2>
        <p class="foundation__status">${statusTag(pr)}</p>
      </header>
    </div>
    <div class="wrap foundation__body">
      <div class="prose">
        <p>Die ${esc(b.name)} entwickelt einen Ballon, der die Wetterschicht hinter sich lassen soll: hinauf in die Stratosphäre, wo der Himmel dunkel wird.</p>
        <p>Hülle, Leine, Nutzlast. Das Prinzip ist alt, die Ausführung ist unsere. Entwurf, Bau und Erprobung bleiben vollständig in der Hand der Foundation.</p>
        <p>Über Starttermin, Nutzlast und Ziel sprechen wir, wenn der Ballon zurück ist.</p>
      </div>
      <aside class="facts" aria-labelledby="${b.id}-steckbrief">
        <h3 class="eyebrow" id="${b.id}-steckbrief">Stand der Dinge</h3>
        <dl>${facts}</dl>
      </aside>
    </div>
    <figure class="foundation__wide">
      ${picture('ballon-start', { sizes: '100vw', cls: 'fill' })}
      ${credit('ballon-start')}
    </figure>
  </section>`;
}

/* ---------- MHL-Interactive / Scriptavelle ---------- */

function paperVars(): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  const line = (n: number) => PAPER.firstLine + n * PAPER.pitch;
  return [
    `--pitch:${PAPER.pitch}`,
    `--lw:${PAPER.lineWidth}`,
    `--line-0:${line(0)}`,
    `--line-typed:${line(PAPER.typedLine)}`,
    `--line-between:${line(PAPER.handLine - 1)}`,
    `--line-hand:${line(PAPER.handLine)}`,
    `--text-left-wide:${PAPER.textLeft - PAPER.wide.x0}`,
    `--text-left-narrow:${PAPER.textLeft - PAPER.narrow.x0}`,
    `--w-wide:${PAPER.wide.width}`,
    `--h-wide:${PAPER.wide.height}`,
    `--w-narrow:${PAPER.narrow.width}`,
    `--h-narrow:${PAPER.narrow.height}`,
    `--off-wide:${r(continuationOffset(PAPER.wide.height))}`,
    `--off-narrow:${r(continuationOffset(PAPER.narrow.height))}`,
    `--margin-x:${PAPER.marginX - PAPER.wide.x0}`,
  ].join(';');
}

function renderInteractive(b: Brand): string {
  const pr = b.projects[0];
  return `
  <section class="interactive" id="${b.id}" aria-labelledby="${b.id}-titel">
    <figure class="paper" aria-labelledby="papier-legende">
      <div class="paper__sheet" style="${paperVars()}">
        ${picture('scriptavelle-blatt', { sizes: '100vw', cls: 'paper__img', narrow: { id: 'scriptavelle-blatt-hoch', maxWidth: PAPER.narrowMax } })}
        <div class="paper__more" aria-hidden="true"></div>
        <p class="paper__typed"><span class="paper__tag paper__tag--typed">Getippt<span class="sr-only">:</span></span> <span class="paper__typed-text">${esc(sampleSentence)}</span></p>
        <p class="paper__tag paper__tag--hand" id="papier-legende"><span class="tag-kurz">Scriptavelle</span><span class="tag-lang">Als Handschrift mit Scriptavelle</span><span class="sr-only">: ${esc(sampleSentence)} (Bild)</span></p>
      </div>
      <figcaption class="sr-only">${esc(photos['scriptavelle-blatt'].caption)}</figcaption>
    </figure>
    <div class="section section--light interactive__body">
      <div class="wrap interactive__grid">
        <header class="interactive__head">
          <p class="eyebrow">${esc(b.name)}</p>
          <h2 class="display" id="${b.id}-titel">${esc(pr.name)}<span class="display__sub">${esc(pr.title)}</span></h2>
          <p class="interactive__logo"><img src="${b.logo!.src}" alt="${esc(b.logo!.alt)}" width="${b.logo!.width}" height="${b.logo!.height}"></p>
        </header>
        <div class="prose interactive__text">
          <p>Scriptavelle setzt getippten Text als Handschrift auf digitales Papier. Linien, Rand und Strich, so wie ein Mensch schreibt. Auch Formeln.</p>
          <p>Das Ergebnis ist ein PDF, gemacht für das iPad. Was oben zu sehen ist, ist ein unveränderter Ausschnitt aus einem solchen Blatt.</p>
          <p class="interactive__cta">${external(pr.url!, pr.linkLabel!)} <span class="interactive__url">${host(pr.url!)}</span></p>
        </div>
        <ol class="steps" aria-label="So entsteht ein Blatt">
          <li class="steps__item"><span class="steps__no" aria-hidden="true">01</span><h3>Text</h3><p>Tippen oder einfügen. Formeln als LaTeX, etwa <code>\\(x^2+1\\)</code>.</p></li>
          <li class="steps__item"><span class="steps__no" aria-hidden="true">02</span><h3>Hand</h3><p>Schreibstil und Papier wählen. Die Vorschau zeigt das Blatt sofort.</p></li>
          <li class="steps__item"><span class="steps__no" aria-hidden="true">03</span><h3>PDF</h3><p>Vektorbasiert exportieren. Schrift und Linien bleiben bei jedem Zoom scharf.</p></li>
          <li class="steps__item"><span class="steps__no" aria-hidden="true">04</span><h3>iPad</h3><p>In der Notiz-App weiterschreiben. Für Goodnotes gibt es einen eigenen Export.</p></li>
        </ol>
        <figure class="formula">
          <p class="formula__typed"><span class="formula__label">Getippt</span><code>Die Lösungsformel: \\(x_{1,2} = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}\\)</code></p>
          <div class="formula__sheet">${picture('scriptavelle-formel', { sizes: '(min-width: 1000px) 46vw, 92vw', cls: 'formula__img' })}</div>
          ${credit('scriptavelle-formel')}
        </figure>
      </div>
    </div>
  </section>`;
}

/* ---------- generische Marke (für spätere Ergänzungen) ---------- */

function renderGenericBrand(b: Brand): string {
  const pr = b.projects[0];
  return `
  <section class="section section--light generic" id="${b.id}" aria-labelledby="${b.id}-titel">
    <div class="wrap group__grid">
      <header class="group__head">
        <p class="eyebrow">${esc(b.name)}</p>
        <h2 class="display" id="${b.id}-titel">${esc(pr?.title ?? b.name)}</h2>
        ${pr ? `<p>${statusTag(pr)}</p>` : ''}
      </header>
      <div class="prose">
        ${(b.paragraphs ?? [`Die ${b.name} ${b.task}`]).map((p) => `<p>${esc(p)}</p>`).join('')}
        ${pr?.url ? `<p>${external(pr.url, pr.linkLabel ?? `${pr.name} öffnen`)}</p>` : ''}
      </div>
      ${b.photo ? `<figure class="generic__image">${picture(b.photo, { sizes: '(min-width: 1000px) 60vw, 100vw' })}${credit(b.photo)}</figure>` : ''}
    </div>
  </section>`;
}

/* ---------- Abschluss & Footer ---------- */

function renderClosing(): string {
  return `
  <section class="closing" aria-label="Abschluss">
    <figure class="closing__figure">
      ${picture('cochem-nebel', { sizes: '100vw', cls: 'fill' })}
      <div class="closing__sign"><img src="/brand/mint-signatur.svg" alt="${esc(group.name)}" width="1340" height="184"><p class="closing__line">${esc(group.closing)}</p></div>
      ${credit('cochem-nebel')}
    </figure>
  </section>`;
}

function renderFooter(): string {
  const credits = [...usedPhotos]
    .filter((id) => photos[id].license !== 'eigenes Material')
    .reduce<string[]>((acc, id) => (acc.some((x) => photos[x].source === photos[id].source) ? acc : [...acc, id]), [])
    .map((id) => {
      const p = photos[id];
      return `<li>${esc(p.caption)} Foto: ${esc(p.credit)}, <a href="${p.source}" rel="noopener">Quelle</a>, Lizenz <a href="${p.licenseUrl}" rel="noopener">${esc(p.license)}</a>; ${esc(p.changes)}.</li>`;
    })
    .join('');
  const sv = brands.find((b) => b.id === 'mhl-interactive')?.projects[0];
  return `
  <footer class="site-footer">
    <div class="wrap site-footer__grid">
      <p class="site-footer__sign"><img src="/brand/mint-signatur-nacht.svg" alt="${esc(group.name)}" width="1340" height="184"></p>
      <div class="site-footer__col">
        <h2 class="eyebrow">Marken</h2>
        <ul>${brands.map((b) => `<li><a href="#${b.id}">${esc(b.name)}</a><span>${esc(b.projects.map((p) => p.name).join(', '))}</span></li>`).join('')}</ul>
      </div>
      <div class="site-footer__col">
        <h2 class="eyebrow">Navigation</h2>
        <ul>${navItems.map((n) => `<li><a href="#${n.id}">${esc(n.label)}</a></li>`).join('')}</ul>
      </div>
      <div class="site-footer__col">
        <h2 class="eyebrow">Online</h2>
        <ul>${sv?.url ? `<li>${external(sv.url, sv.linkLabel ?? sv.name, 'link-plain')}<span>${host(sv.url)}</span></li>` : ''}</ul>
      </div>
      <div class="site-footer__credits" id="bildnachweis">
        <h2 class="eyebrow">Bildnachweis</h2>
        <ul>${credits}</ul>
        <p>Schriften: Syne und IBM Plex Mono, SIL Open Font License 1.1.</p>
      </div>
      <p class="site-footer__base">${esc(group.name)} · ${esc(brands.map((b) => b.name).join(' · '))} · ${esc(group.place)}</p>
    </div>
  </footer>`;
}

export function renderBody(): string {
  usedPhotos.clear();
  const sections = brands
    .map((b) => (b.layout === 'foundation' ? renderFoundation(b) : b.layout === 'interactive' ? renderInteractive(b) : renderGenericBrand(b)))
    .join('');
  return `${renderIntroTemplate()}${renderHeader()}
  <main>${renderHero()}${renderGroup()}${sections}${renderClosing()}</main>
  ${renderFooter()}`;
}
