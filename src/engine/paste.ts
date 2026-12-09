// Eingefügte Inhalte aus ChatGPT, Webseiten, Word … in Text mit Markdown und
// TeX-Formeln umwandeln. ChatGPT legt beim Kopieren zwei Fassungen in die
// Zwischenablage: text/plain (bei markiertem Text oft mit doppelten Formeln,
// z. B. „x2x^2x2“) und text/html mit KaTeX (enthält den TeX-Quelltext als
// <annotation>). Wir verwenden die HTML-Fassung, sobald sie Formeln enthält,
// und geben jede Formel genau einmal aus.

const MO_TEX: Record<string, string> = {
  '−': '-', '–': '-', '±': '\\pm ', '∓': '\\mp ', '×': '\\times ', '·': '\\cdot ', '⋅': '\\cdot ', '÷': '\\div ',
  '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '→': '\\to ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ',
  '∞': '\\infty ', '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∮': '\\oint ', '∂': '\\partial ', '∇': '\\nabla ', '∈': '\\in ', '∉': '\\notin ',
  '⊂': '\\subset ', '⊆': '\\subseteq ', '∪': '\\cup ', '∩': '\\cap ', '∀': '\\forall ', '∃': '\\exists ', '∠': '\\angle ', '⊥': '\\perp ',
  '∥': '\\parallel ', '°': '^\\circ ', '′': "'", '…': '\\ldots ', '⋯': '\\cdots ', '⁡': '', '⁢': '', '⁣': '', '⁤': '',
  '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&',
};
const GREEK: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ϵ: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ϑ: 'vartheta', ι: 'iota', κ: 'kappa',
  λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', ϕ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega',
};
const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'det', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh']);

function texChars(s: string): string {
  let out = '';
  for (const ch of s) {
    if (GREEK[ch]) out += `\\${GREEK[ch]} `;
    else if (ch in MO_TEX) out += MO_TEX[ch];
    else out += ch;
  }
  return out;
}

const group = (s: string) => (s.length === 1 ? s : `{${s}}`);

/** MathML → TeX (für Inhalte ohne TeX-Anmerkung, z. B. aus Word oder Wikipedia). */
export function mathmlToTex(el: Element): string {
  const kids = () => [...el.children];
  const name = el.localName.toLowerCase();
  const all = () => kids().map(mathmlToTex).join('');
  const arg = (i: number) => {
    const c = kids()[i];
    return c ? mathmlToTex(c).trim() : '';
  };
  switch (name) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'mphantom':
    case 'menclose':
      return all();
    case 'semantics': {
      const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="TeX"], annotation[encoding="text/x-tex"]');
      if (ann?.textContent?.trim()) return ann.textContent.trim();
      const first = kids().find((k) => !/^annotation/.test(k.localName));
      return first ? mathmlToTex(first) : '';
    }
    case 'annotation':
    case 'annotation-xml':
      return '';
    case 'mi': {
      const t = (el.textContent ?? '').trim();
      if (FUNCS.has(t)) return `\\${t} `;
      if (t.length > 1) return `\\mathrm{${t}}`;
      return texChars(t);
    }
    case 'mn':
      return (el.textContent ?? '').trim();
    case 'mo': {
      const t = (el.textContent ?? '').trim();
      return texChars(t);
    }
    case 'mtext': {
      const t = el.textContent ?? '';
      return t.trim() ? `\\text{${t}}` : '\\ ';
    }
    case 'ms':
      return `\\text{"${el.textContent ?? ''}"}`;
    case 'mspace':
      return '\\,';
    case 'msup':
      return `${group(arg(0))}^${group(arg(1))}`;
    case 'msub':
      return `${group(arg(0))}_${group(arg(1))}`;
    case 'msubsup':
      return `${group(arg(0))}_${group(arg(1))}^${group(arg(2))}`;
    case 'mfrac':
      return el.getAttribute('linethickness') === '0' ? `\\binom{${arg(0)}}{${arg(1)}}` : `\\frac{${arg(0)}}{${arg(1)}}`;
    case 'msqrt':
      return `\\sqrt{${all()}}`;
    case 'mroot':
      return `\\sqrt[${arg(1)}]{${arg(0)}}`;
    case 'mover': {
      const acc = arg(1);
      const base = arg(0);
      if (acc === '\\to' || acc === '→') return `\\vec{${base}}`;
      if (acc === '¯' || acc === '‾' || acc === '_' || acc === '-') return `\\overline{${base}}`;
      if (acc === '^' || acc === 'ˆ') return `\\hat{${base}}`;
      if (acc === '˙' || acc === '.') return `\\dot{${base}}`;
      if (acc === '~' || acc === '˜') return `\\tilde{${base}}`;
      return `${group(base)}^${group(acc)}`;
    }
    case 'munder':
      return `${group(arg(0))}_${group(arg(1))}`;
    case 'munderover':
      return `${group(arg(0))}_${group(arg(1))}^${group(arg(2))}`;
    case 'mfenced': {
      const open = el.getAttribute('open') ?? '(';
      const close = el.getAttribute('close') ?? ')';
      const sep = el.getAttribute('separators') ?? ',';
      const d = (c: string) => (c === '{' ? '\\{' : c === '}' ? '\\}' : c === '' ? '.' : c);
      return `\\left${d(open)}${kids().map(mathmlToTex).join(sep.slice(0, 1) || ',')}\\right${d(close)}`;
    }
    case 'mtable': {
      const rows = kids()
        .filter((r) => r.localName === 'mtr' || r.localName === 'mlabeledtr')
        .map((r) => [...r.children].filter((c) => c.localName === 'mtd').map((c) => mathmlToTex(c).trim()).join(' & '));
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }
    case 'mtd':
      return all();
    default:
      return all() || texChars(el.textContent ?? '');
  }
}

/** Ein KaTeX-/MathJax-/MathML-Element in TeX umwandeln (oder null). */
function mathSource(el: Element): { tex: string; display: boolean } | null {
  const cls = el.getAttribute('class') ?? '';
  const display =
    /katex-display|MathJax_Display|mjx-display/.test(cls) ||
    el.getAttribute('display') === 'block' ||
    !!el.closest('.katex-display') ||
    el.querySelector('math[display="block"]') !== null;
  const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="TeX"], annotation[encoding="text/x-tex"]');
  if (ann?.textContent?.trim()) return { tex: ann.textContent.trim(), display };
  const script = el.querySelector('script[type^="math/tex"]');
  if (script?.textContent?.trim()) return { tex: script.textContent.trim(), display: display || /mode=display/.test(script.getAttribute('type') ?? '') };
  const math = el.localName === 'math' ? el : el.querySelector('math');
  if (math) {
    const tex = mathmlToTex(math).trim();
    return tex ? { tex, display: display || math.getAttribute('display') === 'block' } : null;
  }
  const alt = el.getAttribute('data-tex') ?? el.getAttribute('data-latex') ?? (el.localName === 'img' ? el.getAttribute('alt') : null);
  if (alt && /\\|\^|_/.test(alt)) return { tex: alt.trim(), display };
  return null;
}

function isMathElement(el: Element): boolean {
  const cls = el.getAttribute('class') ?? '';
  if (el.localName === 'math') return true;
  if (/(^|\s)(katex|katex-display|MathJax|MathJax_Display|mjx-container|math-inline|math-display)(\s|$)/.test(cls)) return true;
  if (el.localName === 'mjx-container') return true;
  if (el.localName === 'script' && /^math\/tex/.test(el.getAttribute('type') ?? '')) return true;
  if (el.localName === 'img' && (el.getAttribute('class') ?? '').includes('tex')) return true;
  return false;
}

/** Markdown-Steuerzeichen in echtem Text maskieren. */
export function escapeMarkdown(s: string): string {
  // Nur dort maskieren, wo das Zeichen sonst als Auszeichnung gelten könnte:
  // „3 * 4“ und „snake_case“ bleiben unverändert lesbar.
  return s
    .replace(/`/g, '\\`')
    .replace(/\*+/g, (m, at: number, all: string) => (m.length === 1 && /\s/.test(all[at - 1] ?? ' ') && /\s/.test(all[at + 1] ?? ' ') ? m : m.replace(/\*/g, '\\*')))
    .replace(/_+/g, (m, at: number, all: string) => (/\w/.test(all[at - 1] ?? ' ') && /\w/.test(all[at + m.length] ?? ' ') ? m : m.replace(/_/g, '\\_')));
}

const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'blockquote', 'pre', 'ul', 'ol', 'li', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'figure', 'main']);

interface Ctx {
  list: { ordered: boolean; n: number }[];
}

function inlineText(node: Node, ctx: Ctx): string {
  // Sternchen, Unterstriche und Backticks im Text sind echte Zeichen (3 * 4, snake_case) und
  // werden maskiert, damit sie nicht als Auszeichnung gelesen werden. Fett, kursiv usw. kommen
  // ausschließlich aus den HTML-Elementen.
  if (node.nodeType === Node.TEXT_NODE) return escapeMarkdown((node.textContent ?? '').replace(/[ \t\n\r]+/g, ' '));
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const tag = el.localName;
  if (tag === 'style' || (tag === 'script' && !isMathElement(el))) return '';
  if (tag === 'annotation' || (el.getAttribute('aria-hidden') === 'true' && !isMathElement(el))) return '';
  if (isMathElement(el)) {
    const m = mathSource(el);
    if (!m) return el.textContent ?? '';
    return m.display ? `\n\\[${m.tex}\\]\n` : `\\(${m.tex}\\)`;
  }
  const inner = () => [...el.childNodes].map((c) => convertNode(c, ctx)).join('');
  switch (tag) {
    case 'br':
      return '\n';
    case 'strong':
    case 'b': {
      const t = inner();
      return t.trim() ? `**${t.trim()}**${/\s$/.test(t) ? ' ' : ''}` : t;
    }
    case 'em':
    case 'i': {
      const t = inner();
      return t.trim() ? `*${t.trim()}*${/\s$/.test(t) ? ' ' : ''}` : t;
    }
    case 'u':
    case 'ins': {
      const t = inner();
      return t.trim() ? `<u>${t.trim()}</u>` : t;
    }
    case 'sup': {
      const t = inner().trim();
      return t ? `\\(^{${t}}\\)` : '';
    }
    case 'sub': {
      const t = inner().trim();
      return t ? `\\(_{${t}}\\)` : '';
    }
    case 'code': {
      const t = el.textContent ?? '';
      return t.includes('`') ? escapeMarkdown(t) : `\`${t}\``;
    }
    case 'span': {
      const st = el.getAttribute('style') ?? '';
      const t = inner();
      if (/font-weight:\s*(bold|[6-9]00)/.test(st) && t.trim()) return `**${t.trim()}**`;
      if (/text-decoration[^;]*underline/.test(st) && t.trim()) return `<u>${t.trim()}</u>`;
      return t;
    }
    default:
      return inner();
  }
}

function cellText(td: Element, ctx: Ctx): string {
  return [...td.childNodes].map((c) => convertNode(c, ctx)).join('').replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|').trim();
}

function convertNode(node: Node, ctx: Ctx): string {
  if (node.nodeType !== Node.ELEMENT_NODE) return inlineText(node, ctx);
  const el = node as Element;
  const tag = el.localName;
  if (isMathElement(el) || !BLOCK.has(tag)) return inlineText(el, ctx);
  const inner = () => [...el.childNodes].map((c) => convertNode(c, ctx)).join('');
  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const lvl = Math.min(3, Number(tag[1]));
      return `\n\n${'#'.repeat(lvl)} ${inner().replace(/\s*\n\s*/g, ' ').replace(/^\*\*(.*)\*\*$/, '$1').trim()}\n\n`;
    }
    case 'hr':
      return '\n\n---\n\n';
    case 'pre': {
      // Codebeispiel wörtlich übernehmen (als Codeblock, damit ** usw. erhalten bleiben)
      const code = (el.textContent ?? '').replace(/\n+$/, '');
      return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
    }
    case 'ul':
    case 'ol': {
      ctx.list.push({ ordered: tag === 'ol', n: Number(el.getAttribute('start') ?? 1) });
      const out = [...el.children].map((c) => convertNode(c, ctx)).join('');
      ctx.list.pop();
      return `\n${out}\n`;
    }
    case 'li': {
      const l = ctx.list[ctx.list.length - 1];
      const depth = Math.max(0, ctx.list.length - 1);
      const marker = l?.ordered ? `${l.n++}.` : '-';
      const body = inner()
        .replace(/\n{2,}/g, '\n')
        .trim()
        .split('\n')
        .map((ln, i) => (i === 0 ? ln : `${'  '.repeat(depth + 1)}${ln.trim()}`))
        .join('\n');
      return `${'  '.repeat(depth)}${marker} ${body}\n`;
    }
    case 'table': {
      const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].filter((c) => c.localName === 'td' || c.localName === 'th').map((c) => cellText(c, ctx)));
      if (!rows.length) return '';
      const n = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => r[i] ?? '').join(' | ')} |`;
      return `\n\n${line(rows[0])}\n| ${Array.from({ length: n }, () => '---').join(' | ')} |\n${rows.slice(1).map(line).join('\n')}\n\n`;
    }
    case 'blockquote':
      return `\n\n${inner().trim()}\n\n`;
    default: {
      const t = inner();
      return tag === 'p' || tag === 'div' ? `\n\n${t}\n\n` : t;
    }
  }
}

/** Liefert true, wenn die HTML-Fassung mehr Information enthält als der reine Text. */
export function htmlHasStructure(html: string): boolean {
  return /class="[^"]*(katex|MathJax|mjx)|<math[\s>]|<(h[1-6]|table|strong|b|u|ol|ul|li|sup|sub)[\s>]/i.test(html);
}

/** HTML aus der Zwischenablage → Markdown mit TeX-Formeln. */
export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // KaTeX-HTML-Darstellung entfernen, damit nichts doppelt erscheint
  doc.querySelectorAll('.katex-html, .MJX_Assistive_MathML, mjx-assistive-mml, .MathJax_Preview').forEach((n) => n.remove());
  const out = [...doc.body.childNodes].map((c) => convertNode(c, { list: [] })).join('');
  return tidy(out);
}

function tidy(s: string): string {
  return s
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+(?=[^\s-\d])/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\\\[\s*\n?\\\]/g, '')
    .trim();
}

/**
 * Bereinigt reinen Text, wie ihn ChatGPT beim Markieren & Kopieren liefert
 * (z. B. Formeln doppelt oder dreifach: „x2x^2x2“). Wird nur verwendet, wenn
 * keine HTML-Fassung vorliegt.
 */
export function cleanPlainText(s: string): string {
  return s.replace(/\r\n?/g, '\n').replace(/[​﻿]/g, '');
}

/** Wählt die beste Fassung aus der Zwischenablage. */
export function convertClipboard(plain: string, html: string): string {
  if (html && htmlHasStructure(html)) {
    try {
      const md = htmlToMarkdown(html);
      if (md.trim()) return md;
    } catch {
      /* auf reinen Text zurückfallen */
    }
  }
  return cleanPlainText(plain);
}
