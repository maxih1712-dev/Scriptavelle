import { lineSpacingOptions, normalizeLineSpacing } from '../engine/paper';
import type { InkKind, MarginKind, PaperKind, Settings, WordSpacingKind } from '../engine/types';
import type { FontEntry } from '../fonts/manager';
import { BUILTIN_FONTS } from '../fonts/registry';
import { FontPicker } from './FontPicker';

interface Props {
  settings: Settings;
  fonts: FontEntry[];
  onChange: (patch: Partial<Settings>) => void;
  onFontsChanged: (selectId?: string) => void;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; swatch?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          className={value === o.value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.swatch && <span className="swatch" style={{ background: o.swatch }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPanel({ settings, fonts, onChange, onFontsChanged }: Props) {
  const spacing = lineSpacingOptions(settings.paper);
  return (
    <div className="settings">
      <section className="field">
        <h2 className="field-label">Handschrift</h2>
        <FontPicker
          fonts={fonts}
          settings={settings}
          onSelect={(fontId) => onChange({ fontId })}
          onFontsChanged={onFontsChanged}
        />
      </section>

      <section className="field">
        <label className="field-label" htmlFor="size">
          Schriftgröße <span className="field-value">{settings.sizePct} %</span>
        </label>
        <input
          id="size"
          type="range"
          min={60}
          max={150}
          step={5}
          value={settings.sizePct}
          onChange={(e) => onChange({ sizePct: Number(e.target.value) })}
        />
      </section>

      <section className="field">
        <span className="field-label">Tintenfarbe</span>
        <Segmented<InkKind>
          label="Tintenfarbe"
          value={settings.ink}
          onChange={(ink) => onChange({ ink })}
          options={[
            { value: 'blue', label: 'Kuli-Blau', swatch: '#1a3399' },
            { value: 'black', label: 'Schwarz', swatch: '#17171c' },
          ]}
        />
      </section>

      <section className="field">
        <label className="field-label" htmlFor="variation">
          Natürliche Variation <span className="field-value">{settings.variation} %</span>
        </label>
        <input
          id="variation"
          type="range"
          min={0}
          max={100}
          step={5}
          value={settings.variation}
          onChange={(e) => onChange({ variation: Number(e.target.value) })}
        />
        <div className="field-row">
          <span className="hint">0 % = ruhig und gleichmäßig</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => onChange({ seed: (settings.seed + 1) % 1000 })}
            title="Andere, ebenso natürliche Variante erzeugen"
          >
            ↻ Andere Variante
          </button>
        </div>
      </section>

      <section className="field">
        <span className="field-label">Papier</span>
        <Segmented<PaperKind>
          label="Papier"
          value={settings.paper}
          onChange={(paper) => onChange({ paper, lineSpacing: normalizeLineSpacing(paper, settings.lineSpacing) })}
          options={[
            { value: 'lined', label: 'Liniert' },
            { value: 'grid', label: 'Kariert' },
            { value: 'blank', label: 'Blanko' },
          ]}
        />
      </section>

      <section className="field">
        <label className="field-label" htmlFor="spacing">
          Zeilenabstand
        </label>
        <select
          id="spacing"
          className="select"
          value={normalizeLineSpacing(settings.paper, settings.lineSpacing)}
          onChange={(e) => onChange({ lineSpacing: Number(e.target.value) })}
        >
          {spacing.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </section>

      <section className="field">
        <span className="field-label">Roter Heftrand</span>
        <Segmented<MarginKind>
          label="Roter Heftrand"
          value={settings.margin}
          onChange={(margin) => onChange({ margin })}
          options={[
            { value: 'none', label: 'Ohne' },
            { value: 'left', label: 'Links' },
            { value: 'right', label: 'Rechts' },
            { value: 'both', label: 'Beide' },
          ]}
        />
      </section>

      <section className="field">
        <span className="field-label">Wortabstand</span>
        <Segmented<WordSpacingKind>
          label="Wortabstand"
          value={settings.wordSpacing}
          onChange={(wordSpacing) => onChange({ wordSpacing })}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'wide', label: 'Weit' },
          ]}
        />
      </section>

      <details className="licenses">
        <summary>Schriften &amp; Lizenzen</summary>
        <p>
          Alle mitgelieferten Handschriften stehen unter der SIL Open Font License 1.1 und liegen lokal in dieser App.
          Text, Einstellungen und eigene Schriften bleiben auf diesem Gerät.
        </p>
        <ul>
          {BUILTIN_FONTS.map((f) => (
            <li key={f.id}>
              <strong>{f.name}</strong>: {f.author} ·{' '}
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
