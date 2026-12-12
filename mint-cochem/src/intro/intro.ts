// Eröffnung „Kante – Ballon – Punkt“ (ca. 6,5 s, lautlos, jederzeit überspringbar)
//
//   0,00–2,00 s  Einstellung 1: helle Ballonkante vor fast schwarzem Himmel, langsame Fahrt entlang der Kontur
//   2,00–3,50 s  Einstellung 2: Ballon mit Schnur und Sonde (harter Schnitt)
//   3,50–4,65 s  Einstellung 3: heller Ballon im dunklen Himmel; das Bild zieht sich zusammen, bis der Ballon
//                exakt auf Position und (2,4-fache) Größe des ersten Markenpunkts kommt
//   4,65 s       Match-Cut: Ballon → Punkt 1 der Wortmarke; Punkt 1 schrumpft auf seine Größe,
//                die übrigen drei Zeichen, MINT und COCHEM vervollständigen das unveränderte Logo
//   5,55–5,80 s  Logo steht
//   5,80–6,50 s  Schwarz blendet aus, darunter liegt die fertige Titelansicht; das Logo bleibt stehen
//
// Technik: Web Animations API auf Fotos (transform/opacity) und dem geklonten Titel-Logo.
import photosJson from '../data/photos.json';
import type { IntroEndReason, PlayIntro } from './types';

export const TIMELINE = {
  cut2: 2000,
  cut3: 3500,
  match: 4650,
  logoDone: 5550,
  reveal: 5800,
  end: 6500,
};

const BALLOON = photosJson.photos['titel-ballon'].balloon; // Ballon im Titelbild: Mittelpunkt (Anteile) und Radius (Anteil der Breite)
const MATCH_SCALE = 2.4; // Ballon-Radius beim Schnitt, als Vielfaches des Punktradius
const SKIP_FADE = 220;

export const playIntro: PlayIntro = ({ root, heroLogo }) => {
  let resolve!: (r: IntroEndReason) => void;
  const finished = new Promise<IntroEndReason>((r) => (resolve = r));
  const anims: Animation[] = [];
  const timers: number[] = [];
  let ended = false;

  const stage = root.querySelector<HTMLElement>('.intro__stage')!;
  const shots = [1, 2, 3].map((n) => root.querySelector<HTMLElement>(`[data-shot="${n}"]`)!);
  const imgs = shots.map((s) => s.querySelector('img')!);
  const markBox = root.querySelector<HTMLElement>('.intro__mark')!;
  const skipBtn = root.querySelector<HTMLButtonElement>('.intro__skip')!;
  const startSize = { w: innerWidth, h: innerHeight };

  const end = (reason: IntroEndReason) => {
    if (ended) return;
    ended = true;
    timers.forEach(clearTimeout);
    removeListeners();
    if (reason === 'complete') {
      root.remove();
      resolve(reason);
      return;
    }
    root.dataset.state = 'ende'; // sofort durchlässig für Zeiger, Scrollen und Links
    anims.forEach((a) => a.pause());
    const fade = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SKIP_FADE, easing: 'ease-out', fill: 'forwards' });
    const done = () => {
      root.remove();
      resolve(reason);
    };
    fade.finished.then(done, done);
  };

  /* ---------- Bedienung: jederzeit überspringen ---------- */
  const onSkip = () => end('skip');
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab' || e.key === 'Shift' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target === skipBtn && (e.key === 'Enter' || e.key === ' ')) return; // Knopf löst selbst aus
    end('skip');
  };
  const onResize = () => {
    if (Math.abs(innerWidth - startSize.w) > 2 || Math.abs(innerHeight - startSize.h) > 140) end('interrupted');
  };
  const onHidden = () => document.visibilityState === 'hidden' && end('interrupted');
  skipBtn.addEventListener('click', onSkip);
  stage.addEventListener('pointerdown', onSkip);
  addEventListener('wheel', onSkip, { passive: true });
  addEventListener('touchmove', onSkip, { passive: true });
  addEventListener('keydown', onKey);
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onHidden);
  function removeListeners() {
    skipBtn.removeEventListener('click', onSkip);
    stage.removeEventListener('pointerdown', onSkip);
    removeEventListener('wheel', onSkip);
    removeEventListener('touchmove', onSkip);
    removeEventListener('keydown', onKey);
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onHidden);
  }

  if (scrollY > 4) {
    end('interrupted');
    return { finished, skip: onSkip };
  }

  /* ---------- Laden: erstes Bild muss sofort da sein, sonst direkt Titelansicht ---------- */
  const loaded = (img: HTMLImageElement) =>
    new Promise<void>((res, rej) => {
      const ok = () => img.decode().then(res, res);
      if (img.complete) return img.naturalWidth ? ok() : rej(new Error('Bild fehlt'));
      img.addEventListener('load', ok, { once: true });
      img.addEventListener('error', () => rej(new Error('Bild fehlt')), { once: true });
    });
  const isReady = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
  const budget = Math.max(350, 2400 - performance.now());
  const timeout = new Promise<'timeout'>((r) => timers.push(window.setTimeout(() => r('timeout'), budget)));
  imgs.slice(1).forEach((i) => loaded(i).catch(() => {}));

  Promise.race([loaded(imgs[0]).then(() => 'ok' as const), timeout])
    .then((r) => (r === 'ok' ? start() : end('timeout')))
    .catch(() => end('error'));

  /* ---------- Ablauf ---------- */
  function start() {
    if (ended) return;
    root.dataset.state = 'laeuft';
    const T = TIMELINE;
    const add = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => anims.push(el.animate(k, { fill: 'both', ...o }));
    const cutIn = (el: Element, at: number) => add(el, [{ opacity: 0 }, { opacity: 1 }], { delay: at, duration: 1 });
    // nur vorwärts füllen: sonst überstimmt die (spätere) Ausblendung in ihrer Wartezeit die Einblendung
    const cutOut = (el: Element, at: number) => add(el, [{ opacity: 1 }, { opacity: 0 }], { delay: at, duration: 1, fill: 'forwards' });

    // Logo-Endbild: exakter Klon des Titel-Logos an dessen Position
    const lr = heroLogo.getBoundingClientRect();
    const mark = heroLogo.cloneNode(true) as SVGSVGElement;
    mark.querySelectorAll('[id]').forEach((n) => {
      n.setAttribute('data-part', n.id);
      n.removeAttribute('id');
    });
    Object.assign(markBox.style, { left: `${lr.left}px`, top: `${lr.top}px`, width: `${lr.width}px` });
    markBox.append(mark);
    const part = (p: string) => mark.querySelector<SVGGElement>(`[data-part="${p}"]`)!;
    const vbW = mark.viewBox.baseVal.width || 953;
    const s = lr.width / vbW;
    const d1 = part('punkt-1').getBBox();
    const dot = { x: lr.left + (d1.x + d1.width / 2) * s, y: lr.top + (d1.y + d1.height / 2) * s, r: (d1.width / 2) * s };

    // Einstellung 1: Kante, langsame Fahrt entlang der Rundung
    add(imgs[0], [{ transform: 'scale(1.1) translate(2%, -3%)' }, { transform: 'scale(1.17) translate(-1.5%, 2.5%)' }], { duration: T.cut2, easing: 'cubic-bezier(.45,.05,.55,.95)' });
    cutOut(shots[0], T.cut2);

    // Einstellung 2: Ballon, Schnur, Sonde – ruhiges Zurückziehen
    cutIn(shots[1], T.cut2);
    add(imgs[1], [{ transform: 'scale(1.09)' }, { transform: 'scale(1.0)' }], { delay: T.cut2, duration: T.cut3 - T.cut2, easing: 'cubic-bezier(.2,.6,.3,1)' });
    cutOut(shots[1], T.cut3);

    // Einstellung 3: Ballon zieht sich auf Punkt 1 zusammen (Bild nur verkleinern → bleibt scharf)
    const r0 = Math.max(0.3 * Math.min(innerWidth, innerHeight), dot.r * 6);
    const r1 = dot.r * MATCH_SCALE;
    const ar = (imgs[2].naturalHeight || 2624) / (imgs[2].naturalWidth || 1728);
    const w0 = r0 / BALLOON.r;
    const h0 = w0 * ar;
    const ox = BALLOON.cx * w0;
    const oy = BALLOON.cy * h0;
    Object.assign(imgs[2].style, { width: `${w0}px`, height: `${h0}px`, left: `${dot.x - ox}px`, top: `${dot.y - oy}px`, transformOrigin: `${ox}px ${oy}px` });
    // weiche Vignette um den Ballon, die vor jeder Bildkante ausläuft (keine sichtbaren Bildränder beim Verkleinern)
    const mask = `radial-gradient(ellipse ${2.6 * r0}px ${2.1 * r0}px at ${ox}px ${oy + 0.35 * r0}px, #000 45%, transparent 100%)`;
    imgs[2].style.setProperty('mask-image', mask);
    imgs[2].style.setProperty('-webkit-mask-image', mask);
    const k = r1 / r0;
    const steps = 10; // gleichmäßige Zoomgeschwindigkeit (geometrisch), am Ende abbremsend
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const e = 1 - Math.pow(1 - t, 1.6);
      frames.push({ transform: `scale(${Math.pow(k, e)})`, offset: t });
    }
    cutIn(shots[2], T.cut3);
    add(imgs[2], frames, { delay: T.cut3, duration: T.match - T.cut3, easing: 'linear' });
    cutOut(shots[2], T.match);

    // Match-Cut auf den Punkt, dann vervollständigt sich das Logo
    const p1 = part('punkt-1');
    cutIn(p1, T.match);
    add(p1, [{ transform: `scale(${MATCH_SCALE})` }, { transform: 'scale(1)' }], { delay: T.match, duration: 560, easing: 'cubic-bezier(.16,.84,.3,1)' });
    (
      [
        ['punkt-2', 150],
        ['punkt-3', 240],
        ['ring', 330],
      ] as const
    ).forEach(([p, dt]) => add(part(p), [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'scale(1)' }], { delay: T.match + dt, duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' }));
    add(part('wortmarke'), [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0)' }], { delay: T.match + 300, duration: 560, easing: 'cubic-bezier(.2,.7,.2,1)' });
    add(part('zusatz'), [{ opacity: 0 }, { opacity: 1 }], { delay: T.match + 560, duration: T.logoDone - T.match - 560, easing: 'ease-out' });

    // Übergang in die Titelansicht: nur das Schwarz verschwindet, das Logo bleibt
    add(stage, [{ opacity: 1 }, { opacity: 0 }], { delay: T.reveal, duration: T.end - T.reveal, easing: 'cubic-bezier(.4,0,.2,1)' });
    timers.push(window.setTimeout(() => !ended && (root.dataset.state = 'aufblenden'), T.reveal));

    // Bildmaterial für die späteren Einstellungen muss rechtzeitig da sein
    timers.push(window.setTimeout(() => !isReady(imgs[1]) && end('timeout'), T.cut2 - 120));
    timers.push(window.setTimeout(() => !isReady(imgs[2]) && end('timeout'), T.cut3 - 120));

    const last = anims[anims.length - 1];
    last.finished.then(() => end('complete'), () => {});
  }

  return { finished, skip: onSkip };
};
