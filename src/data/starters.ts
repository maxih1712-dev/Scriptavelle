// Vorlagen für neue Dokumente (Bibliothek und Landingpage).

import { PAPER_PRESETS, STYLE_PRESETS } from '../engine/settings';
import type { Settings } from '../engine/types';

export const paper = (id: string): Partial<Settings> => ({ ...PAPER_PRESETS.find((p) => p.id === id)!.values, paperPreset: id });

export const STARTERS: { id: string; label: string; hint: string; text: string; settings: Partial<Settings> }[] = [
  { id: 'blank', label: 'Leeres Blatt', hint: 'Liniert, 8 mm', text: '', settings: paper('liniert8') },
  {
    id: 'mathe',
    label: 'Mathe-Hausaufgabe',
    hint: 'Kariert, Formeln',
    text: '# Mathe\n\n**Aufgabe 1** – \n\n',
    settings: { ...paper('kariert5'), ...STYLE_PRESETS.find((p) => p.id === 'math')!.values, stylePreset: 'math', handPreset: 'eigen' },
  },
  { id: 'cornell', label: 'Cornell-Notizen', hint: 'Stichworte und Zusammenfassung', text: '# Thema\n\n', settings: paper('cornell') },
  {
    id: 'vokabeln',
    label: 'Vokabeln',
    hint: 'Tabelle mit zwei Spalten',
    text: '# Vokabeln\n\n| Deutsch | Englisch |\n|---|---|\n| der Baum | the tree |\n| lernen | to learn |\n',
    settings: paper('liniert8'),
  },
  {
    id: 'graph',
    label: 'Funktionsgraph',
    hint: 'Koordinatensystem von Hand',
    text: '# Funktionen\n\n```graph\nx: -4 bis 4\nf(x) = 0,5x^2 - 2\n```\n',
    settings: paper('kariert5'),
  },
];

