// Kompakte Anzeige der gewählten Schrift im Bereich „Schrift & Papier“:
// aktuelle Schrift mit echter Probe, Favoriten zum schnellen Wechseln und
// der Einstieg in die vollständige Schriftauswahl.

import { useEffect, useState } from 'react';
import type { GlyphFont } from '../engine/hb';
import type { Settings } from '../engine/types';
import { loadFont, type FontEntry } from '../fonts/manager';
import { FALLBACK_FONT_ID, SAMPLE_SENTENCE } from '../fonts/registry';
import { usePrefs } from '../data/prefs';
import { SampleCanvas } from './FontPicker';

export function FontSummary({ fonts, settings, onOpen, onSelect }: { fonts: FontEntry[]; settings: Settings; onOpen: () => void; onSelect: (id: string) => void }) {
  const prefs = usePrefs();
  const [fallback, setFallback] = useState<GlyphFont | null>(null);
  useEffect(() => {
    loadFont(FALLBACK_FONT_ID).then(setFallback, () => undefined);
  }, []);
  const current = fonts.find((f) => f.id === settings.fontId);
  const favs = prefs.favoriteFonts.map((id) => fonts.find((f) => f.id === id)).filter((f): f is FontEntry => !!f).slice(0, 8);
  return (
    <div className="font-summary">
      <button type="button" className="font-current" onClick={onOpen} aria-label={`Schrift wählen – aktuell ${current?.name ?? 'unbekannt'}`}>
        <span className="font-current-head">
          <strong>{current?.name ?? 'Schrift'}</strong>
          <span className="font-current-open">Ändern ›</span>
        </span>
        {current && <SampleCanvas entry={current} settings={settings} fallback={fallback} text={SAMPLE_SENTENCE} />}
      </button>
      {favs.length > 0 && (
        <div className="font-fav-row" role="group" aria-label="Favorisierte Schriften">
          {favs.map((f) => (
            <button key={f.id} type="button" className={`chip${f.id === settings.fontId ? ' active' : ''}`} aria-pressed={f.id === settings.fontId} onClick={() => onSelect(f.id)}>
              ♥ {f.name}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-secondary wide" onClick={onOpen}>
        Alle Schriften durchsuchen …
      </button>
    </div>
  );
}
