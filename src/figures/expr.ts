// Sicherer Parser für Funktionsterme (ohne eval): f(x) = 0,5x^2 - 3x + 1,
// sin(x), √(x+1), \frac{1}{x}, |x|, 2^x, e^(-x) …

export type Fn = (x: number) => number;

type Node =
  | { k: 'n'; v: number }
  | { k: 'x' }
  | { k: 'u'; op: '-'; a: Node }
  | { k: 'b'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }
  | { k: 'f'; name: string; a: Node };

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  ln: Math.log,
  log: Math.log10,
  lg: Math.log10,
  exp: Math.exp,
  abs: Math.abs,
};

/** TeX- und Unicode-Schreibweisen in einfache Termschreibweise übersetzen. */
export function normalizeTerm(src: string): string {
  let s = src.trim();
  s = s.replace(/\\left|\\right|\\,|\\;|\\!/g, '');
  // \frac{a}{b} (auch verschachtelt, von innen nach außen)
  for (let n = 0; n < 8 && /\\[dt]?frac/.test(s); n++) s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))');
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, 'sqrt($1)');
  s = s.replace(/\\(cdot|times)/g, '*');
  s = s.replace(/\\pi/g, 'π');
  s = s.replace(/\\(sin|cos|tan|ln|log|exp|arcsin|arccos|arctan|sinh|cosh|tanh)/g, '$1');
  s = s.replace(/[{]/g, '(').replace(/[}]/g, ')');
  s = s.replace(/[·⋅×]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-');
  s = s.replace(/²/g, '^2').replace(/³/g, '^3');
  s = s.replace(/√/g, 'sqrt');
  // Dezimalkomma
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  return s;
}

class Parser {
  private i = 0;
  private s: string;
  constructor(s: string) {
    this.s = s;
  }
  private ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
  }
  private peek(): string {
    this.ws();
    return this.s[this.i] ?? '';
  }
  private eat(c: string): boolean {
    if (this.peek() === c) {
      this.i++;
      return true;
    }
    return false;
  }
  parse(): Node {
    const n = this.expr();
    if (this.peek()) throw new Error(`Unerwartetes Zeichen „${this.peek()}“`);
    return n;
  }
  private expr(): Node {
    let a = this.term();
    for (;;) {
      const c = this.peek();
      if (c === '+' || c === '-') {
        this.i++;
        a = { k: 'b', op: c, a, b: this.term() };
      } else return a;
    }
  }
  private startsAtom(): boolean {
    const c = this.peek();
    return /[0-9.(a-zA-Zπ|]/.test(c) && c !== '';
  }
  private term(): Node {
    let a = this.unary();
    for (;;) {
      const c = this.peek();
      if (c === '*' || c === '/') {
        this.i++;
        a = { k: 'b', op: c, a, b: this.unary() };
      } else if (this.startsAtom() && !(c === '|' && this.inAbs > 0)) {
        // implizite Multiplikation: 2x, 3(x+1), x sin(x)
        a = { k: 'b', op: '*', a, b: this.power() };
      } else return a;
    }
  }
  private unary(): Node {
    if (this.eat('-')) return { k: 'u', op: '-', a: this.unary() };
    if (this.eat('+')) return this.unary();
    return this.power();
  }
  private power(): Node {
    const base = this.atom();
    if (this.eat('^')) return { k: 'b', op: '^', a: base, b: this.unary() };
    return base;
  }
  private inAbs = 0;
  private atom(): Node {
    const c = this.peek();
    if (c === '(') {
      this.i++;
      const n = this.expr();
      if (!this.eat(')')) throw new Error('Klammer nicht geschlossen');
      return n;
    }
    if (c === '|') {
      this.i++;
      this.inAbs++;
      const n = this.expr();
      this.inAbs--;
      if (!this.eat('|')) throw new Error('Betragsstrich fehlt');
      return { k: 'f', name: 'abs', a: n };
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(this.s.slice(this.i));
      if (!m) throw new Error('Zahl nicht lesbar');
      this.i += m[0].length;
      return { k: 'n', v: parseFloat(m[0]) };
    }
    if (c === 'π') {
      this.i++;
      return { k: 'n', v: Math.PI };
    }
    const m = /^[a-zA-Z]+/.exec(this.s.slice(this.i));
    if (m) {
      const word = m[0];
      // längste bekannte Funktion am Anfang
      const fn = Object.keys(FUNCS)
        .sort((a, b) => b.length - a.length)
        .find((f) => word.startsWith(f));
      if (fn) {
        this.i += fn.length;
        // sin^2(x)
        let pow: Node | null = null;
        if (this.eat('^')) pow = this.atom();
        const arg = this.peek() === '(' ? this.atom() : this.power();
        const call: Node = { k: 'f', name: fn, a: arg };
        return pow ? { k: 'b', op: '^', a: call, b: pow } : call;
      }
      if (word.startsWith('pi')) {
        this.i += 2;
        return { k: 'n', v: Math.PI };
      }
      if (word[0] === 'x') {
        this.i += 1;
        return { k: 'x' };
      }
      if (word[0] === 'e') {
        this.i += 1;
        return { k: 'n', v: Math.E };
      }
      throw new Error(`Unbekannt: „${word}“`);
    }
    throw new Error(c ? `Unerwartetes Zeichen „${c}“` : 'Term unvollständig');
  }
}

function compile(n: Node): Fn {
  switch (n.k) {
    case 'n': {
      const v = n.v;
      return () => v;
    }
    case 'x':
      return (x) => x;
    case 'u': {
      const a = compile(n.a);
      return (x) => -a(x);
    }
    case 'f': {
      const a = compile(n.a);
      const f = FUNCS[n.name];
      return (x) => f(a(x));
    }
    case 'b': {
      const a = compile(n.a);
      const b = compile(n.b);
      switch (n.op) {
        case '+':
          return (x) => a(x) + b(x);
        case '-':
          return (x) => a(x) - b(x);
        case '*':
          return (x) => a(x) * b(x);
        case '/':
          return (x) => a(x) / b(x);
        case '^':
          return (x) => Math.pow(a(x), b(x));
      }
    }
  }
}

/** Übersetzt einen Funktionsterm in eine Funktion. Wirft einen Fehler mit deutscher Meldung. */
export function parseTerm(src: string): Fn {
  const s = normalizeTerm(src);
  if (!s) throw new Error('Leerer Term');
  if (s.length > 300) throw new Error('Term zu lang');
  return compile(new Parser(s).parse());
}

/** Zahl mit Dezimalkomma oder -punkt, auch π-Vielfache („2π“, „-pi“). */
export function parseNumber(src: string): number | null {
  const t = src.trim();
  if (!t) return null;
  try {
    const v = parseTerm(t)(0);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}
