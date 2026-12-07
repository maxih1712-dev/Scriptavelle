// Cineastische Eröffnungsanimation (≈ 14,4 s, Kurzfassung ≈ 1,6 s).
//
// Szene 1  Das Logo des Martin-von-Cochem-Gymnasiums zeichnet sich in Grün auf Schwarz:
//          erst die unteren Linien, dann das Gebäude, der Turm und der Schriftzug.
// Szene 2  Das vollständige Logo steht, die Kamera fährt extrem langsam heran.
// Szene 3  Ein Mauszeiger erscheint, „Hausaufgaben.exe reagiert nicht mehr.“ – er zögert
//          über „Warten“ und klickt dann auf „Beenden“.
// Szene 4  Der Turm kippt zuerst und reißt das Gebäude mit: Teile lösen sich nacheinander,
//          prallen auf, türmen sich zu einem Haufen; kurze Zeitlupe, Staub, Bewegungsunschärfe.
// Szene 5  Die Linienstücke fliegen zurück und werden – silbern – zum MHL-Monogramm.
// Szene 6  Ein Stift schreibt „Scriptavelle“ entlang der echten Schreiblinien, dann
//          „Your words. Your style.“ – die Wortmarke schrumpft in das Logo der Navigation.
//
// Kurzfassung: Monogramm, Wortmarke mit Stift, Übergang in die Navigation (unter 2 s).
// Eine zentrale GSAP-Zeitleiste steuert alles. Die Physik ist vorberechnet (introGeo.ts),
// die Schreibpfade sind aus den Glyphen abgeleitet (introPen.ts).

import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ART } from './introArt';
import { PEN_STROKES } from './introPen';
import { MONOGRAM_D, centroid, densify, monogramSlots, pathD, place, polyLen, resample, sample, simulate, smoothCorners, timeWarp, toPts, type Body, type Pt } from './introGeo';
import { playIntroSound } from './sound';

export type IntroPlayMode = 'full' | 'short';

const GREEN = '#8da559';
const SILVER = '#dfe3ea';
const LINE_W = 16; // einheitliche Strichstärke beim Zeichnen
const K = 14; // Punkte je Linienstück beim Verwandeln
const FPS = 60;
const WORD_SCALE = 820 / ART.word.adv;
const WORD_X = 600 - 410;
const WORD_Y = 300;

/** Linien des Logos: sanfte Knicke der Vektorisierung geglättet, echte Ecken bleiben. */
const PIECES = ART.pieces.map((p) => ({ g: p.g, w: p.w, pts: smoothCorners(toPts(p.p)) }));

/** Zeitpunkte (Sekunden) der vollen Fassung. */
const FULL = {
  short: false,
  draw: { base: [0.35, 1.25], building: [0.9, 1.95], tower: [1.55, 2.1] } as Record<string, [number, number]>,
  text: [1.8, 2.35],
  toFill: 2.3,
  collapse: 6.15,
  reform: 8.9,
  reformDur: 1.35,
  studio: 10.1,
  mono: 10.3,
  monoOut: 10.98,
  word: 11.5,
  write: 1.35,
  claim: 12.9 as number | null,
  out: 13.6,
  end: 14.35,
  monoIn: 0,
  glint: 0,
};

/** Kurzfassung (unter 2 s): Monogramm, Wortmarke, Übergang. */
const SHORT: typeof FULL = {
  ...FULL,
  short: true,
  monoIn: 0.02,
  glint: 0.08,
  monoOut: 0.36,
  word: 0.5,
  write: 0.55,
  claim: null,
  out: 1.12,
  end: 1.6,
};

const timing = (mode: IntroPlayMode) => (mode === 'short' ? SHORT : FULL);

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

/** Bildausschnitt: Logo zentriert, passt auf Hoch- und Querformat. */
function viewBoxFor(w: number, h: number): [number, number, number, number] {
  const s = w < h ? Math.min(w / 1250, h / 800) : Math.min(w / 1420, h / 800);
  const vw = w / s;
  const vh = h / s;
  return [600 - vw / 2, 290 - vh / 2, vw, vh];
}

const removeCover = () => document.documentElement.removeAttribute('data-intro');

/** Punkt auf einer leicht gebogenen Bahn (quadratische Bézierkurve) von a nach b. */
function arcPoint(a: Pt, b: Pt, bend: number, u: number): Pt {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const cx = mx - dy * bend;
  const cy = my + dx * bend;
  const v = 1 - u;
  return [v * v * a[0] + 2 * v * u * cx + u * u * b[0], v * v * a[1] + 2 * v * u * cy + u * u * b[1]];
}

export default function CineIntro({ mode, sound, onDone, onStart }: { mode: IntroPlayMode; sound?: boolean; onDone: () => void; onStart?: () => void }) {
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
    const cam = el.querySelector<HTMLElement>('.cine-cam')!;
    const logoG = el.querySelector<SVGGElement>('.cine-logo')!;
    const fill = el.querySelector<SVGPathElement>('.cine-fill')!;
    const piecesG = el.querySelector<SVGGElement>('.cine-pieces')!;
    const pieceEls = q<SVGPathElement>('.cine-pieces path');
    const blobEls = q<SVGPathElement>('.cine-blobs path');
    const letterEls = q<SVGPathElement>('.cine-letters path');
    const particlesG = el.querySelector<SVGGElement>('.cine-particles')!;
    const blur = el.querySelector<SVGFEGaussianBlurElement>('#cineMotion feGaussianBlur')!;
    const monoG = el.querySelector<SVGGElement>('.cine-mono')!;
    const monoParts = q<SVGPathElement>('.cine-mono-part');
    const studio = el.querySelector<SVGTextElement>('.cine-studio')!;
    const glint = el.querySelector<SVGLinearGradientElement>('#cineGlint')!;
    const wordG = el.querySelector<SVGGElement>('.cine-word')!;
    const inkG = el.querySelector<SVGGElement>('.cine-word-ink')!;
    const solidEls = q<SVGPathElement>('.cine-word-solid path');
    const maskEls = q<SVGPathElement>('#cineWordMask path');
    const claim = el.querySelector<SVGTextElement>('.cine-claim')!;
    const pen = el.querySelector<SVGGElement>('.cine-pen')!;
    const penBody = el.querySelector<SVGGElement>('.cine-pen-body')!;
    const dialog = el.querySelector<HTMLElement>('.cine-dialog')!;
    const waitBtn = el.querySelector<HTMLElement>('.cine-dialog .wait')!;
    const quitBtn = el.querySelector<HTMLElement>('.cine-dialog .quit')!;
    const cursor = el.querySelector<HTMLElement>('.cine-cursor')!;
    const ripple = el.querySelector<HTMLElement>('.cine-ripple')!;
    const skipBtn = el.querySelector<HTMLElement>('.cine-skip')!;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const T = timing(mode);
    const vb = viewBoxFor(window.innerWidth, window.innerHeight);
    svg.setAttribute('viewBox', vb.join(' '));
    const onResize = () => svg.setAttribute('viewBox', viewBoxFor(window.innerWidth, window.innerHeight).join(' '));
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

    // -------------------------------------------------------------- Grundzustand
    const pieces = PIECES.map((p, i) => {
      const c0 = centroid(resample(p.pts, 16));
      return { el: pieceEls[i], g: p.g, w: p.w, pts: p.pts, len: polyLen(p.pts), c0, local: p.pts.map((v) => [v[0] - c0[0], v[1] - c0[1]] as Pt) };
    });
    const shapeOf = (node: SVGPathElement, c: [number, number]) => {
      const b = node.getBBox();
      const local: Pt[] = [
        [b.x - c[0], b.y - c[1]],
        [b.x + b.width - c[0], b.y - c[1]],
        [b.x + b.width - c[0], b.y + b.height - c[1]],
        [b.x - c[0], b.y + b.height - c[1]],
      ];
      return { el: node, c0: c as Pt, local, area: b.width * b.height };
    };
    const blobs = ART.blobs.map((b, i) => ({ ...shapeOf(blobEls[i], b.c), cy: b.c[1] }));
    const letters = ART.letters.map((l, i) => ({ ...shapeOf(letterEls[i], l.c), g: l.g, len: letterEls[i].getTotalLength() }));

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

    gsap.set([fill, monoG, claim, pen, dialog, cursor, ripple], { opacity: 0 });
    gsap.set(blobEls, { opacity: 0 });
    gsap.set(studio, { opacity: 0 });
    gsap.set(solidEls, { opacity: 0 });
    for (const p of pieces) gsap.set(p.el, { opacity: 0, attr: { 'stroke-dasharray': `${p.len.toFixed(1)} ${(p.len + 60).toFixed(1)}`, 'stroke-dashoffset': p.len + 30 } });
    for (const l of letters) gsap.set(l.el, { attr: { 'stroke-dasharray': `${l.len} ${l.len}`, 'stroke-dashoffset': l.len, 'fill-opacity': 0, 'stroke-opacity': 1 } });
    // Strich liegt anfangs ganz vor dem Pfadanfang (sonst zeichnet die runde Kappe einen Punkt)
    strokes.forEach((s, i) => gsap.set(maskEls[i], { attr: { 'stroke-dasharray': `${(s.len + 2).toFixed(1)} ${(s.len + 400).toFixed(1)}`, 'stroke-dashoffset': s.len + 3 } }));

    if (reduce) {
      // Ruhige Fassung ohne Bewegung: nur Überblendungen
      gsap.set(pieceEls, { opacity: 0 });
      gsap.set(inkG, { opacity: 0 });
      for (const l of letters) gsap.set(l.el, { attr: { 'stroke-opacity': 0, 'fill-opacity': 1 } });
      gsap.set(letterEls, { opacity: 0 });
      tl.to([fill, ...letterEls], { opacity: 1, duration: 0.7, ease: 'power1.out' }, 0.1)
        .to([fill, ...letterEls], { opacity: 0, duration: 0.5 }, 2.0)
        .to([monoG, studio], { opacity: 1, duration: 0.6 }, 2.2)
        .to(monoG, { opacity: 0, duration: 0.5 }, 3.5)
        .to([...solidEls, claim], { opacity: 1, duration: 0.6 }, 3.7)
        .call(removeCover, [], 4.9)
        .to(el, { opacity: 0, duration: 0.5 }, 4.9);
    } else {
      if (!T.short) buildFull();
      else {
        // ---------------------------------------------------- Kurzfassung: Monogramm
        gsap.set([piecesG, fill, ...letterEls], { opacity: 0 });
        tl.fromTo(monoG, { opacity: 0, scale: 0.94, transformOrigin: '600px 260px' }, { opacity: 1, scale: 1, duration: 0.32, ease: 'power2.out' }, T.monoIn)
          .fromTo(studio, { opacity: 0, attr: { 'letter-spacing': 22 } }, { opacity: 1, attr: { 'letter-spacing': 14 }, duration: 0.32, ease: 'power2.out' }, T.monoIn + 0.04)
          .fromTo(glint, { attr: { gradientTransform: 'translate(0 0)' } }, { attr: { gradientTransform: 'translate(640 0)' }, duration: 0.36, ease: 'power1.inOut' }, T.glint)
          .to(monoG, { opacity: 0, scale: 1.03, duration: 0.14, ease: 'power1.in' }, T.monoOut);
      }
      buildWord();
    }

    // ================================================================ Volle Fassung
    function buildFull() {
      const F = FULL;
      // ---------------------------------------------------------- Szene 1: Zeichnen
      const groups: Record<string, typeof pieces> = { base: [], building: [], tower: [] };
      for (const p of pieces) groups[p.g].push(p);
      for (const [g, list] of Object.entries(groups)) {
        const [ws, we] = F.draw[g];
        list.forEach((p, i) => {
          const dur = Math.min(0.75, Math.max(0.28, p.len / 420));
          const at = ws + ((we - ws - dur * 0.6) * i) / Math.max(1, list.length - 1);
          tl.set(p.el, { opacity: 1 }, at).to(p.el, { attr: { 'stroke-dashoffset': 0 }, duration: dur, ease: 'sine.inOut' }, at);
        });
      }
      for (const b of blobs) {
        const at = b.cy < 130 ? F.draw.tower[1] - 0.25 : b.cy >= 372 ? (F.draw.base[0] + F.draw.base[1]) / 2 + 0.2 : (F.draw.building[0] + F.draw.building[1]) / 2;
        tl.to(b.el, { opacity: 1, duration: 0.45, ease: 'power1.out' }, at);
      }
      letters.forEach((l, i) => {
        const at = F.text[0] + ((F.text[1] - F.text[0]) * i) / letters.length;
        tl.to(l.el, { attr: { 'stroke-dashoffset': 0 }, duration: 0.34, ease: 'power1.inOut' }, at).to(
          l.el,
          { attr: { 'fill-opacity': 1, 'stroke-opacity': 0 }, duration: 0.3, ease: 'power1.out' },
          at + 0.24,
        );
      });
      // exakte Umrisse übernehmen (deckungsgleich mit dem Original)
      tl.to(fill, { opacity: 1, duration: 0.35 }, F.toFill).to([piecesG, ...blobEls], { opacity: 0, duration: 0.35 }, F.toFill);

      // ---------------------------------------------------------- Szene 2: Kamerafahrt
      const C = F.collapse;
      tl.fromTo(cam, { scale: 1 }, { scale: 1.045, duration: C - F.toFill, ease: 'sine.inOut' }, F.toFill);

      // ---------------------------------------------------------- Szene 3: Mauszeiger + Fenster
      const toScreen = (x: number, y: number): Pt => {
        const r = svg.getBoundingClientRect();
        const cur = viewBoxFor(r.width, r.height);
        const s = r.width / cur[2];
        return [r.left + (x - cur[0]) * s, r.top + (y - cur[1]) * s];
      };
      const onBtn = (b: HTMLElement, fx = 0.55, fy = 0.58): Pt => {
        const r = b.getBoundingClientRect();
        return [r.left + r.width * fx, r.top + r.height * fy];
      };
      const cur = { x: window.innerWidth * 0.88, y: window.innerHeight * 1.04 };
      gsap.set(cursor, { x: cur.x, y: cur.y });
      const move = (at: number, dur: number, target: () => Pt, bend = 0.1, ease = 'power2.inOut') => {
        const p = { u: 0 };
        let from: Pt = [cur.x, cur.y];
        let to: Pt = [cur.x, cur.y];
        const e = gsap.parseEase(ease);
        tl.to(
          p,
          {
            u: 1,
            duration: dur,
            ease: 'none',
            onStart: () => {
              from = [cur.x, cur.y];
              to = target();
            },
            onUpdate: () => {
              const [x, y] = arcPoint(from, to, bend, e(p.u));
              cur.x = x;
              cur.y = y;
              gsap.set(cursor, { x, y });
            },
          },
          at,
        );
      };
      const hover = (b: HTMLElement, on: boolean, at: number) => tl.call(() => b.classList.toggle('hover', on), [], at);
      tl.to(cursor, { opacity: 1, duration: 0.3 }, C - 3.1);
      move(C - 3.1, 0.85, () => toScreen(735, 300), -0.14, 'power3.out');
      tl.fromTo(dialog, { opacity: 0, scale: 0.92, y: 14 }, { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'back.out(1.5)' }, C - 2.6);
      // liest kurz, gleitet dann zu „Warten“ …
      move(C - 2.05, 0.6, () => onBtn(waitBtn, 0.62, 0.6), 0.12);
      hover(waitBtn, true, C - 1.55);
      // … zögert …
      move(C - 1.4, 0.22, () => [cur.x + 4, cur.y + 2], 0, 'sine.inOut');
      move(C - 1.12, 0.2, () => [cur.x - 2, cur.y - 1], 0, 'sine.inOut');
      hover(waitBtn, false, C - 0.86);
      // … und entscheidet sich für „Beenden“ (mit kleinem Überschießen)
      move(C - 0.88, 0.32, () => {
        const [x, y] = onBtn(quitBtn);
        return [x + 7, y + 2];
      }, -0.08, 'power2.inOut');
      move(C - 0.56, 0.12, () => onBtn(quitBtn), 0, 'sine.out');
      hover(quitBtn, true, C - 0.6);
      tl.to(cursor, { scale: 0.86, duration: 0.07, transformOrigin: '0 0', ease: 'power1.in' }, C - 0.38)
        .call(() => quitBtn.classList.add('pressed'), [], C - 0.36)
        .to(cursor, { scale: 1, duration: 0.1, ease: 'power1.out' }, C - 0.3)
        .call(() => quitBtn.classList.remove('pressed'), [], C - 0.26)
        .set(ripple, { x: () => onBtn(quitBtn)[0], y: () => onBtn(quitBtn)[1] }, C - 0.36)
        .fromTo(ripple, { opacity: 0.75, scale: 0.2 }, { opacity: 0, scale: 1.7, duration: 0.45, ease: 'power2.out' }, C - 0.36)
        .to(dialog, { opacity: 0, scale: 0.96, duration: 0.2, ease: 'power2.in' }, C - 0.22)
        .to(cursor, { opacity: 0, duration: 0.35 }, C - 0.05);

      // ---------------------------------------------------------- Szene 4: Einsturz
      const realDur = F.reform - C;
      const warp = timeWarp(realDur, FPS, 1.2, 0.3, 0.62);
      const floor = vb[1] + vb[3] - 28;
      const pivot: Pt = [466, 164];
      const bodies: Body[] = [];
      const rnd = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const reach = 640;
      pieces.forEach((p, i) => {
        const dist = Math.hypot(p.c0[0] - pivot[0], p.c0[1] - pivot[1]);
        const near = Math.max(0, 1 - dist / reach);
        const tower = p.g === 'tower';
        const start = tower ? 0.86 + rnd(i) * 0.06 : p.g === 'base' ? 1.22 + dist / 1700 + rnd(i) * 0.22 : 0.94 + dist / 980 + rnd(i) * 0.08;
        bodies.push({
          local: densify(p.local, 8),
          c0: p.c0,
          r: LINE_W / 2,
          start,
          tower,
          mass: (p.len * LINE_W) / 900,
          // der kippende Turm reißt nahe Teile nach links mit
          kick: tower ? [-40, 0] : [-(40 + 170 * near), -40 * near * rnd(i + 7)],
          spin: tower ? 0 : -1.1 * near,
        });
      });
      blobs.forEach((b, i) => {
        const dist = Math.hypot(b.c0[0] - pivot[0], b.c0[1] - pivot[1]);
        const near = Math.max(0, 1 - dist / reach);
        const tower = b.cy < 130;
        bodies.push({
          local: densify(b.local, 8, true),
          c0: b.c0,
          r: 0,
          start: tower ? 0.88 : 0.96 + dist / 980 + rnd(i + 99) * 0.08,
          tower,
          mass: b.area / 900,
          kick: [-(30 + 150 * near), -30 * near],
          spin: -0.8 * near,
        });
      });
      letters.forEach((l, i) => {
        const dist = Math.hypot(l.c0[0] - pivot[0], l.c0[1] - pivot[1]);
        bodies.push({
          local: densify(l.local, 6, true),
          c0: l.c0,
          r: 0,
          start: 1.02 + dist / 1250 + (l.g === 'small' ? 0 : 0.06) + rnd(i + 41) * 0.06,
          tower: false,
          mass: l.area / 1400,
          kick: [-(20 + rnd(i + 3) * 50), -rnd(i + 5) * 40],
        });
      });
      const sim = simulate(bodies, {
        duration: warp.simDur + 0.1,
        fps: FPS,
        floor,
        left: vb[0] + 24,
        right: vb[0] + vb[2] - 24,
        g: 2400,
        pivot,
        tilt: -0.36,
        tiltDur: 0.92,
        seed: 1712,
      });

      // Staub und Splitter an den stärksten Aufprallstellen
      const prng = (() => {
        let a = 99;
        return () => ((a = (a * 16807) % 2147483647), a / 2147483647);
      })();
      const parts: { el: SVGCircleElement; x: number; y: number; vx: number; vy: number; t0: number; life: number }[] = [];
      const ns = 'http://www.w3.org/2000/svg';
      const strongest = sim.impacts.slice().sort((a, b) => b.v - a.v).slice(0, 26);
      for (const imp of strongest) {
        const n = 2 + Math.round(Math.min(4, (imp.v - 230) / 220));
        for (let k = 0; k < n && parts.length < 96; k++) {
          const c = document.createElementNS(ns, 'circle');
          c.setAttribute('r', (1.1 + prng() * 2).toFixed(2));
          c.setAttribute('fill', k % 3 === 0 ? '#e7efd6' : '#a7c26c');
          c.setAttribute('opacity', '0');
          particlesG.appendChild(c);
          const f = Math.min(1.4, imp.v / 650);
          parts.push({ el: c, x: imp.x + (prng() - 0.5) * 10, y: imp.y - 2, vx: (prng() - 0.5) * 300 * f, vy: -(110 + prng() * 280) * f, t0: imp.t, life: 0.45 + prng() * 0.55 });
        }
      }

      const shapeEls = [...pieces.map((p) => p.el), ...blobs.map((b) => b.el), ...letters.map((l) => l.el)];
      const apply = (real: number) => {
        const t = warp.toSim(real);
        for (let i = 0; i < bodies.length; i++) {
          const [x, y, a] = sample(sim.tracks[i], t, FPS);
          const c = bodies[i].c0;
          shapeEls[i].setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((a * 180) / Math.PI).toFixed(2)}) translate(${-c[0]} ${-c[1]})`);
        }
        for (const p of parts) {
          const d = t - p.t0;
          if (d < 0 || d > p.life) {
            p.el.setAttribute('opacity', '0');
            continue;
          }
          const y = Math.min(p.y + 3, p.y + p.vy * d + 700 * d * d);
          p.el.setAttribute('cx', (p.x + p.vx * d).toFixed(1));
          p.el.setAttribute('cy', y.toFixed(1));
          p.el.setAttribute('opacity', (0.95 * (1 - d / p.life) ** 1.4).toFixed(3));
        }
      };
      const clock = { t: 0 };
      tl.set(fill, { opacity: 0 }, C)
        .set([piecesG, ...blobEls], { opacity: 1 }, C)
        .set(pieceEls, { attr: { 'stroke-dasharray': 'none' } }, C)
        .to(cam, { scale: 1, duration: 1.0, ease: 'power2.inOut' }, C)
        .fromTo(clock, { t: 0 }, { t: realDur, duration: realDur, ease: 'none', onUpdate: () => apply(clock.t) }, C);
      // Bewegungsunschärfe, solange die meisten Teile fallen
      const blurOn = C + warp.toReal(1.05);
      const blurOff = C + warp.toReal(1.75);
      tl.set(logoG, { attr: { filter: 'url(#cineMotion)' } }, blurOn)
        .fromTo(blur, { attr: { stdDeviation: '0 0' } }, { attr: { stdDeviation: '0.4 2.6' }, duration: 0.22, ease: 'power1.out' }, blurOn)
        .to(blur, { attr: { stdDeviation: '0 0' }, duration: 0.3, ease: 'power1.in' }, blurOff - 0.3)
        .set(logoG, { attr: { filter: 'none' } }, blurOff);
      // Erschütterung beim Aufschlag des Turms
      const big = sim.impacts.filter((i) => i.tower).sort((a, b) => b.v - a.v)[0] ?? sim.impacts.sort((a, b) => b.v - a.v)[0];
      if (big) {
        const at = C + warp.toReal(big.t);
        tl.to(cam, { keyframes: [{ x: -7, y: 4, duration: 0.05 }, { x: 6, y: -3, duration: 0.05 }, { x: -4, y: 2, duration: 0.06 }, { x: 2, y: -1, duration: 0.07 }, { x: 0, y: 0, duration: 0.09 }] }, at);
      }
      const startPts = (i: number) => {
        const [x, y, a] = sample(sim.tracks[i], warp.toSim(realDur), FPS);
        return place(pieces[i].local, x, y, a);
      };

      // -------------------------------------------------------- Szene 5: Monogramm
      const R = F.reform;
      const ease = gsap.parseEase('power3.inOut');
      const mix = gsap.utils.interpolate(GREEN, SILVER);
      const slots = monogramSlots(pieces.length);
      const plan: { from: Pt[]; to: Pt[]; delay: number }[] = [];
      tl.call(
        () => {
          plan.length = 0;
          const starts = pieces.map((_, i) => startPts(i));
          const order = starts.map((s, i) => [centroid(s)[0], i] as const).sort((a, b) => a[0] - b[0]);
          order.forEach(([, i], rank) => {
            const from = resample(starts[i], K);
            let to = resample(slots[rank], K);
            // Richtung so wählen, dass sich das Stück nicht unnötig umdreht
            const d1 = Math.hypot(from[0][0] - to[0][0], from[0][1] - to[0][1]);
            const d2 = Math.hypot(from[0][0] - to[K - 1][0], from[0][1] - to[K - 1][1]);
            if (d2 < d1) to = to.slice().reverse();
            plan[i] = { from, to, delay: (rank / pieces.length) * 0.3 + (((i * 7) % 5) / 5) * 0.1 };
          });
          for (const p of pieces) p.el.removeAttribute('transform');
          gsap.set(piecesG, { opacity: 1 });
          gsap.set(pieceEls, { opacity: 1 });
        },
        [],
        R,
      );
      tl.to([...blobEls, ...letterEls, fill, particlesG], { opacity: 0, duration: 0.5, ease: 'power1.in' }, R);
      const morph = { u: 0 };
      const dur = F.reformDur - 0.4;
      tl.fromTo(
        morph,
        { u: 0 },
        {
          u: F.reformDur,
          duration: F.reformDur,
          ease: 'none',
          onUpdate: () => {
            for (let i = 0; i < pieces.length; i++) {
              const pl = plan[i];
              if (!pl) continue;
              const e = ease(Math.min(1, Math.max(0, (morph.u - pl.delay) / dur)));
              const lift = Math.sin(Math.PI * e) * 90;
              const swirl = Math.sin(Math.PI * e) * 0.35 * (i % 2 ? 1 : -1);
              const c = centroid(pl.from);
              const pts = pl.from.map((f, k) => {
                // leichte Drehung um den eigenen Mittelpunkt auf dem Flug
                const rx = f[0] - c[0];
                const ry = f[1] - c[1];
                const fx = c[0] + rx * Math.cos(swirl) - ry * Math.sin(swirl);
                const fy = c[1] + rx * Math.sin(swirl) + ry * Math.cos(swirl);
                return [fx + (pl.to[k][0] - fx) * e, fy + (pl.to[k][1] - fy) * e - lift] as Pt;
              });
              const node = pieces[i].el;
              node.setAttribute('d', pathD(pts));
              node.setAttribute('stroke-width', (LINE_W + (12 - LINE_W) * e).toFixed(2));
              node.setAttribute('stroke', mix(e));
            }
          },
        },
        R,
      );
      tl.set(monoG, { opacity: 1 }, F.studio)
        .set(monoParts, { opacity: 0 }, F.studio)
        .fromTo(studio, { opacity: 0, attr: { 'letter-spacing': 26 } }, { opacity: 1, attr: { 'letter-spacing': 14 }, duration: 0.9, ease: 'power2.out' }, F.studio)
        .to(monoParts, { opacity: 1, duration: 0.35 }, F.mono)
        .to(piecesG, { opacity: 0, duration: 0.35 }, F.mono + 0.05)
        .fromTo(glint, { attr: { gradientTransform: 'translate(0 0)' } }, { attr: { gradientTransform: 'translate(640 0)' }, duration: 0.75, ease: 'power1.inOut' }, F.mono + 0.1)
        .to(monoG, { opacity: 0, duration: 0.45, ease: 'power1.inOut' }, F.monoOut);
    }

    // ================================================================ Wortmarke + Übergang
    function buildWord() {
      const W0 = T.word;
      if (sound) tl.call(() => playIntroSound(T.short ? 0.8 : 1.2), [], W0);
      // Zeitplan: Tinte mit gleichmäßigem Tempo, Luftwege (Stift abgehoben) schneller
      type Seg = { ink: true; s: number; t0: number; t1: number } | { ink: false; a: Pt; b: Pt; t0: number; t1: number };
      const AIR = 2.8;
      let total = 0;
      for (let i = 0; i < strokes.length; i++) {
        total += strokes[i].len;
        if (i) {
          const a = strokes[i - 1].pts[strokes[i - 1].pts.length - 1];
          const b = strokes[i].pts[0];
          total += Math.max(40, Math.hypot(b[0] - a[0], b[1] - a[1])) / AIR;
        }
      }
      const k = T.write / total;
      const segs: Seg[] = [];
      let t = W0;
      for (let i = 0; i < strokes.length; i++) {
        if (i) {
          const a = strokes[i - 1].pts[strokes[i - 1].pts.length - 1];
          const b = strokes[i].pts[0];
          const d = (Math.max(40, Math.hypot(b[0] - a[0], b[1] - a[1])) / AIR) * k;
          segs.push({ ink: false, a, b, t0: t, t1: t + d });
          t += d;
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
        glyphDone.forEach((d, gi) => solidEls[gi].setAttribute('opacity', Math.min(1, Math.max(0, (now - d) / 0.22)).toFixed(3)));
        if (penP) placePen(penP, lift);
      };
      const clock = { t: W0 };
      const first = strokes[0].pts[0];
      tl.call(() => placePen([first[0] + 60, first[1] - 90], 1), [], W0 - 0.32)
        .to(pen, { opacity: 1, duration: T.short ? 0.12 : 0.28 }, W0 - (T.short ? 0.14 : 0.3))
        .to(clock, { t: penEnd + 0.25, duration: penEnd + 0.25 - W0, ease: 'none', onUpdate: () => render(clock.t) }, W0)
        .to(pen, { opacity: 0, duration: 0.3, ease: 'power1.in' }, penEnd + 0.02);
      if (T.claim !== null) tl.fromTo(claim, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, T.claim);

      // Übergang: Wortmarke schrumpft in das Logo der Navigation, die Seite erscheint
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
      const solidG = el.querySelector<SVGGElement>('.cine-word-solid')!;
      let tintFn: ((u: number) => string) | null = null;
      const tint = (u: number) => (tintFn ??= gsap.utils.interpolate('#ffffff', flyTo().color))(u);
      const flyDur = T.end - O - 0.12;
      tl.call(removeCover, [], O)
        .to(skipBtn, { opacity: 0, duration: 0.2 }, O)
        .to(claim, { opacity: 0, y: -6, duration: 0.25, ease: 'power1.in' }, O)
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
        .to(wordG, { opacity: 0, duration: 0.2, ease: 'power1.in' }, T.end - 0.2)
        .call(() => flyTarget && gsap.to(flyTarget, { opacity: 1, duration: 0.2, ease: 'power1.out', onComplete: restoreTarget }), [], T.end - 0.2);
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
      gsap.to(el, { opacity: 0, duration: 0.35, ease: 'power1.out', onComplete: finish });
    };

    // erst starten, wenn Schrift und Layout bereit sind (höchstens 1,5 s warten)
    // (die Kurzfassung braucht keine Webschrift: Wortmarke und Monogramm sind Pfade)
    const fontReady = !T.short && document.fonts?.load ? Promise.race([document.fonts.load('italic 40px "Instrument Serif"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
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
      if (flyTarget) gsap.killTweensOf(flyTarget);
      restoreTarget();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [mode, sound]);

  return (
    <div className="cine-intro" ref={root} role="dialog" aria-modal="true" aria-label="Eröffnungsanimation">
      <p className="visually-hidden">MHL Interactive präsentiert Scriptavelle – Your words. Your style.</p>
      <div className="cine-fly">
        <div className="cine-cam">
          <svg className="cine-stage" viewBox="0 0 1200 572" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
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
              <filter id="cineMotion" x="-5%" y="-25%" width="110%" height="150%">
                <feGaussianBlur stdDeviation="0 0" />
              </filter>
              <mask id="cineWordMask" maskUnits="userSpaceOnUse" x="-300" y="-1000" width="4900" height="1500">
                <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
                  {PEN_STROKES.flatMap((g, gi) => g.map((s, si) => <path key={`${gi}-${si}`} d={pathD(toPts(s.p))} strokeWidth={s.w} />))}
                </g>
              </mask>
            </defs>
            <g className="cine-logo">
              <g className="cine-blobs" fill={GREEN}>
                {ART.blobs.map((b, i) => (
                  <path key={i} d={b.d} />
                ))}
              </g>
              <g className="cine-pieces" fill="none" stroke={GREEN} strokeLinecap="round" strokeLinejoin="round">
                {PIECES.map((p, i) => (
                  <path key={i} d={pathD(p.pts)} strokeWidth={LINE_W} />
                ))}
              </g>
              <path className="cine-fill" d={ART.fill} fill={GREEN} fillRule="evenodd" />
              <g className="cine-letters" fill={GREEN} stroke={GREEN} strokeWidth="2.2" strokeLinejoin="round">
                {ART.letters.map((l, i) => (
                  <path key={i} d={l.d} />
                ))}
              </g>
            </g>
            <g className="cine-particles" />
            <g className="cine-mono">
              <path className="cine-mono-part" d={MONOGRAM_D} transform="translate(0 4)" fill="none" stroke="#1a1d23" strokeOpacity="0.9" strokeWidth="13" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
              <path className="cine-mono-part" d={MONOGRAM_D} fill="none" stroke="url(#cineSilver)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
              <path className="cine-mono-part" d={MONOGRAM_D} transform="translate(-1.6 -2.6)" fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.2" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
              <path className="cine-mono-part cine-mono-glint" d={MONOGRAM_D} fill="none" stroke="url(#cineGlint)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
              <text className="cine-studio" x="607" y="456" textAnchor="middle" letterSpacing="14" fill="#c9ced8">
                MHL INTERACTIVE
              </text>
            </g>
            <g className="cine-word" transform={`translate(${WORD_X} ${WORD_Y}) scale(${WORD_SCALE})`}>
              <g className="cine-word-ink" fill="#ffffff" mask="url(#cineWordMask)">
                {ART.word.glyphs.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
              <g className="cine-word-solid" fill="#ffffff">
                {ART.word.glyphs.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
            </g>
            <text className="cine-claim" x="600" y="402" textAnchor="middle" fill="#d6d9e0">
              Your words. Your style.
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
      </div>

      <div className="cine-dialog" aria-hidden="true">
        <div className="cine-dialog-title">
          <span>Hausaufgaben.exe</span>
          <span className="cine-dialog-x">×</span>
        </div>
        <div className="cine-dialog-body">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <path d="M17 3L32 30H2Z" fill="#f2b632" stroke="#c98d12" strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="15.6" y="12" width="2.8" height="10" rx="1.2" fill="#3a2a05" />
            <circle cx="17" cy="25.6" r="1.6" fill="#3a2a05" />
          </svg>
          <div>
            <strong>Hausaufgaben.exe reagiert nicht mehr.</strong>
            <p>Wenn du das Programm beendest, gehen ungespeicherte Ausreden möglicherweise verloren.</p>
          </div>
        </div>
        <div className="cine-dialog-buttons">
          <span className="wait">Warten</span>
          <span className="quit">Beenden</span>
        </div>
      </div>
      <div className="cine-ripple" aria-hidden="true" />
      <div className="cine-cursor" aria-hidden="true">
        <svg width="26" height="34" viewBox="0 0 26 34">
          <path d="M2 2L2 27L8.6 21L13.2 31.5L17.6 29.6L13.1 19.4L22 19.4Z" fill="#ffffff" stroke="#111" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      </div>
      <button type="button" className="cine-skip" onClick={() => skipRef.current()}>
        Überspringen
      </button>
    </div>
  );
}
