// Zerlegt eingefügten Text (auch komplette ChatGPT-Antworten) in Blöcke:
// Überschriften, Absätze, Listen, Tabellen, abgesetzte Formeln. Innerhalb von
// Absätzen werden Markdown-Auszeichnungen und Formeln erkannt.

import { unicodeScriptsToTex } from '../math/tex';
import { FIGURE_LANGS } from '../figures/spec';
import type { DetectedMath } from './types';

export interface Style {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
}

export type Inline =
  | { t: 'word'; text: string; style: Style; space: boolean }
  | { t: 'math'; tex: string; src: string; auto: boolean; space: boolean; style: Style };

export type Block =
  | { kind: 'blank'; key: string }
  | {
      kind: 'para';
      key: string;
      inlines: Inline[];
      heading: number;
      indent: number;
      marker: string | null;
      result: boolean;
      task: boolean;
    }
  | { kind: 'math'; key: string; tex: string; src: string; result: boolean; indent: number }
  | { kind: 'table'; key: string; rows: Inline[][][] }
  | { kind: 'rule'; key: string }
  | { kind: 'figure'; key: string; fig: 'graph' | 'geo'; body: string };

export interface ParseOptions {
  mathAuto: boolean;
  mathIgnore: string[];
}

const BULLET_RE = /^([-*•–·▪◦‣●+])\s+(.*)$/;
// "1.", "2)", "a)", "(b)" – aber nicht "z. B."
const NUMBER_RE = /^(\d{1,3}[.)]|\(?[a-zA-Z]\)|[ivx]{1,4}\))\s+(.*)$/;

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b\ufeff]/g, '');
}

// ---------------------------------------------------------------------------
// Automatische Erkennung von Mathematik in normalem Text

const FUNCS = ['sin', 'cos', 'tan', 'cot', 'log', 'ln', 'lg', 'lim', 'exp', 'sqrt', 'cbrt', 'max', 'min', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'det', 'mod', 'ggT', 'kgV', 'dx', 'dy', 'dt'];
const OPERATOR_TOKENS = new Set(['+', '-', '−', '–', '=', '≠', '<', '>', '≤', '≥', '·', '×', '÷', '*', '/', '±', '≈', '<=', '>=', '!=', '+-', '=>', '⇒', '→', ':=', '≡', '^']);
const DATE_RE = /^\d{1,2}\/\d{1,2}\/\d{2,4}$|^\d{4}\/\d{1,2}\/\d{1,2}$|^\d{1,2}\.\d{1,2}\.\d{2,4}$/;
const UNI_SCRIPTS = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱˣ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₓᵢⱼₙₘₖ]/;

/** Hat ein Token ein eindeutiges Mathe-Signal? */
function strongSignal(tok: string): boolean {
  if (/\\[A-Za-z]+/.test(tok)) return true;
  if (/[A-Za-z0-9)\]}]\^[-+]?[\w({\\]/.test(tok)) return true;
  if (/[A-Za-z)\]}]_[\w{]/.test(tok) && !/^_|_$/.test(tok) && !/[a-z]{3,}_[a-z]{3,}/.test(tok)) return true;
  if (/[A-Za-z0-9)]\*\*[\w(]/.test(tok)) return true;
  if (/(^|[^A-Za-z])(sqrt|cbrt)\(/.test(tok)) return true;
  if (/[√∛∜∑∫∞π∆Δ≤≥≠≈±]/.test(tok)) return true;
  if (UNI_SCRIPTS.test(tok) && /[A-Za-z0-9)]/.test(tok)) return true;
  if (/^\(?-?\d{1,3}\)?\/\(?\d{1,3}\)?$/.test(tok) && !DATE_RE.test(tok)) return true;
  if (/^\([^()]+\)\/\([^()]+\)$/.test(tok)) return true;
  // Gleichung ohne Leerzeichen: x=3, 2x+3=7, a_1=5
  if (/^[\w.,()^]+[=<>≤≥][-\w.,()^+]+$/.test(tok) && /\d/.test(tok) && !/^[A-Za-zÄÖÜäöüß]{3,}=/.test(tok)) return true;
  return false;
}

/** Ist ein Token als Teil eines Ausdrucks denkbar? */
function mathish(tok: string, signal: boolean): boolean {
  if (OPERATOR_TOKENS.has(tok)) return true;
  if (!/^[\s\p{L}\d.,()[\]{}|^_+\-−=<>*/·×÷±√∛≈≤≥≠%!'\\∞π∑∫Δ°⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉₊₋ₙ:;]+$/u.test(tok)) return false;
  if (signal) return true;
  const letters = tok.replace(/\\[A-Za-z]+/g, '').match(/\p{L}+/gu) ?? [];
  for (const run of letters) {
    if (run.length === 1) continue;
    if (FUNCS.includes(run)) continue;
    // Koeffizient + Variable wie "5x", "2ab" (nur Kleinbuchstaben, kurz)
    if (/^[a-z]{1,3}$/.test(run) && /\d/.test(tok) && !/[äöüß]/.test(run)) {
      const idx = tok.indexOf(run);
      if (idx > 0 && /\d/.test(tok[idx - 1])) continue;
    }
    return false;
  }
  return true;
}

/** Klammern ausbalanciert? */
function balanced(s: string): boolean {
  let p = 0, b = 0;
  for (const c of s) {
    if (c === '(') p++;
    else if (c === ')') p--;
    else if (c === '{') b++;
    else if (c === '}') b--;
    if (p < 0 || b < 0) return false;
  }
  return p === 0 && b === 0;
}

/** Klartext-Mathematik → TeX (x**2, sqrt(…), 1/2, Unicode-Hochzahlen …). */
export function plainToTex(src: string): string {
  let s = src;
  if (/\\[A-Za-z]/.test(s)) {
    // bereits LaTeX (ohne Begrenzer)
    return unicodeScriptsToTex(s);
  }
  s = unicodeScriptsToTex(s);
  s = s.replace(/\*\*/g, '^');
  s = s.replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ').replace(/!=/g, '\\ne ').replace(/\+-/g, '\\pm ').replace(/=>/g, '\\Rightarrow ').replace(/–/g, '-');
  // Funktionsaufrufe mit Klammern: sqrt(…) / cbrt(…) / √(…)
  const wrapCall = (str: string, re: RegExp, make: (inner: string) => string): string => {
    let out = '';
    let i = 0;
    for (;;) {
      re.lastIndex = i;
      const m = re.exec(str);
      if (!m) break;
      out += str.slice(i, m.index);
      let j = m.index + m[0].length;
      let depth = 1;
      const start = j;
      while (j < str.length && depth > 0) {
        if (str[j] === '(') depth++;
        else if (str[j] === ')') depth--;
        j++;
      }
      out += make(str.slice(start, depth === 0 ? j - 1 : j));
      i = j;
    }
    return out + str.slice(i);
  };
  s = wrapCall(s, /sqrt\(/g, (x) => `\\sqrt{${x}}`);
  s = wrapCall(s, /cbrt\(/g, (x) => `\\sqrt[3]{${x}}`);
  s = wrapCall(s, /√\(/g, (x) => `\\sqrt{${x}}`);
  s = wrapCall(s, /∛\(/g, (x) => `\\sqrt[3]{${x}}`);
  s = s.replace(/√([A-Za-z0-9.]+)/g, '\\sqrt{$1}').replace(/∛([A-Za-z0-9.]+)/g, '\\sqrt[3]{$1}');
  // Brüche (a)/(b) und Zahl/Zahl
  s = s.replace(/\(([^()]+)\)\/\(([^()]+)\)/g, '\\frac{$1}{$2}');
  s = s.replace(/(^|[^\w.])(-?\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)(?![\w./])/g, '$1\\frac{$2}{$3}');
  // Exponenten/Indizes ohne Klammern: x^10, x^-1, e^(x+1), a_12
  s = s.replace(/\^\(([^()]*)\)/g, '^{$1}');
  s = s.replace(/\^(-?[A-Za-z0-9.]+)/g, (_m, g: string) => `^{${g}}`);
  s = s.replace(/_\(([^()]*)\)/g, '_{$1}');
  s = s.replace(/_([A-Za-z0-9]+)/g, (_m, g: string) => {
    // H_2O: nur die Ziffern tiefstellen
    const d = /^(\d+)(.*)$/.exec(g);
    return d ? `_{${d[1]}}${d[2]}` : `_{${g}}`;
  });
  s = s.replace(/(\d|\))\s*\*\s*(?=[\w(])/g, '$1\\cdot ').replace(/·/g, '\\cdot ').replace(/×/g, '\\times ').replace(/÷/g, '\\div ');
  // Funktionsnamen aufrecht
  s = s.replace(/(^|[^\\A-Za-z])(sin|cos|tan|log|ln|lg|lim|exp|max|min|arcsin|arccos|arctan)(?![A-Za-z])/g, '$1\\$2 ');
  return s;
}

/** Text mit klammerbewusster Leerzeichen-Trennung zerlegen. */
function tokenizeKeepingGroups(s: string): { tok: string; start: number; end: number }[] {
  const out: { tok: string; start: number; end: number }[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    const ws = c === undefined || (/\s/.test(c) && depth <= 0);
    if (ws) {
      if (start >= 0) out.push({ tok: s.slice(start, i), start, end: i });
      start = -1;
      depth = 0;
      continue;
    }
    if (start < 0) start = i;
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  return out;
}

interface Piece {
  kind: 'text' | 'math';
  text: string;
  tex?: string;
  auto?: boolean;
}

/** Findet Formeln in einem Textstück ohne Begrenzer. */
export function detectMath(text: string, opts: ParseOptions, detected: DetectedMath[]): Piece[] {
  if (!opts.mathAuto || !(/[\d\\^_=√∛+*/<>≤≥≠πΔ∞∑∫]/.test(text) || UNI_SCRIPTS.test(text))) return [{ kind: 'text', text }];
  const toks = tokenizeKeepingGroups(text);
  type T = { tok: string; start: number; end: number; core: string; trail: string; lead: string; sig: boolean; math: boolean; op: boolean };
  const info: T[] = toks.map((t) => {
    let core = t.tok;
    let trail = '';
    let lead = '';
    // Satzzeichen am Ende abtrennen (aber "x." nicht in "3.5")
    const m = /^(.*?)([.,;:!?]+|[.,;:!?]*["“”'„)]+[.,;:!?]*)$/.exec(core);
    if (m && m[1] && !(m[2] === ')' && balanced(core))) {
      core = m[1];
      trail = m[2];
    }
    const lm = /^(["„“(]+)(.*)$/.exec(core);
    if (lm && lm[2] && !balanced(core)) {
      lead = lm[1];
      core = lm[2];
    }
    const sig = strongSignal(core);
    const op = OPERATOR_TOKENS.has(core);
    // reines Satzzeichen (z. B. das Komma nach einer Formel mit Begrenzern) ist nie Teil einer Formel
    const math = !op && core.length > 0 && !/^[.,;:!?]+$/.test(core) && mathish(core, sig);
    return { ...t, core, trail, lead, sig, math, op };
  });
  const pieces: Piece[] = [];
  let pos = 0;
  let i = 0;
  while (i < info.length) {
    if (!(info[i].math || (info[i].op && info[i].core === '-'))) {
      i++;
      continue;
    }
    // Lauf aus Ausdrucks-Tokens sammeln
    let j = i;
    while (j + 1 < info.length) {
      const cur = info[j];
      const nx = info[j + 1];
      if (cur.trail && /[.,;:!?]/.test(cur.trail)) break;
      if (!(nx.math || nx.op)) break;
      if (nx.lead) break;
      j++;
    }
    // Operatoren am Ende abschneiden
    while (j > i && info[j].op) j--;
    const run = info.slice(i, j + 1);
    const hasSig = run.some((t) => t.sig);
    const hasRel = run.some((t) => /^(=|≠|<|>|≤|≥|<=|>=|≈|!=)$/.test(t.core));
    const hasDigitOrVar = run.some((t) => /[\d]/.test(t.core));
    const hasOp = run.some((t) => t.op);
    const accept = hasSig || (hasRel && hasDigitOrVar && run.length >= 3) || (hasOp && run.length >= 3 && run.filter((t) => t.math).every((t) => /^[\d.,]+$/.test(t.core) || t.core.length === 1) && hasRel);
    if (!accept) {
      i = j + 1;
      continue;
    }
    const first = run[0];
    const last = run[run.length - 1];
    const startIdx = first.start + first.lead.length;
    const endIdx = last.end - last.trail.length;
    const src = text.slice(startIdx, endIdx);
    if (opts.mathIgnore.includes(src) || DATE_RE.test(src)) {
      i = j + 1;
      continue;
    }
    if (startIdx > pos) pieces.push({ kind: 'text', text: text.slice(pos, startIdx) });
    const tex = plainToTex(src);
    pieces.push({ kind: 'math', text: src, tex, auto: true });
    detected.push({ src, tex });
    pos = endIdx;
    i = j + 1;
  }
  if (pos < text.length) pieces.push({ kind: 'text', text: text.slice(pos) });
  return pieces.length ? pieces : [{ kind: 'text', text }];
}

// ---------------------------------------------------------------------------
// Inline-Auszeichnung

/** Teilt in Formeln mit Begrenzern ($…$, \(…\), \[…\]), Code und Text. */
function splitDelimited(s: string): Piece[] {
  const out: Piece[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|(?<![\\\w$])\$(?=\S)((?:\\\$|[^$])+?)(?<=\S)\$(?![\d$])|`([^`]+)`/g;
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > pos) out.push({ kind: 'text', text: s.slice(pos, m.index) });
    if (m[5] !== undefined) out.push({ kind: 'text', text: `\u0001${m[5]}\u0002` });
    else {
      const tex = (m[1] ?? m[2] ?? m[3] ?? m[4]).trim();
      out.push({ kind: 'math', text: m[0], tex, auto: false });
    }
    pos = m.index + m[0].length;
  }
  if (pos < s.length) out.push({ kind: 'text', text: s.slice(pos) });
  return out;
}

/** Zeichen, die mit einem Backslash als echtes Zeichen erhalten bleiben (Markdown-Maskierung). */
const ESCAPABLE = new Set(['*', '_', '`', '|', '~', '#', '<', '>', '$']);

/**
 * Wandelt **fett**, __fett__, <u>…</u>, <b>…</b>, *kursiv* in Stilabschnitte.
 *
 * Die Auszeichnung wird mit dem Grundstil verknüpft, nicht umgeschaltet: In
 * einer Tabellenkopfzelle (Grundstil fett) bleibt „**Atom**“ fett, statt dass
 * das öffnende ** die Fettschrift ausschaltet und das schließende als Text
 * übrig bleibt. Maskierte Zeichen (\*) und Sternchen ohne Gegenstück (3 * 4,
 * x**2) bleiben als Text erhalten.
 */
function styleRuns(text: string, base: Style): { text: string; style: Style }[] {
  const out: { text: string; style: Style }[] = [];
  let mdBold = false;
  let tagBold = false;
  let mdItalic = false;
  let tagItalic = false;
  let underline = false;
  const style = (): Style => {
    const st: Style = { ...base };
    if (base.bold || mdBold || tagBold) st.bold = true;
    if (base.italic || mdItalic || tagItalic) st.italic = true;
    if (base.underline || underline) st.underline = true;
    return st;
  };
  let buf = '';
  const flush = () => {
    if (buf) {
      const st = style();
      const last = out[out.length - 1];
      if (last && !last.style.code && !st.code && last.style.bold === st.bold && last.style.italic === st.italic && last.style.underline === st.underline) last.text += buf;
      else out.push({ text: buf, style: st });
    }
    buf = '';
  };
  /** Gibt es ab `from` ein schließendes Gegenstück (direkt nach einem Nicht-Leerzeichen, nicht maskiert)? */
  const closes = (mk: string, from: number) => {
    for (let k = text.indexOf(mk, from); k > 0; k = text.indexOf(mk, k + 1)) {
      if (/\s/.test(text[k - 1]) || text[k - 1] === '\\') continue;
      return true;
    }
    return false;
  };
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    if (c === '\u0001') {
      flush();
      const end = text.indexOf('\u0002', i);
      out.push({ text: text.slice(i + 1, end < 0 ? undefined : end), style: { ...style(), code: true } });
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (c === '\\' && ESCAPABLE.has(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    if ((c === '*' || c === '_') && text[i + 1] === c) {
      const mk = c + c;
      const prev = text[i - 1] ?? ' ';
      const next = text[i + 2] ?? ' ';
      if (mdBold && /\S/.test(prev)) {
        flush();
        mdBold = false;
        i += 2;
        continue;
      }
      // __ mitten im Wort (snake__case) ist keine Auszeichnung
      if (!mdBold && /\S/.test(next) && !(c === '_' && /\w/.test(prev)) && closes(mk, i + 3)) {
        flush();
        mdBold = true;
        i += 2;
        continue;
      }
      buf += mk;
      i += 2;
      continue;
    }
    const tag = /^<(\/?)(u|ins|b|strong|i|em)>/i.exec(text.slice(i, i + 9));
    if (tag) {
      flush();
      const on = tag[1] !== '/';
      const t = tag[2].toLowerCase();
      if (t === 'u' || t === 'ins') underline = on;
      else if (t === 'b' || t === 'strong') tagBold = on;
      else tagItalic = on;
      i += tag[0].length;
      continue;
    }
    if (c === '*' || c === '_') {
      const prev = text[i - 1] ?? ' ';
      const next = text[i + 1] ?? ' ';
      const opening = !mdItalic && /\s|^|[(„"]/.test(prev) && /\S/.test(next) && text.indexOf(c, i + 2) > 0;
      const closing = mdItalic && /\S/.test(prev) && /\s|[.,;:!?)"“]|$/.test(next);
      if ((opening || closing) && !(c === '_' && /\w/.test(prev))) {
        flush();
        mdItalic = !mdItalic;
        i++;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

export function parseInlines(text: string, opts: ParseOptions, detected: DetectedMath[], base: Style = {}): Inline[] {
  const out: Inline[] = [];
  let pendingSpace = false;
  const pushWord = (w: string, style: Style) => {
    out.push({ t: 'word', text: w, style, space: pendingSpace || out.length === 0 });
    pendingSpace = false;
  };
  for (const piece of splitDelimited(text)) {
    if (piece.kind === 'math') {
      const styleNow = {};
      out.push({ t: 'math', tex: piece.tex!, src: piece.text, auto: false, space: pendingSpace || out.length === 0, style: styleNow });
      pendingSpace = false;
      continue;
    }
    for (const run of styleRuns(piece.text, base)) {
      const parts = run.style.code ? [{ kind: 'text' as const, text: run.text }] : detectMath(run.text, opts, detected);
      for (const p of parts) {
        if (p.kind === 'math') {
          out.push({ t: 'math', tex: p.tex!, src: p.text, auto: true, space: pendingSpace || out.length === 0, style: run.style });
          pendingSpace = false;
          continue;
        }
        const t = p.text;
        let i = 0;
        while (i < t.length) {
          if (/\s/.test(t[i])) {
            pendingSpace = true;
            i++;
            continue;
          }
          let j = i;
          while (j < t.length && !/\s/.test(t[j])) j++;
          pushWord(t.slice(i, j), run.style);
          i = j;
        }
      }
    }
  }
  if (out.length) out[0].space = false;
  return out;
}

// ---------------------------------------------------------------------------
// Blöcke

const RESULT_RE = /^(\*\*|__)?(Ergebnis(se)?|Lösung(en)?|Antwort|Endergebnis|Resultat|Antwortsatz|L)\s*(\*\*|__)?\s*:/i;
const RESULT_INTRO_RE = /(Lösung(en)?|Ergebnis(se)?|Ergebnis lautet|lauten|ist also|erhält man|folgt)\s*:?\s*(\*\*|__)?\s*$/i;
const TASK_RE = /^(\*\*|__)?(Aufgabe|Übung|Übungsaufgabe|Teilaufgabe|Beispiel|Nr\.)\s*\d+[a-z]?\b/i;

function isDisplayStart(line: string): boolean {
  return /^\s*(\$\$|\\\[|\\begin\{(equation|align|aligned|gather|gathered|cases|multline|eqnarray|split|matrix|pmatrix|bmatrix|array)\*?\})/.test(line);
}

export function parseText(raw: string, opts: ParseOptions = { mathAuto: true, mathIgnore: [] }): { blocks: Block[]; detected: DetectedMath[] } {
  const lines = normalizeText(raw).split('\n');
  const blocks: Block[] = [];
  const detected: DetectedMath[] = [];
  const seen = new Map<string, number>();
  const keyFor = (base: string) => {
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}#${n}`;
  };

  // Fußnotenverweis im Text („Fußnote*“): Sternchen direkt hinter einem Wort, das kein
  // Gegenstück für Fett/Kursiv hat. Dann ist eine einzelne Zeile „* Quelle …“ eine Fußnote
  // und kein Aufzählungspunkt – das Sternchen bleibt sichtbar.
  const footnoteRef = lines.some((l) => /[^\s*\\]\*(?=[\s.,;:!?)]|$)/.test(l.replace(/`[^`]*`/g, '').replace(/\*\*[^*]+\*\*|\*[^*\s][^*]*\*/g, '')));
  const starBullet = (l: string | undefined) => l !== undefined && /^\s*\*\s+\S/.test(l);
  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i].replace(/\t/g, '    ');
    const line = rawLine.replace(/\s+$/, '');
    const trimmed = line.trim();
    if (trimmed === '') {
      blocks.push({ kind: 'blank', key: `blank-${blocks.length}` });
      i++;
      continue;
    }
    const lead = line.length - line.trimStart().length;

    // Codeblöcke: ```graph / ```geo werden Grafiken, andere Codeblöcke normaler Text
    const fence = /^(`{3,}|~{3,})\s*([A-Za-zÄÖÜäöü]*)\s*$/.exec(trimmed);
    if (fence) {
      let j = i + 1;
      const body: string[] = [];
      while (j < lines.length && !lines[j].trim().startsWith(fence[1])) body.push(lines[j++]);
      const lang = fence[2].toLowerCase();
      const fig = FIGURE_LANGS[lang];
      if (fig) {
        blocks.push({ kind: 'figure', key: keyFor(`fig|${lang}|${body.join('\n')}`), fig, body: body.join('\n') });
        i = j + 1;
        continue;
      }
      // Anderer Codeblock: Inhalt wörtlich als Text (Sternchen, Unterstriche,
      // Dollarzeichen bleiben erhalten; keine Formelerkennung)
      body.forEach((codeLine, li) => {
        const t = codeLine.replace(/\t/g, '    ').replace(/\s+$/, '');
        if (!t.trim()) {
          blocks.push({ kind: 'blank', key: `blank-${blocks.length}` });
          return;
        }
        const codeLead = t.length - t.trimStart().length;
        const inlines: Inline[] = t
          .trim()
          .split(/\s+/)
          .map((w, wi) => ({ t: 'word' as const, text: w, style: { code: true }, space: wi > 0 }));
        blocks.push({ kind: 'para', key: keyFor(`code|${li}|${t}`), inlines, heading: 0, indent: Math.min(4, Math.floor(codeLead / 2)), marker: null, result: false, task: false });
      });
      i = j + 1;
      continue;
    }

    // Abgesetzte Formeln (auch über mehrere Zeilen)
    if (isDisplayStart(trimmed)) {
      let buf = trimmed;
      let j = i;
      const closer = trimmed.startsWith('$$') ? '$$' : trimmed.startsWith('\\[') ? '\\]' : null;
      const envName = /^\\begin\{([a-z]+\*?)\}/.exec(trimmed)?.[1];
      const done = (s: string) => {
        if (closer === '$$') return s.length > 2 && s.slice(2).includes('$$');
        if (closer === '\\]') return s.includes('\\]');
        return envName ? s.includes(`\\end{${envName}}`) : true;
      };
      while (!done(buf) && j + 1 < lines.length) {
        j++;
        buf += '\n' + lines[j];
      }
      let tex = buf;
      let after = '';
      if (closer === '$$') {
        const end = buf.indexOf('$$', 2);
        tex = buf.slice(2, end < 0 ? undefined : end);
        after = end < 0 ? '' : buf.slice(end + 2);
      } else if (closer === '\\]') {
        const end = buf.indexOf('\\]');
        tex = buf.slice(2, end < 0 ? undefined : end);
        after = end < 0 ? '' : buf.slice(end + 2);
      }
      tex = tex.trim();
      const prevPara = [...blocks].reverse().find((b) => b.kind !== 'blank');
      const result =
        /\\boxed/.test(tex) ||
        (!!prevPara && ((prevPara.kind === 'math' && prevPara.result) || (prevPara.kind === 'para' && prevPara.inlines.length > 0 && RESULT_INTRO_RE.test(inlineText(prevPara.inlines)))));
      if (tex) blocks.push({ kind: 'math', key: keyFor(`$${tex}`), tex, src: buf, result, indent: Math.min(4, Math.floor(lead / 2)) });
      i = j + 1;
      if (after.trim()) lines.splice(i, 0, after);
      continue;
    }

    // Tabellen
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const rows: Inline[][][] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const l = lines[j].trim();
        if (!/^\|?\s*:?-{2,}/.test(l)) {
          const cells = splitCells(l);
          rows.push(cells.map((c, ci) => parseInlines(c, opts, detected, rows.length === 0 ? { bold: true } : ci < 0 ? {} : {})));
        }
        j++;
      }
      blocks.push({ kind: 'table', key: keyFor(`|${lines.slice(i, j).join('\n')}`), rows });
      i = j;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'rule', key: keyFor('---') });
      i++;
      continue;
    }

    let indent = Math.min(4, Math.floor(lead / 2));
    let text = trimmed;
    let heading = 0;
    let marker: string | null = null;
    const q = /^>\s?(.*)$/.exec(text);
    if (q) {
      text = q[1];
      indent = Math.min(4, indent + 1);
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(text);
    if (h) {
      heading = h[1].length;
      text = h[2].replace(/\s+#+\s*$/, '');
      indent = 0;
    } else {
      const b = BULLET_RE.exec(text);
      const n = b ? null : NUMBER_RE.exec(text);
      const footnote = !!b && b[1] === '*' && footnoteRef && !starBullet(lines[i - 1]) && !starBullet(lines[i + 1]);
      if (footnote && b) text = `\\* ${b[2]}`;
      else if (b && !(b[1] === '*' && /\*\*/.test(text.slice(0, 3))) && !(b[1] === '-' && /^\d/.test(b[2]) && /[=+]/.test(b[2]))) {
        marker = b[1] === '-' || b[1] === '–' ? '–' : '•';
        text = b[2];
      } else if (n) {
        marker = n[1];
        text = n[2];
      }
    }
    // Ganze Zeile fett → wie Zwischenüberschrift
    const boldLine = /^(\*\*|__)([^*_].*?)(\*\*|__):?$/.exec(text);
    const task = TASK_RE.test(text);
    if (!heading && !marker && task && text.length < 90 && !/[.!?]$/.test(text.replace(/[*_]+$/, ''))) heading = 3;
    if (!heading && !marker && boldLine && text.length < 80 && !boldLine[2].includes('**')) {
      heading = 4;
      text = boldLine[2];
    }
    text = text.replace(/ {2,}/g, ' ');
    const resultLine = RESULT_RE.test(text);
    const inlines = parseInlines(text, opts, detected, heading ? {} : {});
    // Eine Zeile, die nur aus einer Formel besteht, wird abgesetzt gesetzt.
    if (!heading && !marker && inlines.length === 1 && inlines[0].t === 'math') {
      const m = inlines[0];
      const prevPara = [...blocks].reverse().find((bk) => bk.kind !== 'blank');
      const result = /\\boxed/.test(m.tex) || (!!prevPara && ((prevPara.kind === 'math' && prevPara.result) || (prevPara.kind === 'para' && RESULT_INTRO_RE.test(inlineText(prevPara.inlines)))));
      blocks.push({ kind: 'math', key: keyFor(`$${m.tex}`), tex: m.tex, src: m.src, result, indent });
      i++;
      continue;
    }
    const base = `${heading ? '#' : ''}${indent}|${marker ?? ''}|${text}`;
    blocks.push({ kind: 'para', key: keyFor(base), inlines, heading, indent, marker, result: resultLine, task: task || /Aufgabe\s*\d/i.test(heading ? text : '') });
    i++;
  }
  while (blocks.length && blocks[blocks.length - 1].kind === 'blank') blocks.pop();
  return { blocks, detected };
}

function splitCells(line: string): string[] {
  let l = line.trim();
  if (l.startsWith('|')) l = l.slice(1);
  if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let inMath = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '$' && l[i - 1] !== '\\') inMath = !inMath;
    if (c === '\\' && l[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (c === '|' && !inMath) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

export function inlineText(inl: Inline[]): string {
  return inl.map((x) => (x.t === 'word' ? x.text : x.src)).join(' ');
}

/**
 * Entfernt alle Fett-Auszeichnungen (**…**, __…__, <b>, <strong>) aus dem Text.
 * Es werden genau die Marker entfernt, die {@link styleRuns} als fett liest;
 * Codeblöcke, Inline-Code, Formeln, maskierte Sternchen (\*) und Rechenzeichen
 * (3 * 4, x**2 ohne Gegenstück) bleiben unverändert. Kursiv bleibt kursiv.
 */
export function stripBold(raw: string): string {
  const lines = raw.split('\n');
  const out: string[] = [];
  let chunk: string[] = [];
  let fence: string | null = null;
  const flushChunk = () => {
    if (chunk.length) out.push(stripBoldText(chunk.join('\n')));
    chunk = [];
  };
  for (const line of lines) {
    const f = /^\s*(```+|~~~+)/.exec(line);
    if (fence) {
      out.push(line);
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
    } else if (f) {
      flushChunk();
      fence = f[1];
      out.push(line);
    } else chunk.push(line);
  }
  flushChunk();
  return out.join('\n');
}

function stripBoldText(s: string): string {
  const re = /\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|(?<![\\\w$])\$(?=\S)((?:\\\$|[^$])+?)(?<=\S)\$(?![\d$])|`([^`]+)`/g;
  let res = '';
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    res += stripBoldPlain(s.slice(pos, m.index)) + m[0];
    pos = m.index + m[0].length;
  }
  return res + stripBoldPlain(s.slice(pos));
}

function stripBoldPlain(text: string): string {
  let out = '';
  let mdBold = false;
  const closes = (mk: string, from: number) => {
    for (let k = text.indexOf(mk, from); k > 0; k = text.indexOf(mk, k + 1)) {
      if (/\s/.test(text[k - 1]) || text[k - 1] === '\\') continue;
      return true;
    }
    return false;
  };
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    if (c === '\\' && ESCAPABLE.has(text[i + 1])) {
      out += c + text[i + 1];
      i += 2;
      continue;
    }
    if ((c === '*' || c === '_') && text[i + 1] === c) {
      const mk = c + c;
      const prev = text[i - 1] ?? ' ';
      const next = text[i + 2] ?? ' ';
      if (mdBold && /\S/.test(prev)) {
        mdBold = false;
        i += 2;
        continue;
      }
      if (!mdBold && /\S/.test(next) && !(c === '_' && /\w/.test(prev)) && closes(mk, i + 3)) {
        mdBold = true;
        i += 2;
        continue;
      }
      out += mk;
      i += 2;
      continue;
    }
    const tag = /^<\/?(b|strong)>/i.exec(text.slice(i, i + 9));
    if (tag) {
      i += tag[0].length;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Enthält der Text Fett-Auszeichnungen, die {@link stripBold} entfernen würde? */
export function hasBold(raw: string): boolean {
  return stripBold(raw) !== raw;
}
