// Eröffnungsanimation (Scriptavelle 2.0)
//
// Szene 1  Das MHL-Monogramm erscheint silbern mit „MHL INTERACTIVE“, ein Lichtreflex läuft darüber.
// Szene 2  Ein Stift schreibt „Scriptavelle“ entlang der echten Schreiblinien der Wortmarke.
// Szene 3  „Your words.“ / „Your style.“ – dann schrumpft die Wortmarke in das Logo der Navigation.
//
// Vollständig ≈ 7,9 s (erster Besuch), Kurzfassung ≈ 3,5 s (spätere Besuche).
// Reduzierte Bewegung: nur ruhige Überblendungen, kein Stift, kein Flug.
// Im Weihnachtsmodus fällt leichter Schnee (nie bei reduzierter Bewegung).
// Eine GSAP-Zeitleiste steuert alles; die Schreibpfade stammen aus introPen.ts.

import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { WORD } from './introWord';
import { PEN_STROKES } from './introPen';
import { MONOGRAM_D, pathD, toPts, type Pt } from './introGeo';
import { playIntroSound } from './sound';

export type IntroPlayMode = 'full' | 'short';

const WORD_SCALE = 820 / WORD.adv;
const WORD_X = 600 - 410;
const WORD_Y = 300;

/** Zeitpunkte in Sekunden. */
interface Timing {
  short: boolean;
  monoIn: number;
  monoDur: number;
  glint: number;
  glintDur: number;
  monoOut: number;
  word: number;
  write: number;
  claim: number;
  claimGap: number;
  out: number;
  end: number;
}
export const FULL_TIMING: Timing = { short: false, monoIn: 0.2, monoDur: 0.95, glint: 0.85, glintDur: 1.15, monoOut: 2.2, word: 2.65, write: 2.25, claim: 4.95, claimGap: 0.45, out: 7.05, end: 7.9 };
export const SHORT_TIMING: Timing = { short: true, monoIn: 0.05, monoDur: 0.45, glint: 0.2, glintDur: 0.55, monoOut: 0.95, word: 1.2, write: 1.05, claim: 2.2, claimGap: 0.18, out: 2.75, end: 3.5 };
const timing = (mode: IntroPlayMode) => (mode === 'short' ? SHORT_TIMING : FULL_TIMING);

/**
 * Tatsächliche Ausdehnung eines Textes (nicht seiner Box, die z. B. in einer Flex-Spalte
 * breiter gezogen sein kann) samt Grundlinie aus den Schriftmetriken.
 */
let metricCtx: CanvasRenderingContext2D | null = null;
function textBox(n: HTMLElement): { left: number; top: number; width: number; height: number; baseline: number } | null {
  const range = document.createRange();
  range.selectNodeContents(n);
  const b = range.getBoundingClientRect();
  if (!b.width || !b.height) return null;
  let baseline = b.top + b.height * 0.8;
  try {
    const cs = getComputedStyle(n);
    metricCtx ??= document.createElement('canvas').getContext('2d');
    if (metricCtx) {
      metricCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = metricCtx.measureText(n.textContent ?? '');
      const asc = m.fontBoundingBoxAscent;
      const desc = m.fontBoundingBoxDescent;
      if (asc > 0 && desc >= 0) baseline = b.top + (asc * b.height) / (asc + desc);
    }
  } catch {
    /* Schätzung reicht */
  }
  return { left: b.left, top: b.top, width: b.width, height: b.height, baseline };
}

/** Bildausschnitt: Inhalt zentriert, passt auf Hoch- und Querformat (auch Split View). */
function viewBoxFor(w: number, h: number): [number, number, number, number] {
  const s = w < h ? Math.min(w / 1080, h / 760) : Math.min(w / 1320, h / 760);
  const vw = w / s;
  const vh = h / s;
  return [600 - vw / 2, 300 - vh / 2, vw, vh];
}

const removeCover = () => document.documentElement.removeAttribute('data-intro');

export default function CineIntro({ mode, sound, festive, onDone, onStart }: { mode: IntroPlayMode; sound?: boolean; festive?: boolean; onDone: () => void; onStart?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const skipRef = useRef<() => void>(() => undefined);
  const doneRef = useRef(onDone);
  const startRef = useRef(onStart);
  useLayoutEffect(() => {
    doneRef.current = onDone;
    startRef.current = onStart;
  });

  useLayoutEffect(() => {
    const el = root.current!;
    const q = <T extends Element>(s: string) => [...el.querySelectorAll<T>(s)];
    const svg = el.querySelector('svg')!;
    const fly = el.querySelector<HTMLElement>('.cine-fly')!;
    const monoG = el.querySelector<SVGGElement>('.cine-mono')!;
    const studio = el.querySelector<SVGTextElement>('.cine-studio')!;
    const glint = el.querySelector<SVGLinearGradientElement>('#cineGlint')!;
    const wordG = el.querySelector<SVGGElement>('.cine-word')!;
    const inkG = el.querySelector<SVGGElement>('.cine-word-ink')!;
    const solidG = el.querySelector<SVGGElement>('.cine-word-solid')!;
    const solidEls = q<SVGPathElement>('.cine-word-solid path');
    const maskEls = q<SVGPathElement>('#cineWordMask path');
    const claims = q<SVGTextElement>('.cine-claim');
    const pen = el.querySelector<SVGGElement>('.cine-pen')!;
    const penBody = el.querySelector<SVGGElement>('.cine-pen-body')!;
    const snowG = el.querySelector<SVGGElement>('.cine-snow')!;
    const skipBtn = el.querySelector<HTMLElement>('.cine-skip')!;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const T = timing(mode);
    let vb = viewBoxFor(window.innerWidth, window.innerHeight);
    svg.setAttribute('viewBox', vb.join(' '));
    const onResize = () => {
      vb = viewBoxFor(window.innerWidth, window.innerHeight);
      svg.setAttribute('viewBox', vb.join(' '));
    };
    window.addEventListener('resize', onResize);

    // Ziel des Schlussflugs (Schriftzug der Navigation); während des Flugs ausgeblendet
    let flyTarget: HTMLElement | null = null;
    const restoreTarget = () => {
      if (flyTarget) gsap.set(flyTarget, { clearProps: 'opacity' });
    };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      removeCover();
      restoreTarget();
      doneRef.current();
    };
    const tl = gsap.timeline({ paused: true, onComplete: finish });

    // Schreibpfade der Wortmarke (Schrifteinheiten → Bühne)
    const toStage = (p: Pt): Pt => [WORD_X + p[0] * WORD_SCALE, WORD_Y + p[1] * WORD_SCALE];
    const strokes = PEN_STROKES.flatMap((g, gi) =>
      g.map((s) => {
        const pts = toPts(s.p);
        const cum = [0];
        for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        return { gi, pts, cum, len: cum[cum.length - 1] };
      }),
    );
    const pointAt = (s: (typeof strokes)[number], l: number): Pt => {
      const { pts, cum } = s;
      let k = 1;
      while (k < cum.length - 1 && cum[k] < l) k++;
      const span = cum[k] - cum[k - 1] || 1;
      const u = Math.min(1, Math.max(0, (l - cum[k - 1]) / span));
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * u, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * u];
    };

    gsap.set([monoG, studio, pen, ...claims], { opacity: 0 });
    gsap.set(solidEls, { opacity: 0 });
    // Strich liegt anfangs ganz vor dem Pfadanfang (sonst zeichnet die runde Kappe einen Punkt)
    strokes.forEach((s, i) => gsap.set(maskEls[i], { attr: { 'stroke-dasharray': `${(s.len + 2).toFixed(1)} ${(s.len + 400).toFixed(1)}`, 'stroke-dashoffset': s.len + 3 } }));

    // ------------------------------------------------------------ Schnee (Weihnachtsmodus)
    const flakes: SVGCircleElement[] = [];
    if (festive && !reduce) {
      const NS = 'http://www.w3.org/2000/svg';
      for (let i = 0; i < 46; i++) {
        const c = document.createElementNS(NS, 'circle');
        const r = 1.6 + Math.random() * 3.2;
        c.setAttribute('r', r.toFixed(1));
        c.setAttribute('fill', '#ffffff');
        c.setAttribute('opacity', (0.35 + Math.random() * 0.5).toFixed(2));
        snowG.appendChild(c);
        flakes.push(c);
        const x0 = vb[0] + Math.random() * vb[2];
        const fall = () => {
          const dur = 4 + Math.random() * 4;
          gsap.fromTo(
            c,
            { attr: { cx: x0 + (Math.random() - 0.5) * 80, cy: vb[1] - 20 } },
            { attr: { cx: `+=${(Math.random() - 0.5) * 120}`, cy: vb[1] + vb[3] + 20 }, duration: dur, ease: 'none', onComplete: fall },
          );
        };
        // Startposition irgendwo im Bild, damit nicht alle Flocken oben beginnen
        gsap.set(c, { attr: { cx: x0, cy: vb[1] + Math.random() * vb[3] } });
        gsap.to(c, { attr: { cy: vb[1] + vb[3] + 20 }, duration: 2 + Math.random() * 5, ease: 'none', onComplete: fall });
      }
    }

    if (reduce) {
      // Ruhige Fassung ohne Bewegung: nur Überblendungen
      const k = T.short ? 0.55 : 1;
      gsap.set(inkG, { opacity: 0 });
      gsap.set(solidEls, { opacity: 1 });
      gsap.set(solidG, { opacity: 0 });
      tl.to([monoG, studio], { opacity: 1, duration: 0.7 * k, ease: 'sine.inOut' }, 0.1)
        .to([monoG, studio], { opacity: 0, duration: 0.55 * k, ease: 'sine.inOut' }, 1.85 * k)
        .to([solidG, ...claims], { opacity: 1, duration: 0.7 * k, ease: 'sine.inOut' }, 2.3 * k)
        .call(removeCover, [], 4.2 * k)
        .to(el, { opacity: 0, duration: 0.6, ease: 'sine.inOut' }, 4.2 * k);
    } else {
      buildMonogram();
      buildWord();
    }

    // ================================================================ Monogramm
    function buildMonogram() {
      tl.fromTo(monoG, { opacity: 0, scale: 0.94, transformOrigin: '600px 260px' }, { opacity: 1, scale: 1, duration: T.monoDur, ease: 'power2.inOut' }, T.monoIn)
        .fromTo(studio, { opacity: 0, attr: { 'letter-spacing': T.short ? 22 : 26 } }, { opacity: 1, attr: { 'letter-spacing': 14 }, duration: T.monoDur + 0.2, ease: 'power2.inOut' }, T.monoIn + 0.1)
        .fromTo(glint, { attr: { gradientTransform: 'translate(0 0)' } }, { attr: { gradientTransform: 'translate(640 0)' }, duration: T.glintDur, ease: 'sine.inOut' }, T.glint)
        .to([monoG, studio], { opacity: 0, scale: 1.02, duration: T.short ? 0.25 : 0.5, ease: 'power2.inOut' }, T.monoOut);
    }

    // ================================================================ Wortmarke + Übergang
    function buildWord() {
      const W0 = T.word;
      if (sound) tl.call(() => playIntroSound(T.short ? 0.8 : 1.2), [], W0);
      // Zeitplan: Tinte mit gleichmäßigem Tempo, Luftwege (Stift abgehoben) schneller
      type Seg = { ink: true; s: number; t0: number; t1: number } | { ink: false; a: Pt; b: Pt; t0: number; t1: number };
      const AIR = 2.2;
      const air = (i: number) => {
        const a = strokes[i - 1].pts[strokes[i - 1].pts.length - 1];
        const b = strokes[i].pts[0];
        return { a, b, d: Math.max(40, Math.hypot(b[0] - a[0], b[1] - a[1])) / AIR };
      };
      let total = 0;
      for (let i = 0; i < strokes.length; i++) total += strokes[i].len + (i ? air(i).d : 0);
      const k = T.write / total;
      const segs: Seg[] = [];
      let t = W0;
      for (let i = 0; i < strokes.length; i++) {
        if (i) {
          const { a, b, d } = air(i);
          segs.push({ ink: false, a, b, t0: t, t1: t + d * k });
          t += d * k;
        }
        const d = strokes[i].len * k;
        segs.push({ ink: true, s: i, t0: t, t1: t + d });
        t += d;
      }
      const penEnd = t;
      const glyphDone = PEN_STROKES.map((_, gi) => {
        let last = W0;
        for (const s of segs) if (s.ink && strokes[s.s].gi === gi) last = s.t1;
        return last;
      });
      const soft = gsap.parseEase('sine.inOut');
      const strokeEase = (u: number) => 0.55 * u + 0.45 * soft(u);
      const placePen = (p: Pt, lift: number) => {
        const [x, y] = toStage(p);
        pen.setAttribute('transform', `translate(${x.toFixed(1)} ${(y - lift * 9).toFixed(1)})`);
        penBody.setAttribute('transform', `rotate(${(28 - lift * 4).toFixed(1)})`);
      };
      const render = (now: number) => {
        let penP: Pt | null = null;
        let lift = 0;
        for (const s of segs) {
          const u = Math.min(1, Math.max(0, (now - s.t0) / (s.t1 - s.t0)));
          if (s.ink) {
            const st = strokes[s.s];
            const e = strokeEase(u);
            maskEls[s.s].setAttribute('stroke-dashoffset', ((st.len + 3) * (1 - e)).toFixed(2));
            if (now >= s.t0 && now <= s.t1) penP = pointAt(st, st.len * e);
          } else if (now >= s.t0 && now <= s.t1) {
            const e = soft(u);
            penP = [s.a[0] + (s.b[0] - s.a[0]) * e, s.a[1] + (s.b[1] - s.a[1]) * e];
            lift = Math.sin(Math.PI * u);
          }
        }
        // fertige Buchstaben bekommen ihre exakte Form (Serifen, feine Enden)
        glyphDone.forEach((d, gi) => solidEls[gi].setAttribute('opacity', Math.min(1, Math.max(0, (now - d) / 0.32)).toFixed(3)));
        if (penP) placePen(penP, lift);
      };
      const clock = { t: W0 };
      const first = strokes[0].pts[0];
      tl.call(() => placePen([first[0] + 60, first[1] - 90], 1), [], W0 - (T.short ? 0.25 : 0.5))
        .to(pen, { opacity: 1, duration: T.short ? 0.2 : 0.42, ease: 'sine.inOut' }, W0 - (T.short ? 0.22 : 0.45))
        .to(clock, { t: penEnd + 0.25, duration: penEnd + 0.25 - W0, ease: 'none', onUpdate: () => render(clock.t) }, W0)
        .to(pen, { opacity: 0, duration: T.short ? 0.3 : 0.5, ease: 'sine.inOut' }, penEnd + 0.04);
      claims.forEach((c, i) => tl.fromTo(c, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: T.short ? 0.45 : 0.8, ease: 'power2.inOut' }, T.claim + i * T.claimGap));

      // Übergang: Wortmarke schrumpft in das Logo der Navigation, die Seite erscheint.
      // Wortmarke einmal ohne Flug-Transformation vermessen; das Ziel dagegen in jedem Bild,
      // denn die Navigation kann sich noch ändern (z. B. wenn ihre Webschrift nachlädt).
      let wordBox: DOMRect | null = null;
      let picked = false;
      let flyColor = '#1f2d78';
      const pickTarget = (): HTMLElement | null => {
        // bevorzugt der Schriftzug in der Navigation, sonst das Logo-Symbol
        const cands = [...document.querySelectorAll<HTMLElement>('.brand-name'), ...document.querySelectorAll<HTMLElement>('.brand-mark')].filter((n) => !el.contains(n));
        for (const c of cands) {
          const r = c.getBoundingClientRect();
          const shown = (c as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility?.({ opacityProperty: true }) ?? true;
          if (shown && r.width > 4 && r.height > 4 && r.top > -4 && r.bottom < 160 && r.left >= -2 && r.right <= window.innerWidth + 2) {
            flyColor = getComputedStyle(c).color || flyColor;
            return c;
          }
        }
        return null;
      };
      const flyTo = () => {
        if (!wordBox) wordBox = wordG.getBoundingClientRect();
        if (!picked) {
          picked = true;
          flyTarget = pickTarget();
          // gemeinsames Element: das Original erscheint erst, wenn die Wortmarke angekommen ist
          if (flyTarget) gsap.set(flyTarget, { opacity: 0 });
        }
        const word = wordBox;
        if (!flyTarget || !word.width) return { x: 0, y: -24, k: 0.96, color: '#ffffff', found: false };
        const box = flyTarget.getBoundingClientRect();
        const isText = box.width > box.height * 2;
        const target = isText ? textBox(flyTarget) ?? { ...box.toJSON(), baseline: box.top + box.height * 0.8 } : box;
        // an Grundlinie und linker Kante des Textes ausrichten (Wortmarke: Grundlinie bei 78 % der Höhe)
        const kk = isText ? target.width / word.width : (target.height * 1.6) / word.height;
        const base = word.top + word.height * 0.784;
        if (isText) return { x: target.left - kk * word.left, y: (target as { baseline: number }).baseline - kk * base, k: kk, color: flyColor, found: true };
        const cx = target.left + target.width / 2;
        const cy = target.top + target.height / 2;
        return { x: cx - kk * (word.left + word.width / 2), y: cy - kk * (word.top + word.height / 2), k: kk, color: flyColor, found: true };
      };
      const O = T.out;
      const flyP = { p: 0 };
      let tintFn: ((u: number) => string) | null = null;
      const tint = (u: number) => (tintFn ??= gsap.utils.interpolate('#ffffff', flyTo().color))(u);
      const flyDur = T.end - O - 0.12;
      tl.call(removeCover, [], O)
        .to(skipBtn, { opacity: 0, duration: 0.3, ease: 'sine.inOut' }, O)
        .to(claims, { opacity: 0, y: -6, duration: T.short ? 0.3 : 0.4, ease: 'power2.inOut' }, O)
        .to(snowG, { opacity: 0, duration: 0.5, ease: 'sine.inOut' }, O)
        .to(el, { backgroundColor: 'rgba(0,0,0,0)', duration: flyDur * 0.85, ease: 'power2.inOut' }, O + 0.05)
        .to(
          flyP,
          {
            p: 1,
            duration: flyDur,
            ease: 'power3.inOut',
            onUpdate: () => {
              // Ziel erst beim Start vermessen (Seite liegt fertig darunter)
              if (!wordBox) gsap.set(fly, { x: 0, y: 0, scale: 1, transformOrigin: '0 0' });
              const g = flyTo();
              const p = flyP.p;
              gsap.set(fly, { x: g.x * p, y: g.y * p, scale: 1 + (g.k - 1) * p, transformOrigin: '0 0' });
              const c = tint(Math.min(1, Math.max(0, (p - 0.15) / 0.7)));
              inkG.setAttribute('fill', c);
              solidG.setAttribute('fill', c);
            },
          },
          O,
        )
        .to(wordG, { opacity: 0, duration: 0.25, ease: 'sine.inOut' }, T.end - 0.25)
        .call(() => flyTarget && gsap.to(flyTarget, { opacity: 1, duration: 0.25, ease: 'sine.inOut', onComplete: restoreTarget }), [], T.end - 0.25);
    }

    // -------------------------------------------------------------- Steuerung
    // Für Bildschirmfotos in der Qualitätsprüfung: ?introdebug macht die Zeitleiste erreichbar
    if (/[?&]introdebug\b/.test(location.search)) (window as unknown as { __introTl?: gsap.core.Timeline }).__introTl = tl;
    let started = false;
    let cancelled = false;
    const onVis = () => {
      if (!started || finished) return;
      if (document.hidden) tl.pause();
      else tl.resume();
    };
    document.addEventListener('visibilitychange', onVis);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skipRef.current();
    };
    window.addEventListener('keydown', onKey);
    skipRef.current = () => {
      if (finished) return;
      tl.pause();
      removeCover();
      gsap.to(el, { opacity: 0, duration: 0.3, ease: 'power1.out', onComplete: finish });
    };

    // erst starten, wenn die Schrift des Slogans bereit ist (höchstens 1,2 s bzw. 0,6 s warten);
    // Wortmarke und Monogramm sind Pfade und brauchen keine Webschrift
    const fontReady = document.fonts?.load ? Promise.race([document.fonts.load('italic 40px "Instrument Serif"'), new Promise((r) => setTimeout(r, T.short ? 600 : 1200))]) : Promise.resolve();
    void fontReady
      .catch(() => undefined)
      .then(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
      .then(() => {
        if (cancelled) return;
        started = true;
        startRef.current?.();
        skipBtn.classList.add('ready');
        if (!document.hidden) tl.play();
      });

    return () => {
      cancelled = true;
      tl.kill();
      gsap.killTweensOf(el);
      gsap.killTweensOf(flakes);
      if (flyTarget) gsap.killTweensOf(flyTarget);
      restoreTarget();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [mode, sound, festive]);

  return (
    <div className="cine-intro" ref={root} role="dialog" aria-modal="true" aria-label="Eröffnungsanimation">
      <p className="visually-hidden">MHL Interactive präsentiert Scriptavelle – Your words. Your style.</p>
      <div className="cine-fly">
        <svg className="cine-stage" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            {/* gebürstetes Metall: helle Kante, dunkles Band, Reflex */}
            <linearGradient id="cineSilver" gradientUnits="userSpaceOnUse" x1="420" y1="130" x2="760" y2="400">
              <stop offset="0" stopColor="#fbfcfd" />
              <stop offset="0.28" stopColor="#d3d8e0" />
              <stop offset="0.47" stopColor="#868e9b" />
              <stop offset="0.55" stopColor="#eef0f4" />
              <stop offset="0.78" stopColor="#a9b0bc" />
              <stop offset="1" stopColor="#e8ebf0" />
            </linearGradient>
            <linearGradient id="cineGlint" gradientUnits="userSpaceOnUse" x1="250" y1="140" x2="370" y2="300" gradientTransform="translate(0 0)">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="cinePenGlow">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
            <mask id="cineWordMask" maskUnits="userSpaceOnUse" x="-300" y="-1000" width="4900" height="1500">
              <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
                {PEN_STROKES.flatMap((g, gi) => g.map((s, si) => <path key={`${gi}-${si}`} d={pathD(toPts(s.p))} strokeWidth={s.w} />))}
              </g>
            </mask>
          </defs>
          <g className="cine-snow" />
          <g className="cine-mono">
            <path d={MONOGRAM_D} transform="translate(0 4)" fill="none" stroke="#1a1d23" strokeOpacity="0.9" strokeWidth="13" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
            <path d={MONOGRAM_D} fill="none" stroke="url(#cineSilver)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
            <path d={MONOGRAM_D} transform="translate(-1.6 -2.6)" fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.2" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
            <path className="cine-mono-glint" d={MONOGRAM_D} fill="none" stroke="url(#cineGlint)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
          </g>
          <text className="cine-studio" x="607" y="456" textAnchor="middle" letterSpacing="14" fill="#c9ced8">
            MHL INTERACTIVE
          </text>
          <g className="cine-word" transform={`translate(${WORD_X} ${WORD_Y}) scale(${WORD_SCALE})`}>
            <g className="cine-word-ink" fill="#ffffff" mask="url(#cineWordMask)">
              {WORD.glyphs.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            <g className="cine-word-solid" fill="#ffffff">
              {WORD.glyphs.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          </g>
          <text className="cine-claim" x="600" y="414" textAnchor="middle" fill="#d6d9e0">
            Your words.
          </text>
          <text className="cine-claim" x="600" y="476" textAnchor="middle" fill="#d6d9e0">
            Your style.
          </text>
          <g className="cine-pen">
            <circle r="24" fill="url(#cinePenGlow)" />
            <g className="cine-pen-body" transform="rotate(28)">
              <path d="M0 0L-5.5 -17L-5.5 -96L5.5 -96L5.5 -17Z" fill="#f4f5f8" />
              <path d="M-5.5 -17L-5.5 -96L-1.5 -96L-1.5 -17Z" fill="#ffffff" />
              <rect x="-5.5" y="-112" width="11" height="16" rx="3" fill="#c4c9d3" />
              <path d="M0 0L-2 -6L2 -6Z" fill="#9aa1ae" />
            </g>
            <circle r="2.4" fill="#ffffff" />
          </g>
        </svg>
      </div>
      <button type="button" className="cine-skip" onClick={() => skipRef.current()}>
        Überspringen
      </button>
    </div>
  );
}
