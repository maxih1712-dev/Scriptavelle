// Seitenverhalten: Kopfzeile, Navigation, aktiver Abschnitt, Intro-Anbindung.
import type { IntroEndReason } from './intro/types';
import { playIntro } from './intro/intro';

const html = document.documentElement;
const header = document.querySelector<HTMLElement>('.site-header')!;
const nav = document.querySelector<HTMLElement>('.site-nav')!;
const toggle = nav.querySelector<HTMLButtonElement>('.site-nav__toggle')!;
const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[data-nav]')];

/* Kopfzeile: transparent über dem Titelbild, danach mit Fläche */
const hero = document.querySelector<HTMLElement>('.hero')!;
const setHeaderState = () => {
  header.dataset.state = window.scrollY > hero.offsetHeight - header.offsetHeight - 40 ? 'unten' : 'oben';
};
setHeaderState();
window.addEventListener('scroll', setHeaderState, { passive: true });
window.addEventListener('resize', setHeaderState);

/* Menü auf schmalen Bildschirmen */
const closeMenu = () => {
  delete nav.dataset.open;
  toggle.setAttribute('aria-expanded', 'false');
};
toggle.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(open));
  if (open) nav.dataset.open = '';
  else delete nav.dataset.open;
});
links.forEach((a) => a.addEventListener('click', closeMenu));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.dataset.open !== undefined) {
    closeMenu();
    toggle.focus();
  }
});

/* Aktiver Navigationspunkt (Glut-Punkt) */
const sections = links.map((a) => document.getElementById(a.dataset.nav!)).filter(Boolean) as HTMLElement[];
const setActive = () => {
  const line = window.innerHeight * 0.38;
  let current: string | null = null;
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    if (r.top <= line && r.bottom > line) current = s.id;
  }
  links.forEach((a) => (a.dataset.nav === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
};
setActive();
window.addEventListener('scroll', setActive, { passive: true });

/* Direktlink: nach dem Laden der Schriften erneut ausrichten, falls sich die Höhen verschoben haben
   (nur solange niemand selbst gescrollt hat). */
const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
if (target) {
  let userScrolled = false;
  const mark = () => (userScrolled = true);
  ['wheel', 'touchstart', 'keydown'].forEach((e) => window.addEventListener(e, mark, { once: true, passive: true }));
  document.fonts.ready.then(() => {
    if (!userScrolled && Math.abs(target.getBoundingClientRect().top) > 4) target.scrollIntoView({ block: 'start' });
  });
}
// sanftes Scrollen für Klicks in der Navigation erst ab jetzt
requestAnimationFrame(() => setTimeout(() => html.classList.add('bereit'), 0));
window.addEventListener('resize', setActive);

/* Intro: nur wenn der Kopf-Schnipsel es angemeldet hat (erste Sitzung,
   keine reduzierte Bewegung, kein Direktlink, ?intro=1 erzwingt). */
type IntroStatus = { state: 'none' | 'running' | IntroEndReason };
const status: IntroStatus = { state: 'none' };
(window as unknown as { __mintIntro: IntroStatus }).__mintIntro = status;

const finishIntro = (reason: IntroEndReason) => {
  status.state = reason;
  html.classList.remove('intro-pending');
  html.classList.add('intro-done');
  document.dispatchEvent(new CustomEvent('mint:intro-end', { detail: { reason } }));
};

const root = document.getElementById('intro');
if (root && html.classList.contains('intro-pending')) {
  status.state = 'running';
  try {
    sessionStorage.setItem('mint-intro', 'gesehen');
  } catch {
    /* privat/gesperrt: Intro läuft trotzdem nur bei diesem Aufruf */
  }
  const heroLogo = document.querySelector<SVGSVGElement>('.hero__logo svg')!;
  try {
    playIntro({ root, heroLogo }).finished.then(finishIntro);
  } catch {
    root.remove();
    finishIntro('error');
  }
}
