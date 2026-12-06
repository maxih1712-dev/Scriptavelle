// Kleiner, robuster LaTeX-Parser für Schulmathematik (Teilmenge von KaTeX).
// Unbekannte Befehle werden nicht verschluckt, sondern als Text angezeigt.

export type AtomClass = 'ord' | 'op' | 'bin' | 'rel' | 'open' | 'close' | 'punct' | 'inner';

export type MNode =
  | { t: 'sym'; ch: string; cls: AtomClass; upright?: boolean }
  | { t: 'group'; body: MNode[]; cls?: AtomClass }
  | { t: 'supsub'; base: MNode | null; sup?: MNode[]; sub?: MNode[] }
  | { t: 'frac'; num: MNode[]; den: MNode[]; bar: boolean; size?: 'd' | 't'; delims?: [string, string] }
  | { t: 'sqrt'; body: MNode[]; index?: MNode[] }
  | { t: 'left'; l: string; r: string; body: MNode[] }
  | { t: 'text'; s: string; bold?: boolean }
  | { t: 'bigop'; ch: string; limits: boolean }
  | { t: 'func'; name: string; limits: boolean }
  | { t: 'accent'; kind: AccentKind; body: MNode[] }
  | { t: 'array'; rows: MNode[][][]; kind: ArrayKind; cols?: string }
  | { t: 'space'; em: number }
  | { t: 'boxed'; body: MNode[] }
  | { t: 'bold'; body: MNode[] }
  | { t: 'stack'; top: MNode[]; body: MNode[]; under?: boolean }
  | { t: 'cancel'; body: MNode[] }
  | { t: 'tag'; body: MNode[] };

export type AccentKind = 'vec' | 'bar' | 'hat' | 'dot' | 'ddot' | 'tilde' | 'overline' | 'underline' | 'overarrow' | 'underbrace' | 'overbrace';
export type ArrayKind = 'matrix' | 'pmatrix' | 'bmatrix' | 'Bmatrix' | 'vmatrix' | 'Vmatrix' | 'cases' | 'rcases' | 'aligned' | 'gathered' | 'array';

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'π', rho: 'ρ', varrho: 'ρ',
  sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

const REL: Record<string, string> = {
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼',
  simeq: '≃', cong: '≅', propto: '∝', to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', gets: '←', longleftarrow: '←',
  Rightarrow: '⇒', implies: '⇒', Longrightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', Longleftrightarrow: '⇔',
  leftrightarrow: '↔', mapsto: '↦', in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  perp: '⊥', parallel: '∥', mid: '∣', ll: '≪', gg: '≫', lt: '<', gt: '>', coloneqq: '≔', doteq: '≐', models: '⊨',
  uparrow: '↑', downarrow: '↓', nearrow: '↗', searrow: '↘',
};

const BIN: Record<string, string> = {
  pm: '±', mp: '∓', cdot: '·', times: '×', div: '÷', ast: '∗', star: '⋆', circ: '∘', bullet: '•', cup: '∪', cap: '∩',
  setminus: '∖', wedge: '∧', land: '∧', vee: '∨', lor: '∨', oplus: '⊕', otimes: '⊗', centerdot: '·',
};

const ORD: Record<string, string> = {
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃', nexists: '∄', emptyset: '∅', varnothing: '∅', angle: '∠',
  measuredangle: '∠', triangle: '△', degree: '°', prime: '′', ell: 'ℓ', hbar: 'ℏ', neg: '¬', lnot: '¬', top: '⊤', bot: '⊥',
  ldots: '…', dots: '…', dotsc: '…', dotsb: '⋯', cdots: '⋯', vdots: '⋮', ddots: '⋱', aleph: 'ℵ', Re: 'ℜ', Im: 'ℑ',
  checkmark: '✓', square: '□', Box: '□', blacksquare: '■', diamond: '◇', backslash: '∖', surd: '√', S: '§', P: '¶',
  euro: '€', lightning: '↯', complement: '∁',
};

const OPEN: Record<string, string> = { langle: '⟨', lbrace: '{', lbrack: '[', lfloor: '⌊', lceil: '⌈', lvert: '|', lVert: '‖', lparen: '(' };
const CLOSE: Record<string, string> = { rangle: '⟩', rbrace: '}', rbrack: ']', rfloor: '⌋', rceil: '⌉', rvert: '|', rVert: '‖', rparen: ')' };

const BIGOP: Record<string, string> = {
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⊕', bigotimes: '⊗',
};

const FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'arccot', 'sinh', 'cosh', 'tanh', 'coth', 'log', 'ln', 'lg',
  'exp', 'det', 'gcd', 'deg', 'dim', 'ker', 'arg', 'hom', 'Pr', 'sgn', 'tg', 'ctg', 'ggT', 'kgV',
]);
const LIMFUNCS = new Set(['lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'argmax', 'argmin']);

const ACCENTS: Record<string, AccentKind> = {
  vec: 'vec', bar: 'bar', overline: 'overline', hat: 'hat', widehat: 'hat', dot: 'dot', ddot: 'ddot', tilde: 'tilde',
  widetilde: 'tilde', underline: 'underline', overrightarrow: 'overarrow', overleftrightarrow: 'overarrow', underbrace: 'underbrace',
  overbrace: 'overbrace', mathring: 'dot',
};

const BLACKBOARD: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', E: '𝔼' };

const SPACES: Record<string, number> = {
  ',': 3 / 18, ':': 4 / 18, '>': 4 / 18, ';': 5 / 18, '!': -3 / 18, ' ': 0.3, quad: 1, qquad: 2, enspace: 0.5, thinspace: 3 / 18,
  medspace: 4 / 18, thickspace: 5 / 18, negthinspace: -3 / 18, nobreakspace: 0.3,
};

const IGNORE = new Set([
  'displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr',
  'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr', 'bigm', 'Bigm', 'nonumber', 'notag', 'notag*', 'left.', 'middle', 'relax',
  'mathstrut', 'strut', 'allowbreak', 'nobreak', 'quad*', 'hfill', 'centering', 'noindent',
]);

export class TexError extends Error {}

type Tok = { k: 'cmd'; v: string } | { k: 'ch'; v: string } | { k: 'open' } | { k: 'close' } | { k: 'sup' } | { k: 'sub' } | { k: 'amp' } | { k: 'nl' } | { k: 'ws' };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const chars = Array.from(src);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === '\\') {
      const n = chars[i + 1];
      if (n === undefined) break;
      if (n === '\\') {
        out.push({ k: 'nl' });
        i++;
        // optionaler Abstand [2mm]
        if (chars[i + 1] === '[') {
          const end = chars.indexOf(']', i + 1);
          if (end > 0 && end - i < 12) i = end;
        }
        continue;
      }
      if (/[A-Za-z]/.test(n)) {
        let j = i + 1;
        let name = '';
        while (j < chars.length && /[A-Za-z]/.test(chars[j])) name += chars[j++];
        out.push({ k: 'cmd', v: name });
        i = j - 1;
        // Leerzeichen nach Befehlen gehören nicht zum Inhalt
        continue;
      }
      out.push({ k: 'cmd', v: n });
      i++;
      continue;
    }
    if (c === '{') out.push({ k: 'open' });
    else if (c === '}') out.push({ k: 'close' });
    else if (c === '^') out.push({ k: 'sup' });
    else if (c === '_') out.push({ k: 'sub' });
    else if (c === '&') out.push({ k: 'amp' });
    else if (/\s/.test(c)) {
      if (out.length && out[out.length - 1].k !== 'ws') out.push({ k: 'ws' });
    } else if (c === '%') {
      // Kommentar bis Zeilenende
      while (i < chars.length && chars[i] !== '\n') i++;
    } else out.push({ k: 'ch', v: c });
  }
  return out;
}

const charClass = (c: string): AtomClass => {
  if ('+−-±∓·×÷∗∘∪∩∧∨⊕⊗∖'.includes(c)) return 'bin';
  if ('=<>≤≥≠≈≡∼≃≅∝→←⇒⇐⇔↔↦∈∉∋⊂⊆⊃⊇⊥∥∣≪≫≔:↑↓'.includes(c)) return 'rel';
  if ('([{⟨⌊⌈'.includes(c)) return 'open';
  if (')]}⟩⌋⌉'.includes(c)) return 'close';
  if (',;'.includes(c)) return 'punct';
  if ('∑∏∫∬∭∮'.includes(c)) return 'op';
  return 'ord';
};

const UNI_SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i', 'ˣ': 'x' };
const UNI_SUB: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ₓ': 'x', 'ᵢ': 'i', 'ⱼ': 'j', 'ₙ': 'n', 'ₘ': 'm', 'ₖ': 'k' };

/** Unicode-Hoch-/Tiefzahlen in ^{…}/_{…} umwandeln. */
export function unicodeScriptsToTex(s: string): string {
  let out = '';
  const chars = Array.from(s);
  for (let i = 0; i < chars.length; ) {
    const c = chars[i];
    if (UNI_SUP[c]) {
      let r = '';
      while (i < chars.length && UNI_SUP[chars[i]]) r += UNI_SUP[chars[i++]];
      out += `^{${r}}`;
    } else if (UNI_SUB[c]) {
      let r = '';
      while (i < chars.length && UNI_SUB[chars[i]]) r += UNI_SUB[chars[i++]];
      out += `_{${r}}`;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** mhchem-ähnliche Umwandlung: \ce{H2O} → H_{2}O, Pfeile, Ladungen. */
export function chemToTex(s: string): string {
  let t = s.trim();
  t = t.replace(/<=>|<->/g, ' \\rightleftharpoons ').replace(/->/g, ' \\rightarrow ').replace(/<-/g, ' \\leftarrow ');
  // Ladungen: ^{2+} bleiben, "Na+" am Ende eines Elements → ^{+}
  t = t.replace(/([A-Z][a-z]?|\))(\d+)/g, '$1_{$2}');
  t = t.replace(/([A-Za-z\])}])\^?([0-9]*[+-])(?=\s|$)/g, '$1^{$2}');
  t = t.replace(/\\rightleftharpoons/g, '\\Leftrightarrow');
  return `\\mathrm{${t}}`;
}

class Parser {
  private i = 0;
  private toks: Tok[];
  constructor(toks: Tok[]) {
    this.toks = toks;
  }
  private peek(): Tok | undefined {
    return this.toks[this.i];
  }
  private skipWs() {
    while (this.peek()?.k === 'ws') this.i++;
  }

  parseList(stop: (t: Tok) => boolean): MNode[] {
    const list: MNode[] = [];
    while (this.i < this.toks.length) {
      const t = this.peek()!;
      if (stop(t)) break;
      if (t.k === 'ws') {
        this.i++;
        continue;
      }
      if (t.k === 'sup' || t.k === 'sub') {
        this.i++;
        const arg = this.parseArg();
        const key = t.k === 'sup' ? 'sup' : 'sub';
        const last = list[list.length - 1];
        if (last && last.t === 'supsub' && !last[key]) {
          last[key] = arg;
          continue;
        }
        const base = list.pop() ?? null;
        list.push(key === 'sup' ? { t: 'supsub', base, sup: arg } : { t: 'supsub', base, sub: arg });
        continue;
      }
      const n = this.parseAtom();
      if (n) {
        if (Array.isArray(n)) list.push(...n);
        else list.push(n);
      }
    }
    return list;
  }

  /** Ein Argument: {…} oder ein einzelnes Zeichen/Befehl. */
  parseArg(): MNode[] {
    this.skipWs();
    const t = this.peek();
    if (!t) return [];
    if (t.k === 'open') {
      this.i++;
      const body = this.parseList((x) => x.k === 'close');
      if (this.peek()?.k === 'close') this.i++;
      return body;
    }
    if (t.k === 'close' || t.k === 'amp' || t.k === 'nl') return [];
    const a = this.parseAtom();
    return a ? (Array.isArray(a) ? a : [a]) : [];
  }

  /** Rohtext eines {…}-Arguments (für \text, \begin{…}). */
  rawArg(): string {
    this.skipWs();
    const t = this.peek();
    if (!t) return '';
    if (t.k !== 'open') {
      this.i++;
      return tokText(t);
    }
    this.i++;
    let depth = 1;
    let s = '';
    while (this.i < this.toks.length) {
      const x = this.toks[this.i++];
      if (x.k === 'open') depth++;
      if (x.k === 'close' && --depth === 0) break;
      s += tokText(x);
    }
    return s;
  }

  optArg(): MNode[] | undefined {
    this.skipWs();
    const t = this.peek();
    if (t?.k === 'ch' && t.v === '[') {
      this.i++;
      const body = this.parseList((x) => x.k === 'ch' && x.v === ']');
      if (this.peek()?.k === 'ch') this.i++;
      return body;
    }
    return undefined;
  }

  delimiter(): string {
    this.skipWs();
    const t = this.peek();
    if (!t) return '.';
    this.i++;
    if (t.k === 'ch') return t.v === '.' ? '.' : t.v;
    if (t.k === 'cmd') {
      if (t.v === '{' || t.v === '}') return t.v;
      if (t.v === '|') return '‖';
      return OPEN[t.v] ?? CLOSE[t.v] ?? (t.v === 'vert' ? '|' : t.v === 'Vert' ? '‖' : '.');
    }
    return '.';
  }

  parseAtom(): MNode | MNode[] | null {
    const t = this.toks[this.i++];
    switch (t.k) {
      case 'open': {
        const body = this.parseList((x) => x.k === 'close');
        if (this.peek()?.k === 'close') this.i++;
        return { t: 'group', body };
      }
      case 'close':
        return null;
      case 'amp':
      case 'nl':
        return null;
      case 'ch': {
        const c = t.v;
        if (c === "'") return { t: 'sym', ch: '′', cls: 'ord' };
        if (c === '-') return { t: 'sym', ch: '−', cls: 'bin' };
        if (c === '*') return { t: 'sym', ch: '·', cls: 'bin' };
        return { t: 'sym', ch: c, cls: charClass(c) };
      }
      case 'cmd':
        return this.command(t.v);
      default:
        return null;
    }
  }

  command(name: string): MNode | MNode[] | null {
    if (SPACES[name] !== undefined) return { t: 'space', em: SPACES[name] };
    if (name === '~') return { t: 'space', em: 0.3 };
    if (name === 'hspace' || name === 'hskip' || name === 'kern' || name === 'mkern') {
      this.rawArg();
      return { t: 'space', em: 0.5 };
    }
    if (IGNORE.has(name)) return null;
    if (GREEK[name]) return { t: 'sym', ch: GREEK[name], cls: 'ord' };
    if (REL[name]) return { t: 'sym', ch: REL[name], cls: 'rel' };
    if (BIN[name]) return { t: 'sym', ch: BIN[name], cls: 'bin' };
    if (ORD[name]) return { t: 'sym', ch: ORD[name], cls: 'ord' };
    if (OPEN[name]) return { t: 'sym', ch: OPEN[name], cls: 'open' };
    if (CLOSE[name]) return { t: 'sym', ch: CLOSE[name], cls: 'close' };
    if (BIGOP[name]) return { t: 'bigop', ch: BIGOP[name], limits: !/int$/.test(name) };
    if (FUNCS.has(name)) return { t: 'func', name, limits: false };
    if (LIMFUNCS.has(name)) return { t: 'func', name: name === 'limsup' ? 'lim sup' : name === 'liminf' ? 'lim inf' : name, limits: true };
    if (ACCENTS[name]) return { t: 'accent', kind: ACCENTS[name], body: this.parseArg() };
    if ('{}%$#&_'.includes(name) && name.length === 1) {
      if (name === '{') return { t: 'sym', ch: '{', cls: 'open' };
      if (name === '}') return { t: 'sym', ch: '}', cls: 'close' };
      return { t: 'sym', ch: name, cls: 'ord' };
    }
    if (name === '|') return { t: 'sym', ch: '‖', cls: 'ord' };
    if (name === 'vert') return { t: 'sym', ch: '|', cls: 'ord' };
    if (name === 'Vert') return { t: 'sym', ch: '‖', cls: 'ord' };
    switch (name) {
      case 'frac':
      case 'dfrac':
      case 'tfrac':
      case 'cfrac': {
        const num = this.parseArg();
        const den = this.parseArg();
        return { t: 'frac', num, den, bar: true, size: name === 'dfrac' || name === 'cfrac' ? 'd' : name === 'tfrac' ? 't' : undefined };
      }
      case 'binom':
      case 'dbinom':
      case 'tbinom': {
        const num = this.parseArg();
        const den = this.parseArg();
        return { t: 'frac', num, den, bar: false, delims: ['(', ')'] };
      }
      case 'sqrt': {
        const index = this.optArg();
        return { t: 'sqrt', body: this.parseArg(), index };
      }
      case 'left': {
        const l = this.delimiter();
        const body = this.parseList((x) => x.k === 'cmd' && x.v === 'right');
        let r = '.';
        if (this.peek()?.k === 'cmd') {
          this.i++;
          r = this.delimiter();
        }
        return { t: 'left', l, r, body };
      }
      case 'right':
        this.delimiter();
        return null;
      case 'text':
      case 'textrm':
      case 'textnormal':
      case 'mbox':
      case 'textit':
      case 'textsf':
      case 'texttt':
      case 'hbox':
        return { t: 'text', s: this.rawArg() };
      case 'textbf':
        return { t: 'text', s: this.rawArg(), bold: true };
      case 'mathrm':
      case 'operatorname':
      case 'mathit':
      case 'mathsf':
      case 'mathtt':
      case 'mathcal':
      case 'mathscr':
      case 'mathfrak':
      case 'rm':
      case 'it': {
        if (name === 'rm' || name === 'it') return null;
        const body = this.parseArg();
        const ups = body.map((n) => (n.t === 'sym' ? { ...n, upright: true } : n));
        return name === 'operatorname' ? { t: 'group', body: ups, cls: 'op' } : { t: 'group', body: ups };
      }
      case 'mathbf':
      case 'boldsymbol':
      case 'bm':
      case 'pmb':
        return { t: 'bold', body: this.parseArg() };
      case 'mathbb': {
        const raw = this.rawArg().trim();
        return raw.split('').map((c) => ({ t: 'sym' as const, ch: BLACKBOARD[c] ?? c, cls: 'ord' as const }));
      }
      case 'boxed':
      case 'fbox':
      case 'framebox':
        return { t: 'boxed', body: this.parseArg() };
      case 'cancel':
      case 'bcancel':
      case 'xcancel':
      case 'sout':
        return { t: 'cancel', body: this.parseArg() };
      case 'color':
        this.rawArg();
        return null;
      case 'textcolor':
      case 'colorbox': {
        this.rawArg();
        return { t: 'group', body: this.parseArg() };
      }
      case 'ce':
      case 'pu': {
        const raw = this.rawArg();
        const inner = new Parser(tokenize(chemToTex(raw)));
        return { t: 'group', body: inner.parseList(() => false) };
      }
      case 'overset':
      case 'stackrel': {
        const top = this.parseArg();
        const body = this.parseArg();
        return { t: 'stack', top, body };
      }
      case 'underset': {
        const top = this.parseArg();
        const body = this.parseArg();
        return { t: 'stack', top, body, under: true };
      }
      case 'not': {
        const next = this.parseArg();
        const n0 = next[0];
        if (n0 && n0.t === 'sym') {
          const neg: Record<string, string> = { '=': '≠', '∈': '∉', '<': '≮', '>': '≯', '≤': '≰', '≥': '≱', '≡': '≢', '⊂': '⊄', '∼': '≁' };
          return { t: 'sym', ch: neg[n0.ch] ?? n0.ch, cls: 'rel' };
        }
        return { t: 'cancel', body: next };
      }
      case 'pmod': {
        const arg = this.parseArg();
        return [{ t: 'space', em: 0.5 }, { t: 'sym', ch: '(', cls: 'open' }, { t: 'func', name: 'mod', limits: false }, { t: 'space', em: 0.2 }, ...arg, { t: 'sym', ch: ')', cls: 'close' }];
      }
      case 'bmod':
      case 'mod':
        return { t: 'func', name: 'mod', limits: false };
      case 'substack': {
        const p = new Parser(this.rawArgTokens());
        const rows = p.parseRows();
        return { t: 'array', rows, kind: 'gathered' };
      }
      case 'tag': {
        const s = this.rawArg();
        return { t: 'tag', body: [{ t: 'text', s: `(${s})` }] };
      }
      case 'label':
      case 'ref':
        this.rawArg();
        return null;
      case 'begin':
        return this.environment(this.rawArg().trim());
      case 'end':
        this.rawArg();
        return null;
      case 'percent':
        return { t: 'sym', ch: '%', cls: 'ord' };
      case 'rightleftharpoons':
        return { t: 'sym', ch: '⇌', cls: 'rel' };
      case 'dfrac*':
        return null;
    }
    // Unbekannter Befehl: sichtbar lassen statt verschlucken
    return { t: 'text', s: name };
  }

  private rawArgTokens(): Tok[] {
    this.skipWs();
    if (this.peek()?.k !== 'open') return [];
    this.i++;
    let depth = 1;
    const out: Tok[] = [];
    while (this.i < this.toks.length) {
      const x = this.toks[this.i++];
      if (x.k === 'open') depth++;
      if (x.k === 'close' && --depth === 0) break;
      out.push(x);
    }
    return out;
  }

  /** Zeilen/Spalten bis \end{…}. */
  parseRows(endName?: string): MNode[][][] {
    const rows: MNode[][][] = [];
    let row: MNode[][] = [];
    const isEnd = (x: Tok) => x.k === 'cmd' && x.v === 'end';
    for (;;) {
      const cell = this.parseList((x) => x.k === 'amp' || x.k === 'nl' || isEnd(x));
      row.push(cell);
      const t = this.peek();
      if (!t) break;
      if (t.k === 'amp') {
        this.i++;
        continue;
      }
      if (t.k === 'nl') {
        this.i++;
        rows.push(row);
        row = [];
        continue;
      }
      if (isEnd(t)) {
        this.i++;
        const nm = this.rawArg();
        if (!endName || nm.replace('*', '') === endName.replace('*', '')) break;
        continue;
      }
    }
    if (row.length && !(row.length === 1 && row[0].length === 0)) rows.push(row);
    return rows;
  }

  environment(name: string): MNode | null {
    const base = name.replace(/\*$/, '');
    let kind: ArrayKind = 'aligned';
    let cols: string | undefined;
    switch (base) {
      case 'matrix':
      case 'smallmatrix':
        kind = 'matrix';
        break;
      case 'pmatrix':
      case 'bmatrix':
      case 'Bmatrix':
      case 'vmatrix':
      case 'Vmatrix':
        kind = base;
        break;
      case 'cases':
      case 'dcases':
        kind = 'cases';
        break;
      case 'rcases':
        kind = 'rcases';
        break;
      case 'gathered':
      case 'gather':
      case 'multline':
      case 'equation':
      case 'center':
        kind = 'gathered';
        break;
      case 'array':
      case 'tabular':
      case 'subarray':
        kind = 'array';
        cols = this.rawArg().replace(/[^lcr]/g, '');
        break;
      case 'aligned':
      case 'align':
      case 'alignat':
      case 'alignedat':
      case 'split':
      case 'eqnarray':
      case 'flalign':
      default:
        kind = 'aligned';
        if (base === 'alignat' || base === 'alignedat') this.rawArg();
        break;
    }
    const rows = this.parseRows(name);
    return { t: 'array', rows, kind, cols };
  }
}

function tokText(t: Tok): string {
  switch (t.k) {
    case 'cmd':
      return t.v.length === 1 && !/[A-Za-z]/.test(t.v) ? t.v : `\\${t.v} `;
    case 'ch':
      return t.v;
    case 'open':
      return '{';
    case 'close':
      return '}';
    case 'sup':
      return '^';
    case 'sub':
      return '_';
    case 'amp':
      return '&';
    case 'nl':
      return '\n';
    case 'ws':
      return ' ';
  }
}

export function parseTex(src: string): MNode[] {
  const p = new Parser(tokenize(unicodeScriptsToTex(src)));
  return p.parseList(() => false);
}
