import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { GlyphFont } from '../engine/hb';
import { layoutDocument, type FontProfile } from '../engine/layout';
import type { DetectedMath, Settings } from '../engine/types';
import { drawSnippet } from '../render/snippet';
import { sampleSettings } from './FontPicker';
import { Dialog, Segmented } from './ui';

// ---------------------------------------------------------------------------
// Einfügen in das Textfeld

/** Steht die Position innerhalb einer Formel ($…$, \(…\), \[…\], $$…$$)? */
export function mathAt(text: string, pos: number): { start: number; end: number; open: string; close: string } | null {
  const re = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<![\\$])\$(?!\s)[^$\n]+?\$/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0];
    const open = s.startsWith('$$') ? '$$' : s.startsWith('\\[') ? '\\[' : s.startsWith('\\(') ? '\\(' : '$';
    const close = open === '$$' ? '$$' : open === '\\[' ? '\\]' : open === '\\(' ? '\\)' : '$';
    if (pos >= m.index + open.length && pos <= m.index + s.length - close.length) return { start: m.index, end: m.index + s.length, open, close };
  }
  return null;
}

/** Text an der Cursorposition einfügen (mit Rückgängig-Unterstützung, wo möglich). */
export function insertAtCursor(el: HTMLTextAreaElement, text: string, select?: [number, number]) {
  el.focus();
  const start = el.selectionStart;
  let ok = false;
  try {
    ok = document.execCommand('insertText', false, text);
  } catch {
    ok = false;
  }
  if (!ok) {
    el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (select) el.setSelectionRange(start + select[0], start + select[1]);
}

/** Vorlage einfügen; `▢` markiert die erste Eingabestelle. Außerhalb von Formeln wird \( … \) ergänzt. */
function insertTemplate(el: HTMLTextAreaElement, tex: string) {
  const sel = el.value.slice(el.selectionStart, el.selectionEnd);
  let body = tex;
  if (sel && body.includes('▢')) body = body.replace('▢', sel);
  const inside = mathAt(el.value, el.selectionStart);
  const wrapped = inside ? body : `\\(${body}\\)`;
  const mark = wrapped.indexOf('▢');
  const clean = wrapped.replace(/▢/g, '');
  insertAtCursor(el, clean, mark >= 0 ? [mark, mark] : [clean.length, clean.length]);
}

const SYMBOLS: { label: string; insert: string; title: string; tex?: string }[] = [
  { label: '√', insert: '√', title: 'Quadratwurzel', tex: '\\sqrt{▢}' },
  { label: '∛', insert: '∛', title: 'Kubikwurzel', tex: '\\sqrt[3]{▢}' },
  { label: 'x²', insert: '²', title: 'Hoch 2', tex: '^{2}' },
  { label: 'x³', insert: '³', title: 'Hoch 3', tex: '^{3}' },
  { label: 'xⁿ', insert: '^', title: 'Hochzahl', tex: '^{▢}' },
  { label: 'π', insert: 'π', title: 'Pi', tex: '\\pi ' },
  { label: '±', insert: '±', title: 'Plus-Minus', tex: '\\pm ' },
  { label: '≠', insert: '≠', title: 'Ungleich', tex: '\\ne ' },
  { label: '≤', insert: '≤', title: 'Kleiner gleich', tex: '\\le ' },
  { label: '≥', insert: '≥', title: 'Größer gleich', tex: '\\ge ' },
  { label: '∞', insert: '∞', title: 'Unendlich', tex: '\\infty ' },
  { label: '∑', insert: '∑', title: 'Summe', tex: '\\sum_{▢}^{} ' },
  { label: '∫', insert: '∫', title: 'Integral', tex: '\\int_{▢}^{} \\,dx' },
  { label: 'Δ', insert: 'Δ', title: 'Delta', tex: '\\Delta ' },
  { label: 'α', insert: 'α', title: 'Alpha', tex: '\\alpha ' },
  { label: 'β', insert: 'β', title: 'Beta', tex: '\\beta ' },
  { label: 'γ', insert: 'γ', title: 'Gamma', tex: '\\gamma ' },
  { label: '→', insert: '→', title: 'Pfeil', tex: '\\to ' },
  { label: '·', insert: '·', title: 'Mal', tex: '\\cdot ' },
  { label: '÷', insert: '÷', title: 'Geteilt', tex: '\\div ' },
];

interface ToolbarProps {
  textRef: RefObject<HTMLTextAreaElement | null>;
  onEditFormula: () => void;
  onSystem: () => void;
}

export function MathToolbar({ textRef, onEditFormula, onSystem }: ToolbarProps) {
  const [open, setOpen] = useState(false);
  const sym = (s: (typeof SYMBOLS)[number]) => {
    const el = textRef.current;
    if (!el) return;
    if (mathAt(el.value, el.selectionStart) && s.tex) {
      const mark = s.tex.indexOf('▢');
      const clean = s.tex.replace(/▢/g, '');
      insertAtCursor(el, clean, mark >= 0 ? [mark, mark] : undefined);
    } else insertAtCursor(el, s.insert);
  };
  const tpl = (tex: string) => textRef.current && insertTemplate(textRef.current, tex);
  return (
    <div className={`math-toolbar${open ? ' open' : ''}`}>
      <div className="math-toolbar-row">
        <button type="button" className="btn btn-ghost btn-small math-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="math-toggle-icon">∑</span> Mathe {open ? '▴' : '▾'}
        </button>
        <button type="button" className="tool" onMouseDown={(e) => e.preventDefault()} onClick={() => tpl('\\frac{▢}{}')} title="Bruch">
          <span className="frac-icon">
            <span>a</span>
            <span>b</span>
          </span>
          <span className="tool-label">Bruch</span>
        </button>
        <button type="button" className="tool" onMouseDown={(e) => e.preventDefault()} onClick={() => tpl('\\sqrt{▢}')} title="Wurzel">
          √<span className="tool-label">Wurzel</span>
        </button>
        <button type="button" className="tool" onMouseDown={(e) => e.preventDefault()} onClick={() => tpl('▢^{}')} title="Potenz">
          xⁿ<span className="tool-label">Potenz</span>
        </button>
        <button type="button" className="tool" onMouseDown={(e) => e.preventDefault()} onClick={() => tpl('▢_{}')} title="Index">
          xₙ<span className="tool-label">Index</span>
        </button>
      </div>
      {open && (
        <div className="math-toolbar-panel">
          <div className="symbol-grid">
            {SYMBOLS.map((s) => (
              <button key={s.label} type="button" className="tool sym" title={s.title} aria-label={s.title} onMouseDown={(e) => e.preventDefault()} onClick={() => sym(s)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="math-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={onEditFormula}>
              Formel bearbeiten
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={onSystem}>
              Gleichungssystem erstellen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Formelvorschau in der aktuellen Handschrift

export interface PreviewFonts {
  main: GlyphFont | null;
  fallback: GlyphFont | null;
  profile: FontProfile | undefined;
}

export function FormulaPreview({ tex, settings, fonts, display = true }: { tex: string; settings: Settings; fonts: PreviewFonts; display?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const s = useMemo(() => ({ ...sampleSettings(settings, settings.fontId), orientation: 'portrait' as const, lineSpacing: 8, mathAuto: true }), [settings]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !fonts.main || !fonts.profile) return;
    if (!tex.trim()) {
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      setError(null);
      return;
    }
    const src = display ? `\\[${tex}\\]` : tex;
    const lay = layoutDocument(src, s, { main: fonts.main, profile: fonts.profile, fallback: fonts.fallback });
    setError(lay.mathErrors[0] ?? null);
    drawSnippet(c, lay, { align: 'center', maxScale: 2.2, pad: 8 });
  }, [tex, s, fonts, display]);
  return (
    <div className="formula-preview">
      <canvas ref={ref} aria-label="Vorschau der Formel" role="img" />
      {error && <p className="note note-error">{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Formel bearbeiten

const EDITOR_BUTTONS: { label: string; tex: string; title: string }[] = [
  { label: 'a⁄b', tex: '\\frac{▢}{}', title: 'Bruch' },
  { label: '√', tex: '\\sqrt{▢}', title: 'Wurzel' },
  { label: '∛', tex: '\\sqrt[3]{▢}', title: 'Kubikwurzel' },
  { label: 'ⁿ√', tex: '\\sqrt[▢]{}', title: 'n-te Wurzel' },
  { label: 'xⁿ', tex: '^{▢}', title: 'Hochzahl' },
  { label: 'xₙ', tex: '_{▢}', title: 'Index' },
  { label: 'log', tex: '\\log_{▢}()', title: 'Logarithmus' },
  { label: 'sin', tex: '\\sin(▢)', title: 'Sinus' },
  { label: '|x|', tex: '\\left|▢\\right|', title: 'Betrag' },
  { label: '( )', tex: '\\left(▢\\right)', title: 'Klammer' },
  { label: 'v→', tex: '\\vec{▢}', title: 'Vektor' },
  { label: '∑', tex: '\\sum_{i=1}^{n} ▢', title: 'Summe' },
  { label: '∫', tex: '\\int_{▢}^{} \\,dx', title: 'Integral' },
  { label: 'lim', tex: '\\lim_{x \\to ▢}', title: 'Grenzwert' },
  { label: '(▦)', tex: '\\begin{pmatrix} ▢ & \\\\ & \\end{pmatrix}', title: 'Matrix' },
  { label: '±', tex: '\\pm ', title: 'Plus-Minus' },
  { label: '·', tex: '\\cdot ', title: 'Mal' },
  { label: '≤', tex: '\\le ', title: 'Kleiner gleich' },
  { label: '≥', tex: '\\ge ', title: 'Größer gleich' },
  { label: '≠', tex: '\\ne ', title: 'Ungleich' },
  { label: '≈', tex: '\\approx ', title: 'Ungefähr' },
  { label: '⇒', tex: '\\Rightarrow ', title: 'Folgepfeil' },
  { label: 'π', tex: '\\pi ', title: 'Pi' },
  { label: '∞', tex: '\\infty ', title: 'Unendlich' },
  { label: 'α', tex: '\\alpha ', title: 'Alpha' },
  { label: 'Δ', tex: '\\Delta ', title: 'Delta' },
  { label: '°', tex: '^\\circ ', title: 'Grad' },
];

interface FormulaDialogProps {
  initial: string;
  display: boolean;
  replacing: boolean;
  settings: Settings;
  fonts: PreviewFonts;
  onClose: () => void;
  onInsert: (tex: string, display: boolean) => void;
}

export function FormulaDialog({ initial, display: initialDisplay, replacing, settings, fonts, onClose, onInsert }: FormulaDialogProps) {
  const [tex, setTex] = useState(initial);
  const [display, setDisplay] = useState(initialDisplay);
  const ref = useRef<HTMLTextAreaElement>(null);
  const add = (t: string) => {
    const el = ref.current;
    if (!el) return;
    const mark = t.indexOf('▢');
    const clean = t.replace(/▢/g, '');
    insertAtCursor(el, clean, mark >= 0 ? [mark, mark] : undefined);
    setTex(el.value);
  };
  return (
    <Dialog
      title={replacing ? 'Formel bearbeiten' : 'Formel einfügen'}
      onClose={onClose}
      wide
      footer={
        <>
          <Segmented
            label="Darstellung"
            value={display ? 'block' : 'inline'}
            onChange={(v) => setDisplay(v === 'block')}
            options={[
              { value: 'block', label: 'Eigene Zeile' },
              { value: 'inline', label: 'Im Text' },
            ]}
          />
          <button type="button" className="btn btn-primary" disabled={!tex.trim()} onClick={() => onInsert(tex.trim(), display)}>
            {replacing ? 'Übernehmen' : 'Einfügen'}
          </button>
        </>
      }
    >
      <div className="editor-buttons">
        {EDITOR_BUTTONS.map((b) => (
          <button key={b.title} type="button" className="tool" title={b.title} aria-label={b.title} onMouseDown={(e) => e.preventDefault()} onClick={() => add(b.tex)}>
            {b.label}
          </button>
        ))}
      </div>
      <label className="slider-label" htmlFor="formula-src">
        LaTeX
      </label>
      <textarea
        id="formula-src"
        ref={ref}
        className="formula-input"
        value={tex}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        data-autofocus
        placeholder="z. B. x_{1,2}=\frac{-b\pm\sqrt{b^2-4ac}}{2a}"
        onChange={(e) => setTex(e.target.value)}
      />
      <FormulaPreview tex={tex} settings={settings} fonts={fonts} />
      <p className="hint">Auch einfache Schreibweisen funktionieren: sqrt(25), x^2, 1/2, H_2O.</p>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Gleichungssystem

interface SystemDialogProps {
  settings: Settings;
  fonts: PreviewFonts;
  onClose: () => void;
  onInsert: (tex: string) => void;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

/** Einfache Schreibweise einer Gleichung in TeX (2x + 3y = 7, x^2, sqrt(…)). */
function eqToTex(s: string): string {
  return s
    .trim()
    .replace(/\*\*/g, '^')
    .replace(/sqrt\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/\^(-?\w+)/g, '^{$1}')
    .replace(/<=/g, '\\le ')
    .replace(/>=/g, '\\ge ')
    .replace(/\*/g, '\\cdot ')
    .replace(/·/g, '\\cdot ');
}

export function SystemDialog({ settings, fonts, onClose, onInsert }: SystemDialogProps) {
  const [rows, setRows] = useState(['2x + 3y = 12', 'x - y = 1']);
  const [style, setStyle] = useState<'brace' | 'roman'>('brace');
  const tex = useMemo(() => {
    const eqs = rows.filter((r) => r.trim()).map(eqToTex);
    if (!eqs.length) return '';
    if (style === 'brace') {
      return `\\left\\{\\begin{aligned} ${eqs.map((e) => e.replace(/=/, '&=')).join(' \\\\ ')} \\end{aligned}\\right.`;
    }
    return `\\begin{aligned} ${eqs.map((e, i) => `\\text{${ROMAN[i] ?? i + 1}:}\\quad ${e.replace(/=/, '&=')}`).join(' \\\\ ')} \\end{aligned}`;
  }, [rows, style]);
  return (
    <Dialog
      title="Gleichungssystem erstellen"
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn btn-primary" disabled={!tex} onClick={() => onInsert(tex)}>
          Einfügen
        </button>
      }
    >
      <Segmented
        label="Darstellung"
        value={style}
        onChange={setStyle}
        options={[
          { value: 'brace', label: 'Mit geschweifter Klammer' },
          { value: 'roman', label: 'Mit I, II, III' },
        ]}
      />
      <div className="system-rows">
        {rows.map((r, i) => (
          <div key={i} className="system-row">
            <span className="system-num">{ROMAN[i]}</span>
            <input
              className="text-field"
              value={r}
              data-autofocus={i === 0 ? true : undefined}
              aria-label={`Gleichung ${ROMAN[i]}`}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {rows.length > 2 && (
              <button type="button" className="btn btn-ghost btn-small" aria-label="Zeile entfernen" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                ×
              </button>
            )}
          </div>
        ))}
        {rows.length < 5 && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setRows((rs) => [...rs, ''])}>
            + Gleichung
          </button>
        )}
      </div>
      <FormulaPreview tex={tex} settings={settings} fonts={fonts} />
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Erkannte Formeln (Korrektur der automatischen Erkennung)

export function DetectedList({
  detected,
  ignored,
  onToggle,
}: {
  detected: DetectedMath[];
  ignored: string[];
  onToggle: (src: string, asMath: boolean) => void;
}) {
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: { src: string; math: boolean }[] = [];
    const add = (src: string, math: boolean) => {
      if (seen.has(src)) return;
      seen.add(src);
      out.push({ src, math });
    };
    for (const d of detected) add(d.src, true);
    for (const s of ignored) add(s, false);
    return out;
  }, [detected, ignored]);
  if (!items.length) return null;
  return (
    <details className="detected">
      <summary>
        Automatisch erkannte Formeln <span className="badge">{detected.length}</span>
      </summary>
      <p className="hint">Tippe auf „Text“, wenn etwas fälschlich als Formel erkannt wurde.</p>
      <ul>
        {items.map((it) => (
          <li key={it.src}>
            <code>{it.src}</code>
            <Segmented
              label={`Darstellung von ${it.src}`}
              value={it.math ? 'math' : 'text'}
              onChange={(v) => onToggle(it.src, v === 'math')}
              options={[
                { value: 'math', label: 'Formel' },
                { value: 'text', label: 'Text' },
              ]}
            />
          </li>
        ))}
      </ul>
    </details>
  );
}
