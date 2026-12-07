// Cineastische Eröffnungsanimation (≈ 14 s, Kurzfassung ≈ 6 s).
//
// Szene 1  Das Logo des Martin-von-Cochem-Gymnasiums zeichnet sich in Grün auf Schwarz:
//          erst die unteren Linien, dann das Gebäude, der Turm und der Schriftzug.
// Szene 2  Das vollständige Logo steht, die Kamera fährt extrem langsam heran.
// Szene 3  Ein Mauszeiger erscheint, „Hausaufgaben.exe reagiert nicht mehr.“ – Klick auf „Beenden“.
// Szene 4  Das Logo verliert den Zusammenhalt: der Turm kippt, Linien und Buchstaben fallen.
// Szene 5  Die Linienstücke fliegen zurück und werden – silbern – zum MHL-Monogramm.
// Szene 6  Ein weißer Stift schreibt „Scriptavelle“, dann „Your words. Your style.“, Übergang zur Seite.
//
// Eine zentrale GSAP-Zeitleiste steuert alles. Die Physik des Einsturzes ist vorberechnet
// (introGeo.ts) und wird nur abgespielt; die Zeitleiste pausiert bei verdecktem Tab.

import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ART } from './introArt';
import { MONOGRAM_D, centroid, monogramSlots, pathD, place, polyLen, resample, sample, simulate, toPts, type Body, type Pt } from './introGeo';
import { playIntroSound } from './sound';

export type IntroPlayMode = 'full' | 'short';

const GREEN = '#8da559';
const SILVER = '#dde1e8';
const K = 14; // Punkte je Linienstück beim Verwandeln
const FPS = 60;
const WORD_SCALE = 820 / ART.word.adv;
const WORD_X = 600 - 410;
const WORD_Y = 300;

/** Zeitpunkte (Sekunden) der Szenen. */
function timing(mode: IntroPlayMode) {
  if (mode === 'short')
    return {
      draw: { base: [0.25, 0.8], building: [0.6, 1.25], tower: [1.05, 1.45] } as Record<string, [number, number]>,
      text: [1.2, 1.6],
      speed: 0.6,
      toFill: 1.55,
      collapse: null as null | number,
      reform: 2.35,
      reformDur: 1.0,
      mono: 3.3,
      studio: 3.15,
      monoOut: 4.05,
      word: 4.35,
      glyphStep: 0.06,
      glyphDur: 0.26,
      claim: 5.15,
      out: 5.75,
      end: 6.35,
    };
  return {
    draw: { base: [0.35, 1.25], building: [0.9, 1.95], tower: [1.55, 2.1] } as Record<string, [number, number]>,
    text: [1.8, 2.35],
    speed: 1,
    toFill: 2.3,
    collapse: 6.5 as null | number,
    reform: 9.05,
    reformDur: 1.35,
    mono: 10.45,
    studio: 10.25,
    monoOut: 11.5,
    word: 11.9,
    glyphStep: 0.085,
    glyphDur: 0.34,
    claim: 12.95,
    out: 13.65,
    end: 14.35,
  };
}

/** Bildausschnitt: Logo zentriert, passt auf Hoch- und Querformat. */
function viewBoxFor(w: number, h: number): [number, number, number, number] {
  // Hochformat: Logo darf fast die ganze Breite nutzen
  const s = w < h ? Math.min(w / 1250, h / 800) : Math.min(w / 1420, h / 800);
  const vw = w / s;
  const vh = h / s;
  return [600 - vw / 2, 290 - vh / 2, vw, vh];
}

const removeCover = () => document.documentElement.removeAttribute('data-intro');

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
    const cam = el.querySelector<HTMLElement>('.cine-cam')!;
    const fill = el.querySelector<SVGPathElement>('.cine-fill')!;
    const piecesG = el.querySelector<SVGGElement>('.cine-pieces')!;
    const pieceEls = q<SVGPathElement>('.cine-pieces path');
    const blobEls = q<SVGPathElement>('.cine-blobs path');
    const letterEls = q<SVGPathElement>('.cine-letters path');
    const monoG = el.querySelector<SVGGElement>('.cine-mono')!;
    const monoClean = el.querySelector<SVGPathElement>('.cine-mono-clean')!;
    const studio = el.querySelector<SVGTextElement>('.cine-studio')!;
    const glint = el.querySelector<SVGLinearGradientElement>('#cineGlint')!;
    const monoGlint = el.querySelector<SVGPathElement>('.cine-mono-glint')!;
    const glyphEls = q<SVGPathElement>('.cine-word path');
    const claim = el.querySelector<SVGTextElement>('.cine-claim')!;
    const pen = el.querySelector<SVGGElement>('.cine-pen')!;
    const dialog = el.querySelector<HTMLElement>('.cine-dialog')!;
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

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      removeCover();
      doneRef.current();
    };
    const tl = gsap.timeline({ paused: true, onComplete: finish });

    // -------------------------------------------------------------- Grundzustand
    const pieces = ART.pieces.map((p, i) => {
      const pts = toPts(p.p);
      const c0 = centroid(resample(pts, 16));
      return { el: pieceEls[i], g: p.g, w: p.w, pts, len: polyLen(pts), c0, local: pts.map((v) => [v[0] - c0[0], v[1] - c0[1]] as Pt) };
    });
    const shapeOf = (node: SVGPathElement, c: [number, number]) => {
      const b = node.getBBox();
      const local: Pt[] = [
        [b.x - c[0], b.y - c[1]],
        [b.x + b.width - c[0], b.y - c[1]],
        [b.x + b.width - c[0], b.y + b.height - c[1]],
        [b.x - c[0], b.y + b.height - c[1]],
      ];
      return { el: node, c0: c as Pt, local };
    };
    const blobs = ART.blobs.map((b, i) => ({ ...shapeOf(blobEls[i], b.c), cy: b.c[1] }));
    const letters = ART.letters.map((l, i) => ({ ...shapeOf(letterEls[i], l.c), g: l.g, len: letterEls[i].getTotalLength() }));
    const glyphs = glyphEls.map((g) => {
      const len = g.getTotalLength();
      const pts: Pt[] = [];
      for (let k = 0; k <= 48; k++) {
        const p = g.getPointAtLength((len * k) / 48);
        pts.push([WORD_X + p.x * WORD_SCALE, WORD_Y + p.y * WORD_SCALE]);
      }
      return { el: g, len, pts };
    });

    gsap.set([fill, monoG, claim, pen, dialog, cursor, ripple], { opacity: 0 });
    gsap.set(blobEls, { opacity: 0 });
    gsap.set([monoClean, monoGlint], { opacity: 0 });
    gsap.set(studio, { opacity: 0 });
    for (const p of pieces) gsap.set(p.el, { opacity: 0, attr: { 'stroke-dasharray': `${p.len.toFixed(1)} ${(p.len + 60).toFixed(1)}`, 'stroke-dashoffset': p.len + 30 } });
    for (const l of letters) gsap.set(l.el, { attr: { 'stroke-dasharray': `${l.len} ${l.len}`, 'stroke-dashoffset': l.len, 'fill-opacity': 0, 'stroke-opacity': 1 } });
    for (const g of glyphs) gsap.set(g.el, { attr: { 'stroke-dasharray': `${g.len} ${g.len}`, 'stroke-dashoffset': g.len, 'fill-opacity': 0 } });

    if (reduce) {
      // Ruhige Fassung ohne Bewegung: nur Überblendungen
      gsap.set(pieceEls, { opacity: 0 });
      for (const l of letters) gsap.set(l.el, { attr: { 'stroke-opacity': 0, 'fill-opacity': 1 } });
      for (const g of glyphs) gsap.set(g.el, { attr: { 'stroke-opacity': 0, 'fill-opacity': 1 } });
      gsap.set(letterEls, { opacity: 0 });
      gsap.set(glyphEls, { opacity: 0 });
      gsap.set(monoClean, { opacity: 1 });
      gsap.set(monoGlint, { opacity: 0 });
      tl.to([fill, ...letterEls], { opacity: 1, duration: 0.7, ease: 'power1.out' }, 0.1)
        .to([fill, ...letterEls], { opacity: 0, duration: 0.5 }, 2.0)
        .to([monoG, studio], { opacity: 1, duration: 0.6 }, 2.2)
        .to(monoG, { opacity: 0, duration: 0.5 }, 3.5)
        .to([...glyphEls, claim], { opacity: 1, duration: 0.6 }, 3.7)
        .call(removeCover, [], 4.9)
        .to(el, { opacity: 0, duration: 0.5 }, 4.9);
    } else {
      // ---------------------------------------------------------- Szene 1: Zeichnen
      const groups: Record<string, typeof pieces> = { base: [], building: [], tower: [] };
      for (const p of pieces) groups[p.g].push(p);
      for (const [g, list] of Object.entries(groups)) {
        const [ws, we] = T.draw[g];
        list.forEach((p, i) => {
          const dur = Math.min(0.75, Math.max(0.28, p.len / 420)) * T.speed;
          const at = ws + ((we - ws - dur * 0.6) * i) / Math.max(1, list.length - 1);
          tl.set(p.el, { opacity: 1 }, at).to(p.el, { attr: { 'stroke-dashoffset': 0 }, duration: dur, ease: 'power1.inOut' }, at);
        });
      }
      for (const b of blobs) {
        const at = b.cy < 130 ? T.draw.tower[1] - 0.25 : b.cy >= 372 ? (T.draw.base[0] + T.draw.base[1]) / 2 + 0.2 : (T.draw.building[0] + T.draw.building[1]) / 2;
        tl.to(b.el, { opacity: 1, duration: 0.45 * T.speed, ease: 'power1.out' }, at);
      }
      letters.forEach((l, i) => {
        const at = T.text[0] + ((T.text[1] - T.text[0]) * i) / letters.length;
        tl.to(l.el, { attr: { 'stroke-dashoffset': 0 }, duration: 0.34 * T.speed, ease: 'power1.inOut' }, at).to(
          l.el,
          { attr: { 'fill-opacity': 1, 'stroke-opacity': 0 }, duration: 0.3 * T.speed, ease: 'power1.out' },
          at + 0.24 * T.speed,
        );
      });
      // exakte Umrisse übernehmen (deckungsgleich mit dem Original)
      tl.to(fill, { opacity: 1, duration: 0.35 }, T.toFill).to([piecesG, ...blobEls], { opacity: 0, duration: 0.35 }, T.toFill);

      // ---------------------------------------------------------- Szene 2: Kamerafahrt
      const camEnd = T.collapse ?? T.reform;
      tl.fromTo(cam, { scale: 1 }, { scale: mode === 'full' ? 1.045 : 1.02, duration: camEnd - T.toFill, ease: 'sine.inOut' }, T.toFill);

      // Reihenfolge der Linienstücke im Monogramm: nach ihrer Lage von links nach rechts
      let startPts: (i: number) => Pt[] = (i) => pieces[i].pts;

      if (T.collapse !== null) {
        // ------------------------------------------------------ Szene 3: Mauszeiger + Fenster
        const C = T.collapse;
        const toScreen = (x: number, y: number) => {
          const r = svg.getBoundingClientRect();
          const cur = viewBoxFor(r.width, r.height);
          const s = r.width / cur[2];
          return { x: r.left + (x - cur[0]) * s, y: r.top + (y - cur[1]) * s };
        };
        const quitPos = () => {
          const r = quitBtn.getBoundingClientRect();
          return { x: r.left + r.width * 0.55, y: r.top + r.height * 0.55 };
        };
        gsap.set(cursor, { x: window.innerWidth * 0.86, y: window.innerHeight * 1.05 });
        tl.to(cursor, { opacity: 1, duration: 0.3 }, C - 2.0)
          .to(cursor, { x: () => toScreen(700, 330).x, y: () => toScreen(700, 330).y, duration: 0.75, ease: 'power2.inOut' }, C - 2.0)
          .fromTo(dialog, { opacity: 0, scale: 0.9, y: 12 }, { opacity: 1, scale: 1, y: 0, duration: 0.32, ease: 'back.out(1.6)' }, C - 1.5)
          .to(cursor, { x: () => quitPos().x, y: () => quitPos().y, duration: 0.6, ease: 'power2.inOut' }, C - 1.15)
          .call(() => quitBtn.classList.add('hover'), [], C - 0.6)
          .to(cursor, { scale: 0.86, duration: 0.08, yoyo: true, repeat: 1, transformOrigin: '0 0' }, C - 0.5)
          .call(() => quitBtn.classList.add('pressed'), [], C - 0.5)
          .set(ripple, { x: () => quitPos().x, y: () => quitPos().y }, C - 0.5)
          .fromTo(ripple, { opacity: 0.7, scale: 0.2 }, { opacity: 0, scale: 1.6, duration: 0.45, ease: 'power2.out' }, C - 0.5)
          .to(dialog, { opacity: 0, scale: 0.96, duration: 0.22, ease: 'power2.in' }, C - 0.36)
          .to(cursor, { opacity: 0, duration: 0.35 }, C - 0.1);

        // ------------------------------------------------------ Szene 4: Einsturz
        const floor = vb[1] + vb[3] - 28;
        const bodies: Body[] = [];
        const rnd = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
        pieces.forEach((p, i) => {
          const tower = p.g === 'tower';
          const start = tower ? 0.86 + rnd(i) * 0.06 : p.g === 'base' ? 1.1 + rnd(i) * 0.3 : 0.7 + (1 - p.c0[1] / 572) * 0.55 + rnd(i) * 0.12;
          bodies.push({ local: p.local, c0: p.c0, r: p.w / 2, start, tower });
        });
        blobs.forEach((b, i) => bodies.push({ local: b.local, c0: b.c0, r: 0, start: b.cy < 130 ? 0.88 : 0.75 + (1 - b.cy / 572) * 0.6 + rnd(i + 99) * 0.1, tower: b.cy < 130 }));
        let si = 0;
        let bi = 0;
        letters.forEach((l) =>
          bodies.push({ local: l.local, c0: l.c0, r: 0, start: l.g === 'small' ? 0.12 + si++ * 0.045 : 0.42 + bi++ * 0.085, tower: false }),
        );
        const tracks = simulate(bodies, {
          duration: T.reform - C + 0.1,
          fps: FPS,
          floor,
          left: vb[0] + 24,
          right: vb[0] + vb[2] - 24,
          g: 2400,
          pivot: [466, 164],
          tilt: -0.34,
          tiltDur: 0.9,
          seed: 1712,
        });
        const shapeEls = [...pieces.map((p) => p.el), ...blobs.map((b) => b.el), ...letters.map((l) => l.el)];
        const apply = (t: number) => {
          for (let i = 0; i < bodies.length; i++) {
            const [x, y, a] = sample(tracks[i], t, FPS);
            const c = bodies[i].c0;
            shapeEls[i].setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((a * 180) / Math.PI).toFixed(2)}) translate(${-c[0]} ${-c[1]})`);
          }
        };
        const clock = { t: 0 };
        tl.set(fill, { opacity: 0 }, C)
          .set([piecesG, ...blobEls], { opacity: 1 }, C)
          .to(cam, { scale: 1, duration: 1.0, ease: 'power2.inOut' }, C)
          .fromTo(clock, { t: 0 }, { t: T.reform - C, duration: T.reform - C, ease: 'none', onUpdate: () => apply(clock.t) }, C);
        startPts = (i) => {
          const [x, y, a] = sample(tracks[i], T.reform - C, FPS);
          return place(pieces[i].local, x, y, a);
        };
      }

      // -------------------------------------------------------- Szene 5: Monogramm
      const R = T.reform;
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
          for (const p of pieces) {
            p.el.removeAttribute('transform');
            p.el.removeAttribute('stroke-dasharray');
            p.el.removeAttribute('stroke-dashoffset');
          }
          gsap.set(piecesG, { opacity: 1 });
          gsap.set(pieceEls, { opacity: 1 });
        },
        [],
        R,
      );
      tl.to([...blobEls, ...letterEls, fill], { opacity: 0, duration: 0.5, ease: 'power1.in' }, R);
      const morph = { u: 0 };
      const dur = T.reformDur - 0.4;
      tl.fromTo(
        morph,
        { u: 0 },
        {
          u: T.reformDur,
          duration: T.reformDur,
          ease: 'none',
          onUpdate: () => {
            for (let i = 0; i < pieces.length; i++) {
              const pl = plan[i];
              if (!pl) continue;
              const e = ease(Math.min(1, Math.max(0, (morph.u - pl.delay) / dur)));
              const lift = Math.sin(Math.PI * e) * 90;
              const pts = pl.from.map((f, k) => [f[0] + (pl.to[k][0] - f[0]) * e, f[1] + (pl.to[k][1] - f[1]) * e - lift] as Pt);
              const node = pieces[i].el;
              node.setAttribute('d', pathD(pts));
              node.setAttribute('stroke-width', (pieces[i].w + (12 - pieces[i].w) * e).toFixed(2));
              node.setAttribute('stroke', mix(e));
            }
          },
        },
        R,
      );
      tl.set(monoG, { opacity: 1 }, T.studio)
        .fromTo(studio, { opacity: 0, attr: { 'letter-spacing': 26 } }, { opacity: 1, attr: { 'letter-spacing': 14 }, duration: 0.9, ease: 'power2.out' }, T.studio)
        .to([monoClean, monoGlint], { opacity: 1, duration: 0.35 }, T.mono)
        .to(piecesG, { opacity: 0, duration: 0.35 }, T.mono + 0.05)
        .fromTo(glint, { attr: { gradientTransform: 'translate(0 0)' } }, { attr: { gradientTransform: 'translate(640 0)' }, duration: 1.0, ease: 'power1.inOut' }, T.mono + 0.2);

      // -------------------------------------------------------- Szene 6: Scriptavelle
      tl.to(monoG, { opacity: 0, duration: 0.6, ease: 'power1.inOut' }, T.monoOut);
      if (sound) tl.call(() => playIntroSound(1.2), [], T.word);
      glyphs.forEach((g, i) => {
        const at = T.word + i * T.glyphStep;
        tl.to(g.el, { attr: { 'stroke-dashoffset': 0 }, duration: T.glyphDur, ease: 'power1.inOut' }, at).to(
          g.el,
          { attr: { 'fill-opacity': 1 }, duration: 0.35, ease: 'power1.out' },
          at + T.glyphDur * 0.65,
        );
      });
      const penEnd = T.word + (glyphs.length - 1) * T.glyphStep + T.glyphDur;
      const penEase = gsap.parseEase('power1.inOut');
      const penClock = { t: T.word };
      const penAt = (t: number): Pt => {
        let j = 0;
        for (let i = 0; i < glyphs.length; i++) if (T.word + i * T.glyphStep <= t) j = i;
        const local = penEase(Math.min(1, Math.max(0, (t - T.word - j * T.glyphStep) / T.glyphDur)));
        const pts = glyphs[j].pts;
        const f = local * (pts.length - 1);
        const a = pts[Math.floor(f)];
        const b = pts[Math.min(pts.length - 1, Math.floor(f) + 1)];
        const k = f - Math.floor(f);
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      };
      const movePen = (x: number, y: number) => pen.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      const p0 = penAt(T.word);
      tl.call(() => movePen(p0[0] + 30, p0[1] - 30), [], T.word - 0.35)
        .to(pen, { opacity: 1, duration: 0.3 }, T.word - 0.3)
        .fromTo(
          penClock,
          { t: T.word },
          {
            t: penEnd,
            duration: penEnd - T.word,
            ease: 'none',
            onUpdate: () => {
              const [x, y] = penAt(penClock.t);
              movePen(x, y);
            },
          },
          T.word,
        )
        .to(pen, { opacity: 0, duration: 0.35 }, penEnd)
        .fromTo(claim, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, T.claim)
        .call(removeCover, [], T.out)
        .to(el, { opacity: 0, duration: T.end - T.out, ease: 'power1.inOut' }, T.out);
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
    const fontReady = document.fonts?.load ? Promise.race([document.fonts.load('italic 40px "Instrument Serif"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
    void fontReady
      .catch(() => undefined)
      .then(
        () =>
          new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      )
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
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [mode, sound]);

  return (
    <div className="cine-intro" ref={root} role="dialog" aria-modal="true" aria-label="Eröffnungsanimation">
      <p className="visually-hidden">MHL Interactive präsentiert Scriptavelle – Your words. Your style.</p>
      <div className="cine-cam">
        <svg className="cine-stage" viewBox="0 0 1200 572" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="cineSilver" gradientUnits="userSpaceOnUse" x1="420" y1="140" x2="780" y2="380">
              <stop offset="0" stopColor="#f5f6f9" />
              <stop offset="0.5" stopColor="#b4bbc7" />
              <stop offset="1" stopColor="#e9ecf1" />
            </linearGradient>
            <linearGradient id="cineGlint" gradientUnits="userSpaceOnUse" x1="250" y1="140" x2="370" y2="300" gradientTransform="translate(0 0)">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="cinePenGlow">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g className="cine-logo">
            <g className="cine-blobs" fill={GREEN}>
              {ART.blobs.map((b, i) => (
                <path key={i} d={b.d} />
              ))}
            </g>
            <g className="cine-pieces" fill="none" stroke={GREEN} strokeLinecap="round" strokeLinejoin="round">
              {ART.pieces.map((p, i) => (
                <path key={i} d={pathD(toPts(p.p))} strokeWidth={p.w} />
              ))}
            </g>
            <path className="cine-fill" d={ART.fill} fill={GREEN} fillRule="evenodd" />
            <g className="cine-letters" fill={GREEN} stroke={GREEN} strokeWidth="2.2" strokeLinejoin="round">
              {ART.letters.map((l, i) => (
                <path key={i} d={l.d} />
              ))}
            </g>
          </g>
          <g className="cine-mono">
            <path className="cine-mono-clean" d={MONOGRAM_D} fill="none" stroke="url(#cineSilver)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
            <path className="cine-mono-glint" d={MONOGRAM_D} fill="none" stroke="url(#cineGlint)" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" strokeMiterlimit="6" />
            <text className="cine-studio" x="607" y="456" textAnchor="middle" letterSpacing="14" fill="#c9ced8">
              MHL INTERACTIVE
            </text>
          </g>
          <g className="cine-word" transform={`translate(${WORD_X} ${WORD_Y}) scale(${WORD_SCALE})`} fill="#ffffff" stroke="#ffffff" strokeWidth="7" strokeLinejoin="round">
            {ART.word.glyphs.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
          <text className="cine-claim" x="600" y="402" textAnchor="middle" fill="#d6d9e0">
            Your words. Your style.
          </text>
          <g className="cine-pen">
            <circle r="26" fill="url(#cinePenGlow)" />
            <g transform="rotate(28)">
              <path d="M0 0L-5.5 -17L-5.5 -96L5.5 -96L5.5 -17Z" fill="#f4f5f8" />
              <rect x="-5.5" y="-112" width="11" height="16" rx="3" fill="#c4c9d3" />
              <path d="M0 0L-2 -6L2 -6Z" fill="#9aa1ae" />
            </g>
            <circle r="2.6" fill="#ffffff" />
          </g>
        </svg>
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
