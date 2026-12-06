import type { FontProfile } from '../engine/layout';

export interface BuiltinFont {
  id: string;
  name: string;
  description: string;
  file: string;
  license: string;
  author: string;
  variations?: Record<string, number>;
  profile: FontProfile;
}

/** Mitgelieferte, frei lizenzierte Handschriften (SIL Open Font License 1.1). */
export const BUILTIN_FONTS: BuiltinFont[] = [
  {
    id: 'schulschrift',
    name: 'Schulschrift',
    description: 'Ordentlich und verbunden',
    file: 'PlaywriteDEVA.ttf',
    license: 'OFL-playwritedeva.txt',
    author: 'Playwrite DE VA – TypeTogether',
    variations: { wght: 220 },
    profile: { wordSpacing: 1.35, connected: true, sizeAdjust: 0.96 },
  },
  {
    id: 'ausgangsschrift',
    name: 'Ausgangsschrift',
    description: 'Klassische verbundene Schreibschrift',
    file: 'PlaywriteDESAS.ttf',
    license: 'OFL-playwritedesas.txt',
    author: 'Playwrite DE SAS – TypeTogether',
    variations: { wght: 220 },
    profile: { wordSpacing: 1.35, connected: true, sizeAdjust: 0.96 },
  },
  {
    id: 'alltag',
    name: 'Alltagsschrift',
    description: 'Locker und schnell geschrieben',
    file: 'Caveat.ttf',
    license: 'OFL-caveat.txt',
    author: 'Caveat – Impallari Type',
    variations: { wght: 430 },
    profile: { wordSpacing: 1.25, connected: true, sizeAdjust: 1.0 },
  },
  {
    id: 'druckschrift',
    name: 'Druckschrift',
    description: 'Gut lesbare Druckbuchstaben',
    file: 'PatrickHand.ttf',
    license: 'OFL-patrickhand.txt',
    author: 'Patrick Hand – Patrick Wagesreiter',
    profile: { wordSpacing: 1.3, connected: false, sizeAdjust: 1.0 },
  },
  {
    id: 'grundschrift',
    name: 'Grundschrift',
    description: 'Klare, runde Schulbuchstaben',
    file: 'PlaywriteDEGrund.ttf',
    license: 'OFL-playwritedegrund.txt',
    author: 'Playwrite DE Grund – TypeTogether',
    variations: { wght: 200 },
    profile: { wordSpacing: 1.1, connected: false, sizeAdjust: 0.96 },
  },
  {
    id: 'schwungvoll',
    name: 'Schwungvoll',
    description: 'Leicht geneigt, mit Schwung',
    file: 'Kalam.ttf',
    license: 'OFL-kalam.txt',
    author: 'Kalam – Indian Type Foundry',
    profile: { wordSpacing: 0.95, connected: true, sizeAdjust: 1.0 },
  },
  {
    id: 'rund',
    name: 'Rund',
    description: 'Weich und verspielt',
    file: 'IndieFlower.ttf',
    license: 'OFL-indieflower.txt',
    author: 'Indie Flower – Kimberly Geswein',
    profile: { wordSpacing: 1.2, connected: false, sizeAdjust: 1.0 },
  },
  {
    id: 'schmal',
    name: 'Schmal',
    description: 'Eng und zügig',
    file: 'ShadowsIntoLightTwo.ttf',
    license: 'OFL-shadowsintolighttwo.txt',
    author: 'Shadows Into Light Two – Kimberly Geswein',
    profile: { wordSpacing: 0.7, connected: false, sizeAdjust: 1.0 },
  },
];

export const DEFAULT_FONT_ID = 'schulschrift';

export const SAMPLE_SENTENCE = 'Schüler messen die Größe der Straße.';
