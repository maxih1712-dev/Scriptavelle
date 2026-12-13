import { lineSpacingOptions, normalizeLineSpacing, FORMAT_OPTIONS } from '../engine/paper';
import { DEFAULT_SETTINGS, HAND_PRESETS, INK_COLORS, PAPER_KEYS, PAPER_PRESETS, PENS, PRESET_KEYS, STYLE_PRESETS } from '../engine/settings';
import { newId, setPrefs, usePrefs } from '../data/prefs';
import { useState, type ReactNode } from 'react';
import type { MarginKind, PageNumberPos, PatternKind, Settings } from '../engine/types';
import type { FontEntry } from '../fonts/manager';
import { BUILTIN_FONTS } from '../fonts/registry';
import { FontSummary } from './FontSummary';
import { ColorField, Section, Segmented, Slider, Toggle } from './ui';

interface Props {
  settings: Settings;
  fonts: FontEntry[];
  onChange: (patch: Partial<Settings>) => void;
  /** Schriftauswahl (Bottom Sheet / Seitenleiste) öffnen. */
  onOpenFonts: () => void;
  detectedCount: number;
  /** Hinweis, ob Änderungen für das Blatt oder das Fach gelten (2.3) */
  scope?: ReactNode;
}

const HAND_KEYS = ['naturalness', 'irregularity', 'slant', 'sizeVariation', 'letterSpacing', 'wordSpacing', 'baselineWobble', 'inkIntensity', 'speed', 'pressure'] as const;

const tempoLabel = (v: number) => (v < 25 ? 'sehr ruhig' : v < 42 ? 'ruhig' : v <= 58 ? 'normal' : v <= 78 ? 'zügig' : 'hastig');
const pressLabel = (v: number) => (v < 25 ? 'sehr leicht' : v < 42 ? 'leicht' : v <= 58 ? 'normal' : v <= 78 ? 'fest' : 'sehr fest');

function PaperThumb({ id }: { id: string }) {
  const p = PAPER_PRESETS.find((x) => x.id === id)!.values;
  const bg = p.paperColor === 'transparent' ? 'repeating-conic-gradient(#e9e9e9 0 25%, #fff 0 50%) 0 0 / 8px 8px' : p.paperColor;
  const lc = p.lineColor ?? '#9eadc2';
  let pattern = '';
  if (p.pattern === 'lined') pattern = `repeating-linear-gradient(to bottom, transparent 0 ${(p.lineSpacing ?? 8) * 0.9 - 1}px, ${lc} ${(p.lineSpacing ?? 8) * 0.9 - 1}px ${(p.lineSpacing ?? 8) * 0.9}px)`;
  if (p.pattern === 'grid') {
    const g = (p.gridSize ?? 5) * 0.9;
    pattern = `repeating-linear-gradient(to bottom, transparent 0 ${g - 1}px, ${lc} ${g - 1}px ${g}px), repeating-linear-gradient(to right, transparent 0 ${g - 1}px, ${lc} ${g - 1}px ${g}px)`;
  }
  if (p.pattern === 'dots') pattern = `radial-gradient(circle, ${lc} 0.8px, transparent 1px) 0 0 / 5px 5px`;
  if (p.pattern === 'mm')
    pattern = `linear-gradient(to bottom, ${lc} 1px, transparent 1px) 0 0 / 9px 9px, linear-gradient(to right, ${lc} 1px, transparent 1px) 0 0 / 9px 9px, linear-gradient(to bottom, ${lc}66 1px, transparent 1px) 0 0 / 3px 3px, linear-gradient(to right, ${lc}66 1px, transparent 1px) 0 0 / 3px 3px`;
  if (p.pattern === 'cornell')
    pattern = `linear-gradient(to right, transparent 12px, #db5454 12px 13px, transparent 13px) 0 0 / 100% 38px no-repeat, linear-gradient(to bottom, transparent 38px, #db5454 38px 39px, transparent 39px), repeating-linear-gradient(to bottom, transparent 0 6px, ${lc} 6px 7px)`;
  return (
    <span className="paper-thumb" style={{ background: bg }}>
      {pattern && <span style={{ position: 'absolute', inset: 0, background: pattern }} />}
      {(p.margin === 'right' || p.margin === 'both') && <span className="paper-thumb-margin" style={{ right: p.marginWidth === 45 ? 9 : 6 }} />}
      {(p.margin === 'left' || p.margin === 'both') && <span className="paper-thumb-margin" style={{ left: 6 }} />}
      {p.holes && <span className="paper-thumb-holes" />}
    </span>
  );
}

/** Schriftwechsel: Bleistift-Schriften bringen den passenden Stift mit. */
export function fontSelectPatch(s: Settings, fontId: string): Partial<Settings> {
  const pen = BUILTIN_FONTS.find((f) => f.id === fontId)?.pen;
  if (pen === 'bleistift' && s.pen !== 'bleistift') return { fontId, pen: 'bleistift', inkColor: PENS.find((p) => p.id === 'bleistift')!.color };
  return { fontId };
}

/** Variante (Seed): gleiche Zahl → gleiches Schriftbild in Vorschau und Export. */
function SeedField({ seed, onChange }: { seed: number; onChange: (seed: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft));
    if (Number.isFinite(n) && n >= 1 && n <= 999999) onChange(n);
    setDraft(null);
  };
  return (
    <label className="seed-field">
      <span>Variante</span>
      <input
        className="text-field"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Variante (Seed)"
        value={draft ?? String(seed)}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <span className="hint">Gleiche Zahl und Einstellungen ergeben in Vorschau und Export dasselbe Schriftbild.</span>
    </label>
  );
}

export function SettingsPanel({ settings: s, fonts, onChange, onOpenFonts, detectedCount, scope }: Props) {
  const prefs = usePrefs();
  const [presetName, setPresetName] = useState('');
  const [paperName, setPaperName] = useState('');
  const spacing = lineSpacingOptions(s.pattern, s.gridSize);
  const setHand = (patch: Partial<Settings>) => onChange({ ...patch, handPreset: 'eigen', stylePreset: '' });
  const setPaper = (patch: Partial<Settings>) => onChange({ ...patch, paperPreset: 'eigen' });
  const fontPen = BUILTIN_FONTS.find((f) => f.id === s.fontId)?.pen;

  return (
    <div className="settings">
      {scope}
      <Section title="Handschrift" open id="sec-font">
        <FontSummary fonts={fonts} settings={s} onOpen={onOpenFonts} onSelect={(fontId) => onChange(fontSelectPatch(s, fontId))} />
      </Section>

      <Section title="Handschrift anpassen" open id="sec-hand">
        <span className="group-label">Schreibstil</span>
        <div className="style-grid" role="group" aria-label="Schreibstil">
          {STYLE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`style-preset${s.stylePreset === p.id ? ' active' : ''}`}
              aria-pressed={s.stylePreset === p.id}
              onClick={() => onChange({ ...p.values, stylePreset: p.id, handPreset: 'eigen' })}
            >
              <strong>{p.label}</strong>
              <span>{p.hint}</span>
            </button>
          ))}
        </div>
        <span className="group-label">Voreinstellung</span>
        <div className="style-grid hand-presets" role="group" aria-label="Voreinstellung">
          {HAND_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`style-preset${s.handPreset === p.id ? ' active' : ''}`}
              aria-pressed={s.handPreset === p.id}
              onClick={() => onChange({ ...p.values, handPreset: p.id, stylePreset: '' })}
            >
              <strong>{p.label}</strong>
              <span>{p.hint}</span>
            </button>
          ))}
        </div>
        <Slider label="Schriftgröße" value={s.sizePct} min={60} max={150} step={5} unit=" %" onChange={(sizePct) => onChange({ sizePct })} />
        <Slider label="Natürlichkeit" value={s.naturalness} min={0} max={100} unit=" %" onChange={(naturalness) => setHand({ naturalness })} hint="Wortlage, Tempo- und Tintenschwankungen" />
        <Slider label="Schreibtempo" value={s.speed} min={0} max={100} step={5} format={tempoLabel} onChange={(speed) => setHand({ speed })} hint="Schneller wirkt flüchtiger, geneigter und heller" />
        <Slider label="Neigung" value={s.slant} min={-15} max={20} format={(v) => `${v > 0 ? '+' : ''}${v}°`} onChange={(slant) => setHand({ slant })} />
        <Slider label="Druck" value={s.pressure} min={0} max={100} step={5} format={pressLabel} onChange={(pressure) => setHand({ pressure })} hint="Fester Druck: dunklere, kräftigere Striche" />
        <Slider
          label="Strichstärke"
          value={s.strokeWeight}
          min={-100}
          max={100}
          step={10}
          format={(v) => (v === 0 ? 'Original' : v > 0 ? `+${v}` : `${v}`)}
          onChange={(strokeWeight) => setHand({ strokeWeight })}
        />
        <Slider label="Wortabstand" value={s.wordSpacing} min={50} max={220} step={5} unit=" %" onChange={(wordSpacing) => setHand({ wordSpacing })} />
        <Slider label="Buchstabenabstand" value={s.letterSpacing} min={-60} max={120} step={5} format={(v) => `${v > 0 ? '+' : ''}${(v / 10).toFixed(1)} %`} onChange={(letterSpacing) => setHand({ letterSpacing })} />
        <Slider label="Grundlinienschwankung" value={s.baselineWobble} min={0} max={100} unit=" %" onChange={(baselineWobble) => setHand({ baselineWobble })} />
        <label className="slider">
          <span className="slider-label">
            <span>Zeilenabstand</span>
          </span>
          <select
            className="select"
            value={normalizeLineSpacing(s.pattern, s.lineSpacing, s.gridSize)}
            onChange={(e) => setPaper({ lineSpacing: Number(e.target.value) })}
          >
            {spacing.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <details className="more-sliders">
          <summary>Weitere Feinheiten</summary>
          <Slider label="Unregelmäßigkeit" value={s.irregularity} min={0} max={100} unit=" %" onChange={(irregularity) => setHand({ irregularity })} hint="Abweichende Buchstabenformen" />
          <Slider label="Größenvariation" value={s.sizeVariation} min={0} max={100} unit=" %" onChange={(sizeVariation) => setHand({ sizeVariation })} />
          <Slider label="Tintenintensität" value={s.inkIntensity} min={30} max={100} unit=" %" onChange={(inkIntensity) => setHand({ inkIntensity })} />
        </details>
        <div className="field-row">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => onChange({ seed: (s.seed % 9999) + 1 })}
            title="Andere, ebenso natürliche Variante erzeugen"
          >
            ↻ Andere Variante
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              const patch: Partial<Settings> = { handPreset: DEFAULT_SETTINGS.handPreset, sizePct: 100, strokeWeight: 0 };
              for (const k of HAND_KEYS) (patch as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k];
              onChange(patch);
            }}
          >
            Zurücksetzen
          </button>
        </div>
        <SeedField seed={s.seed} onChange={(seed) => onChange({ seed })} />
        <Segmented
          label="Ausrichtung"
          value={s.align}
          onChange={(align) => onChange({ align })}
          options={[
            { value: 'left', label: 'Links' },
            { value: 'center', label: 'Zentriert' },
            { value: 'right', label: 'Rechts' },
          ]}
        />
        <div className="my-presets">
          <span className="group-label">Meine Presets</span>
          {prefs.handPresets.length === 0 && <span className="hint">Speichere deine aktuelle Einstellung, um sie später mit einem Tipp wiederzuverwenden.</span>}
          {prefs.handPresets.map((hp) => (
            <div key={hp.id} className="my-preset">
              <button type="button" className="btn btn-secondary btn-small my-preset-apply" onClick={() => onChange({ ...hp.values, handPreset: 'eigen', stylePreset: '' })} data-preset={hp.name}>
                {hp.name}
              </button>
              <button type="button" className="font-action" aria-label={`Preset ${hp.name} löschen`} onClick={() => setPrefs((p) => ({ handPresets: p.handPresets.filter((x) => x.id !== hp.id) }))}>
                ×
              </button>
            </div>
          ))}
          <form
            className="field-row"
            onSubmit={(e) => {
              e.preventDefault();
              const name = presetName.trim();
              if (!name) return;
              const values: Partial<Settings> = {};
              for (const k of PRESET_KEYS) (values as Record<string, unknown>)[k] = s[k];
              setPrefs((p) => ({ handPresets: [{ id: newId(), name, values, createdAt: Date.now() }, ...p.handPresets.filter((x) => x.name !== name)] }));
              setPresetName('');
            }}
          >
            <input className="text-field" value={presetName} maxLength={40} onChange={(e) => setPresetName(e.target.value)} placeholder="Name, z. B. Bio-Mitschrift" aria-label="Name des neuen Presets" />
            <button type="submit" className="btn btn-secondary btn-small" disabled={!presetName.trim()}>
              Speichern
            </button>
          </form>
        </div>
      </Section>

      <Section title="Stift & Tinte" id="sec-pen">
        <Segmented
          label="Stift"
          value={s.pen}
          onChange={(pen) => onChange({ pen, inkColor: PENS.find((p) => p.id === pen)!.color })}
          options={PENS.map((p) => ({ value: p.id, label: p.label }))}
          className="segmented-wrap"
        />
        {fontPen === 'bleistift' && s.pen !== 'bleistift' && <span className="hint">Diese Schrift wirkt mit Bleistift am natürlichsten.</span>}
        <div className="swatches" role="group" aria-label="Tintenfarbe">
          {INK_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              className={`swatch-btn${s.inkColor.toLowerCase() === c.color ? ' active' : ''}`}
              style={{ background: c.color }}
              aria-label={c.label}
              aria-pressed={s.inkColor.toLowerCase() === c.color}
              title={c.label}
              onClick={() => onChange({ inkColor: c.color })}
            />
          ))}
          <ColorField label="Eigene" value={s.inkColor} onChange={(inkColor) => onChange({ inkColor })} />
        </div>
      </Section>

      <Section title="Papier" open id="sec-paper">
        <div className="paper-grid" role="group" aria-label="Papier">
          {PAPER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`paper-option${s.paperPreset === p.id ? ' active' : ''}`}
              aria-pressed={s.paperPreset === p.id}
              onClick={() => onChange({ ...p.values, paperPreset: p.id })}
            >
              <PaperThumb id={p.id} />
              <span>{p.label}</span>
            </button>
          ))}
        </div>
        <Segmented label="Format" value={s.format} onChange={(format) => onChange({ format })} options={FORMAT_OPTIONS} />
        <div className="two-col">
          <Segmented
            label="Ausrichtung"
            value={s.orientation}
            onChange={(orientation) => onChange({ orientation })}
            options={[
              { value: 'portrait', label: 'Hoch' },
              { value: 'landscape', label: 'Quer' },
            ]}
          />
        </div>
        <details className="sub-details">
          <summary>Papier anpassen</summary>
          <div className="sub-body">
            <Segmented<PatternKind>
              label="Muster"
              value={s.pattern}
              onChange={(pattern) => setPaper({ pattern, lineSpacing: normalizeLineSpacing(pattern, pattern === 'grid' || pattern === 'dots' ? s.gridSize * 2 : 8, s.gridSize) })}
              className="segmented-wrap"
              options={[
                { value: 'lined', label: 'Liniert' },
                { value: 'grid', label: 'Kariert' },
                { value: 'dots', label: 'Punkte' },
                { value: 'blank', label: 'Blanko' },
                { value: 'mm', label: 'Millimeter' },
                { value: 'cornell', label: 'Cornell' },
              ]}
            />
            {(s.pattern === 'grid' || s.pattern === 'dots') && (
              <Slider
                label="Kästchengröße"
                value={s.gridSize}
                min={3}
                max={10}
                step={0.5}
                unit=" mm"
                onChange={(gridSize) => setPaper({ gridSize, lineSpacing: gridSize * Math.max(1, Math.round(s.lineSpacing / s.gridSize)) })}
              />
            )}
            <div className="color-row">
              <ColorField label="Papier" value={s.paperColor === 'transparent' ? '#ffffff' : s.paperColor} onChange={(paperColor) => setPaper({ paperColor })} />
              <ColorField label="Linien" value={s.lineColor} onChange={(lineColor) => setPaper({ lineColor })} />
              <ColorField label="Rand" value={s.marginColor} onChange={(marginColor) => setPaper({ marginColor })} />
            </div>
            <Toggle label="Transparentes Papier" checked={s.paperColor === 'transparent'} onChange={(v) => setPaper({ paperColor: v ? 'transparent' : '#ffffff' })} />
            <Slider label="Linienstärke" value={s.lineWidth} min={0.1} max={1.5} step={0.05} format={(v) => `${v.toFixed(2)} pt`} onChange={(lineWidth) => setPaper({ lineWidth })} />
            <span className="slider-label">Randlinie (Korrekturrand)</span>
            <Segmented<MarginKind>
              label="Randlinie"
              value={s.margin}
              onChange={(margin) => setPaper({ margin })}
              options={[
                { value: 'none', label: 'Ohne' },
                { value: 'left', label: 'Links' },
                { value: 'right', label: 'Rechts' },
                { value: 'both', label: 'Beide' },
              ]}
            />
            {s.margin !== 'none' && (
              <Slider label="Breite Korrekturrand" value={s.marginWidth} min={10} max={60} unit=" mm" onChange={(marginWidth) => setPaper({ marginWidth })} />
            )}
            <span className="slider-label">Seitenränder</span>
            <div className="two-col">
              <Slider label="Oben" value={s.pageMargins.top} min={5} max={60} unit=" mm" onChange={(top) => setPaper({ pageMargins: { ...s.pageMargins, top } })} />
              <Slider label="Unten" value={s.pageMargins.bottom} min={5} max={60} unit=" mm" onChange={(bottom) => setPaper({ pageMargins: { ...s.pageMargins, bottom } })} />
              <Slider label="Links" value={s.pageMargins.left} min={5} max={60} unit=" mm" onChange={(left) => setPaper({ pageMargins: { ...s.pageMargins, left } })} />
              <Slider label="Rechts" value={s.pageMargins.right} min={5} max={60} unit=" mm" onChange={(right) => setPaper({ pageMargins: { ...s.pageMargins, right } })} />
            </div>
            <Toggle label="Lochung" checked={s.holes} onChange={(holes) => setPaper({ holes })} />
            <Toggle label="Kopfzeile" checked={s.header} onChange={(header) => setPaper({ header })} />
          </div>
        </details>
        <Segmented<PageNumberPos>
          label="Seitenzahlen"
          value={s.pageNumbers}
          onChange={(pageNumbers) => onChange({ pageNumbers })}
          className="segmented-wrap"
          options={[
            { value: 'none', label: 'Ohne' },
            { value: 'bottom-center', label: 'Unten Mitte' },
            { value: 'bottom-right', label: 'Unten rechts' },
            { value: 'top-right', label: 'Oben rechts' },
          ]}
        />
        <div className="my-presets">
          <span className="group-label">Meine Papiervorlagen</span>
          {prefs.paperTemplates.length === 0 && <span className="hint">Speichere Muster, Farben und Ränder als eigene Vorlage.</span>}
          {prefs.paperTemplates.map((pt) => (
            <div key={pt.id} className="my-preset">
              <button type="button" className="btn btn-secondary btn-small my-preset-apply" onClick={() => onChange({ ...pt.values, paperPreset: 'eigen' })} data-paper-template={pt.name}>
                {pt.name}
              </button>
              <button type="button" className="font-action" aria-label={`Papiervorlage ${pt.name} löschen`} onClick={() => setPrefs((p) => ({ paperTemplates: p.paperTemplates.filter((x) => x.id !== pt.id) }))}>
                ×
              </button>
            </div>
          ))}
          <form
            className="field-row"
            onSubmit={(e) => {
              e.preventDefault();
              const name = paperName.trim();
              if (!name) return;
              const values: Partial<Settings> = {};
              for (const k of PAPER_KEYS) (values as Record<string, unknown>)[k] = k === 'pageMargins' ? { ...s.pageMargins } : s[k];
              setPrefs((p) => ({ paperTemplates: [{ id: newId(), name, values, createdAt: Date.now() }, ...p.paperTemplates.filter((x) => x.name !== name)] }));
              setPaperName('');
            }}
          >
            <input className="text-field" value={paperName} maxLength={40} onChange={(e) => setPaperName(e.target.value)} placeholder="Name, z. B. Physik-Heft" aria-label="Name der neuen Papiervorlage" />
            <button type="submit" className="btn btn-secondary btn-small" disabled={!paperName.trim()}>
              Speichern
            </button>
          </form>
        </div>
      </Section>

      <Section title="Formatierung" id="sec-format">
        <Toggle label="Überschriften unterstreichen" checked={s.headingUnderline} onChange={(headingUnderline) => onChange({ headingUnderline })} />
        <Toggle label="Überschriften größer" checked={s.headingLarger} onChange={(headingLarger) => onChange({ headingLarger })} />
        <Toggle label="Überschriften farbig" checked={s.headingColored} onChange={(headingColored) => onChange({ headingColored })} />
        {s.headingColored && <ColorField label="Farbe der Überschriften" value={s.headingColor} onChange={(headingColor) => onChange({ headingColor })} />}
        <Toggle label="Ergebnisse doppelt unterstreichen" checked={s.resultDoubleUnderline} onChange={(resultDoubleUnderline) => onChange({ resultDoubleUnderline })} />
        <Toggle label="Mehr Abstand zwischen Aufgaben" checked={s.taskSpacing} onChange={(taskSpacing) => onChange({ taskSpacing })} />
        <span className="hint">Markdown aus ChatGPT (# Überschrift, **fett**, Listen, Tabellen) wird als Handschrift dargestellt – die Zeichen selbst erscheinen nicht.</span>
      </Section>

      <Section title="Mathematik" id="sec-math">
        <Toggle
          label="Mathematische Formeln automatisch erkennen"
          checked={s.mathAuto}
          onChange={(mathAuto) => onChange({ mathAuto })}
          hint={s.mathAuto ? `${detectedCount} ${detectedCount === 1 ? 'Formel' : 'Formeln'} im Text erkannt` : 'Nur Formeln mit $…$, \\(…\\) oder \\[…\\]'}
        />
        {s.mathIgnore.length > 0 && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => onChange({ mathIgnore: [] })}>
            {s.mathIgnore.length} als Text markierte Ausdrücke zurücksetzen
          </button>
        )}
      </Section>

      <details className="licenses">
        <summary>Schriften &amp; Lizenzen</summary>
        <p>
          Alle {BUILTIN_FONTS.length} mitgelieferten Schriften sind frei lizenziert (SIL Open Font License 1.1 oder Apache License 2.0) und liegen lokal in dieser App.
          Text, Einstellungen und eigene Schriften bleiben auf diesem Gerät.
        </p>
        <ul>
          {BUILTIN_FONTS.map((f) => (
            <li key={f.id}>
              <strong>{f.hidden ? `${f.family} (Sonderzeichen)` : f.name}</strong>: {f.author} · {f.licenseName === 'Apache License 2.0' ? 'Apache 2.0' : 'OFL 1.1'} ·{' '}
              <a href={`${import.meta.env.BASE_URL}fonts/licenses/${f.license}`} target="_blank" rel="noreferrer">
                Lizenz
              </a>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
