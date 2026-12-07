import type { FontProfile } from '../engine/layout';

export type FontTag =
  | 'ipad'
  | 'pencil'
  | 'ordentlich'
  | 'schnell'
  | 'unregelmaessig'
  | 'druck'
  | 'verbunden'
  | 'klein'
  | 'gross'
  | 'minimal'
  | 'technisch'
  | 'mathe'
  | 'kreativ'
  | 'fueller'
  | 'kuli'
  | 'bleistift';

export const FONT_CATEGORIES: { tag: FontTag; label: string }[] = [
  { tag: 'ipad', label: 'Natürlich (iPad)' },
  { tag: 'pencil', label: 'Apple-Pencil-Stil' },
  { tag: 'schnell', label: 'Schnelle Mitschrift' },
  { tag: 'ordentlich', label: 'Ordentliche Schülerschrift' },
  { tag: 'unregelmaessig', label: 'Unregelmäßig' },
  { tag: 'druck', label: 'Druckschrift' },
  { tag: 'verbunden', label: 'Schreibschrift' },
  { tag: 'klein', label: 'Klein' },
  { tag: 'gross', label: 'Groß' },
  { tag: 'minimal', label: 'Minimalistisch' },
  { tag: 'technisch', label: 'Technisch' },
  { tag: 'mathe', label: 'Mathe' },
  { tag: 'kreativ', label: 'Kreativ' },
  { tag: 'fueller', label: 'Füller' },
  { tag: 'kuli', label: 'Kugelschreiber' },
  { tag: 'bleistift', label: 'Bleistift' },
];

/** Kategorien der Schriftauswahl (aus den Merkmalen abgeleitet). */
export interface PickerCategory {
  id: string;
  label: string;
  test: (f: { tags: readonly FontTag[]; custom?: boolean; drawn?: boolean }) => boolean;
  /** Weitere Kategorien stehen hinter den Hauptkategorien. */
  more?: boolean;
}
const tag = (t: FontTag) => (f: { tags: readonly FontTag[] }) => f.tags.includes(t);
export const PICKER_CATEGORIES: PickerCategory[] = [
  { id: 'natuerlich', label: 'Natürlich', test: (f) => !!f.drawn || ((f.tags.includes('ipad') || f.tags.includes('kuli') || f.tags.includes('pencil') || f.tags.includes('schnell')) && !f.tags.includes('kreativ')) },
  { id: 'ipad', label: 'iPad-Handschrift', test: tag('ipad') },
  { id: 'pencil', label: 'Apple-Pencil-Stil', test: (f) => !!f.drawn || f.tags.includes('pencil') },
  { id: 'schueler', label: 'Schülerhandschrift', test: (f) => (f.tags.includes('ordentlich') || f.tags.includes('kuli') || f.tags.includes('bleistift')) && !f.tags.includes('kreativ') && !f.tags.includes('technisch') },
  { id: 'schnell', label: 'Schnelle Mitschrift', test: tag('schnell') },
  { id: 'ordentlich', label: 'Ordentlich', test: tag('ordentlich') },
  { id: 'unordentlich', label: 'Unordentlich', test: tag('unregelmaessig') },
  { id: 'schreibschrift', label: 'Schreibschrift', test: tag('verbunden') },
  { id: 'druckschrift', label: 'Druckschrift', test: tag('druck') },
  { id: 'klein', label: 'Klein und eng', test: tag('klein') },
  { id: 'gross', label: 'Groß und locker', test: tag('gross') },
  { id: 'mathe', label: 'Mathematik', test: tag('mathe') },
  { id: 'fueller', label: 'Füller', test: tag('fueller'), more: true },
  { id: 'kuli', label: 'Kugelschreiber', test: tag('kuli'), more: true },
  { id: 'bleistift', label: 'Bleistift', test: tag('bleistift'), more: true },
  { id: 'kreativ', label: 'Kreativ', test: tag('kreativ'), more: true },
  { id: 'technisch', label: 'Technisch', test: tag('technisch'), more: true },
  { id: 'minimal', label: 'Minimalistisch', test: tag('minimal'), more: true },
  { id: 'eigene', label: 'Eigene', test: (f) => !!f.custom, more: true },
];

/** Texte für die Schriftproben. */
export const PREVIEW_SAMPLES = {
  alphabet: 'ABCDEFG abcdefg ÄÖÜ äöü ß',
  math: '0123456789 x² + y² = z² ± ≤ ≥ π',
} as const;

export interface BuiltinFont {
  id: string;
  name: string;
  description: string;
  /** Name der Originalschrift. */
  family: string;
  file: string;
  license: string;
  licenseName: 'SIL Open Font License 1.1' | 'Apache License 2.0';
  author: string;
  variations?: Record<string, number>;
  profile: FontProfile;
  tags: FontTag[];
  /** Passender Stift für diese Schrift. */
  pen?: 'kuli' | 'bleistift' | 'fueller' | 'fineliner' | 'ipad';
  /** Nur als Ersatzschrift für Sonderzeichen (nicht in der Galerie). */
  hidden?: boolean;
}

const OFL = 'SIL Open Font License 1.1' as const;
const APACHE = 'Apache License 2.0' as const;
const p = (wordSpacing: number, connected: boolean, sizeAdjust = 1): FontProfile => ({ wordSpacing, connected, sizeAdjust });

/** Mitgelieferte, frei lizenzierte Handschriften. Alle enthalten ä ö ü Ä Ö Ü ß. */
export const BUILTIN_FONTS: BuiltinFont[] = [
  {
    id: 'mynerve', name: 'Schülerhandschrift', description: 'Natürlich, gut lesbar', family: 'Mynerve',
    file: 'Mynerve.ttf', license: 'OFL-mynerve.txt', licenseName: OFL, author: 'Mynerve – Carolina Short',
    profile: p(1.15, false, 1.0), tags: ['ipad','ordentlich','kuli','mathe','pencil'],
  },
  {
    id: 'schulschrift', name: 'Schulschrift', description: 'Ordentlich und verbunden', family: 'Playwrite DE VA',
    file: 'PlaywriteDEVA.ttf', license: 'OFL-playwritedeva.txt', licenseName: OFL, author: 'Playwrite DE VA – TypeTogether',
    variations: { wght: 220 }, profile: p(1.35, true, 0.96), tags: ['ordentlich','verbunden','fueller'], pen: 'fueller',
  },
  {
    id: 'ausgangsschrift', name: 'Ausgangsschrift', description: 'Klassische Schreibschrift', family: 'Playwrite DE SAS',
    file: 'PlaywriteDESAS.ttf', license: 'OFL-playwritedesas.txt', licenseName: OFL, author: 'Playwrite DE SAS – TypeTogether',
    variations: { wght: 220 }, profile: p(1.35, true, 0.96), tags: ['ordentlich','verbunden','fueller'], pen: 'fueller',
  },
  {
    id: 'grundschrift', name: 'Grundschrift', description: 'Klare, runde Schulbuchstaben', family: 'Playwrite DE Grund',
    file: 'PlaywriteDEGrund.ttf', license: 'OFL-playwritedegrund.txt', licenseName: OFL, author: 'Playwrite DE Grund – TypeTogether',
    variations: { wght: 200 }, profile: p(1.1, false, 0.96), tags: ['ordentlich','druck','minimal'],
  },
  {
    id: 'alltag', name: 'Alltagsschrift', description: 'Locker, mit wechselnden Buchstaben', family: 'Caveat',
    file: 'Caveat.ttf', license: 'OFL-caveat.txt', licenseName: OFL, author: 'Caveat – Impallari Type',
    variations: { wght: 430 }, profile: p(1.25, false, 1.0), tags: ['ipad','schnell','kuli','pencil'],
  },
  {
    id: 'schulheft', name: 'Schulheft', description: 'Typische Schülerdruckschrift', family: 'Schoolbell',
    file: 'Schoolbell.ttf', license: 'Apache-schoolbell.txt', licenseName: APACHE, author: 'Schoolbell – Font Diner',
    profile: p(1.0, false, 0.97), tags: ['druck','kuli','ordentlich'],
  },
  {
    id: 'saubere-druckschrift', name: 'Saubere Druckschrift', description: 'Ordentlich und gleichmäßig', family: 'Handlee',
    file: 'Handlee.ttf', license: 'OFL-handlee.txt', licenseName: OFL, author: 'Handlee – Joe Prince',
    profile: p(1.1, false, 1.0), tags: ['ordentlich','druck','mathe','minimal'],
  },
  {
    id: 'druckschrift', name: 'Druckschrift', description: 'Gut lesbare Druckbuchstaben', family: 'Patrick Hand',
    file: 'PatrickHand.ttf', license: 'OFL-patrickhand.txt', licenseName: OFL, author: 'Patrick Hand – Patrick Wagesreiter',
    profile: p(1.3, false, 1.0), tags: ['druck','ordentlich','mathe'],
  },
  {
    id: 'schwungvoll', name: 'Schwungvoll', description: 'Leicht geneigt, mit Schwung', family: 'Kalam',
    file: 'Kalam.ttf', license: 'OFL-kalam.txt', licenseName: OFL, author: 'Kalam – Indian Type Foundry',
    profile: p(0.95, false, 1.0), tags: ['kuli','ipad','schnell'],
  },
  {
    id: 'rund', name: 'Rund', description: 'Weich und gleichmäßig', family: 'Indie Flower',
    file: 'IndieFlower.ttf', license: 'OFL-indieflower.txt', licenseName: OFL, author: 'Indie Flower – Kimberly Geswein',
    profile: p(1.2, false, 1.0), tags: ['gross','kreativ'],
  },
  {
    id: 'kindlich', name: 'Kindlich rund', description: 'Große, runde Buchstaben', family: 'Coming Soon',
    file: 'ComingSoon.ttf', license: 'Apache-comingsoon.txt', licenseName: APACHE, author: 'Coming Soon – Open Window',
    profile: p(0.9, false, 0.95), tags: ['druck','gross'],
  },
  {
    id: 'gross-locker', name: 'Groß und locker', description: 'Raumgreifend, entspannt', family: 'Gloria Hallelujah',
    file: 'GloriaHallelujah.ttf', license: 'OFL-gloriahallelujah.txt', licenseName: OFL, author: 'Gloria Hallelujah – Kimberly Geswein',
    profile: p(1.0, false, 0.92), tags: ['gross','kreativ'],
  },
  {
    id: 'filzstift', name: 'Filzstift', description: 'Kräftig und groß', family: 'Gochi Hand',
    file: 'GochiHand.ttf', license: 'OFL-gochihand.txt', licenseName: OFL, author: 'Gochi Hand – HT Fonts',
    profile: p(1.0, false, 0.98), tags: ['gross','kreativ'], pen: 'fineliner',
  },
  {
    id: 'technisch', name: 'Technische Druckschrift', description: 'Breit, wie im Technikunterricht', family: 'Architects Daughter',
    file: 'ArchitectsDaughter.ttf', license: 'OFL-architectsdaughter.txt', licenseName: OFL, author: 'Architects Daughter – Kimberly Geswein',
    profile: p(0.9, false, 0.95), tags: ['technisch','druck','mathe','bleistift'], pen: 'bleistift',
  },
  {
    id: 'schmal', name: 'Schmal', description: 'Eng und zügig', family: 'Shadows Into Light Two',
    file: 'ShadowsIntoLightTwo.ttf', license: 'OFL-shadowsintolighttwo.txt', licenseName: OFL, author: 'Shadows Into Light Two – Kimberly Geswein',
    profile: p(0.7, false, 1.0), tags: ['schnell','klein','bleistift'],
  },
  {
    id: 'mitschrift', name: 'Mitschrift', description: 'Dünn und schnell notiert', family: 'Shadows Into Light',
    file: 'ShadowsIntoLight.ttf', license: 'OFL-shadowsintolight.txt', licenseName: OFL, author: 'Shadows Into Light – Kimberly Geswein',
    profile: p(0.8, false, 1.0), tags: ['schnell','bleistift','minimal'],
  },
  {
    id: 'eilig', name: 'Eilig geneigt', description: 'Schnelle, schräge Mitschrift', family: 'Nothing You Could Do',
    file: 'NothingYouCouldDo.ttf', license: 'OFL-nothingyoucoulddo.txt', licenseName: OFL, author: 'Nothing You Could Do – Kimberly Geswein',
    profile: p(0.85, false, 0.92), tags: ['schnell','unregelmaessig'],
  },
  {
    id: 'eng', name: 'Klein und eng', description: 'Hohe, schmale Buchstaben', family: 'Just Another Hand',
    file: 'JustAnotherHand.ttf', license: 'Apache-justanotherhand.txt', licenseName: APACHE, author: 'Just Another Hand – Astigmatic',
    profile: p(1.0, false, 0.95), tags: ['klein','schnell'],
  },
  {
    id: 'winzig', name: 'Winzig', description: 'Klein, schmal, platzsparend', family: 'Sue Ellen Francisco',
    file: 'SueEllenFrancisco.ttf', license: 'OFL-sueellenfrancisco.txt', licenseName: OFL, author: 'Sue Ellen Francisco – Kimberly Geswein',
    profile: p(0.8, false, 0.95), tags: ['klein','bleistift'], pen: 'bleistift',
  },
  {
    id: 'neucha', name: 'Schmale Druckschrift', description: 'Aufrecht und kompakt', family: 'Neucha',
    file: 'Neucha.ttf', license: 'OFL-neucha.txt', licenseName: OFL, author: 'Neucha – Jovanny Lemonad',
    profile: p(1.0, false, 0.98), tags: ['klein','druck','technisch'],
  },
  {
    id: 'krakelig', name: 'Krakelig', description: 'Unruhig, wie mit Bleistift', family: 'Reenie Beanie',
    file: 'ReenieBeanie.ttf', license: 'OFL-reeniebeanie.txt', licenseName: OFL, author: 'Reenie Beanie – James Grieshaber',
    profile: p(0.9, false, 1.05), tags: ['unregelmaessig','bleistift','schnell'], pen: 'bleistift',
  },
  {
    id: 'kraeftig-unordentlich', name: 'Kräftig unordentlich', description: 'Breiter Strich, wild', family: 'Covered By Your Grace',
    file: 'CoveredByYourGrace.ttf', license: 'OFL-coveredbyyourgrace.txt', licenseName: OFL, author: 'Covered By Your Grace – Kimberly Geswein',
    profile: p(0.9, false, 0.98), tags: ['unregelmaessig','gross'], pen: 'fineliner',
  },
  {
    id: 'hastig', name: 'Hastig', description: 'Schnell hingeschrieben', family: 'Zeyada',
    file: 'Zeyada.ttf', license: 'OFL-zeyada.txt', licenseName: OFL, author: 'Zeyada – Kimberly Geswein',
    profile: p(0.9, false, 1.0), tags: ['unregelmaessig','schnell'],
  },
  {
    id: 'gedraengt', name: 'Gedrängt', description: 'Eng, unordentlich, schmal', family: 'Loved by the King',
    file: 'LovedByTheKing.ttf', license: 'OFL-lovedbytheking.txt', licenseName: OFL, author: 'Loved by the King – Kimberly Geswein',
    profile: p(0.9, false, 0.95), tags: ['unregelmaessig','klein'],
  },
  {
    id: 'feiner-strich', name: 'Feiner Strich', description: 'Leicht, wie mit Bleistift', family: 'Waiting for the Sunrise',
    file: 'WaitingForTheSunrise.ttf', license: 'OFL-waitingforthesunrise.txt', licenseName: OFL, author: 'Waiting for the Sunrise – Kimberly Geswein',
    profile: p(0.9, false, 0.98), tags: ['bleistift','minimal'], pen: 'bleistift',
  },
  {
    id: 'leicht', name: 'Leicht und luftig', description: 'Dünner, gleichmäßiger Strich', family: 'Annie Use Your Telescope',
    file: 'AnnieUseYourTelescope.ttf', license: 'OFL-annieuseyourtelescope.txt', licenseName: OFL, author: 'Annie Use Your Telescope – Kimberly Geswein',
    profile: p(0.95, false, 1.0), tags: ['bleistift','minimal','pencil'], pen: 'bleistift',
  },
  {
    id: 'locker-verbunden', name: 'Locker verbunden', description: 'Zügige Schreibschrift', family: 'Cedarville Cursive',
    file: 'CedarvilleCursive.ttf', license: 'OFL-cedarvillecursive.txt', licenseName: OFL, author: 'Cedarville Cursive – Kimberly Geswein',
    profile: p(1.0, true, 1.0), tags: ['verbunden','schnell'],
  },
  {
    id: 'geneigt-verbunden', name: 'Geneigte Schreibschrift', description: 'Schräg und verbunden', family: 'La Belle Aurore',
    file: 'LaBelleAurore.ttf', license: 'OFL-labelleaurore.txt', licenseName: OFL, author: 'La Belle Aurore – Kimberly Geswein',
    profile: p(1.0, true, 0.98), tags: ['verbunden','fueller'],
  },
  {
    id: 'natuerlich', name: 'Natürliche Notizen', description: 'Modern, locker, wie auf dem iPad', family: 'Playpen Sans',
    file: 'PlaypenSans.ttf', license: 'OFL-playpensans.txt', licenseName: OFL, author: 'Playpen Sans – TypeTogether',
    variations: { wght: 320 }, profile: p(1.0, false, 0.98), tags: ['ipad', 'pencil', 'ordentlich', 'mathe'], pen: 'ipad',
  },
  {
    id: 'pencil-notiz', name: 'Pencil-Notizen', description: 'Informell, mit Apple-Pencil-Gefühl', family: 'Shantell Sans',
    file: 'ShantellSans.ttf', license: 'OFL-shantellsans.txt', licenseName: OFL, author: 'Shantell Sans – Shantell Martin, Arrow Type',
    variations: { wght: 340, INFM: 100, BNCE: 0, SPAC: 0 }, profile: p(1.0, false, 0.96), tags: ['pencil', 'ipad', 'mathe', 'technisch'], pen: 'ipad',
  },
  {
    id: 'leicht-kursiv', name: 'Leicht kursiv', description: 'Fein, schräg und natürlich', family: 'Grape Nuts',
    file: 'GrapeNuts-Regular.ttf', license: 'OFL-grapenuts.txt', licenseName: OFL, author: 'Grape Nuts – Sarah Cadigan-Fried',
    profile: p(1.0, false, 1.02), tags: ['ipad', 'schnell', 'minimal'],
  },
  {
    id: 'fuellerschrift', name: 'Füllerschrift', description: 'Kalligrafisch, mit Füller geschrieben', family: 'Marck Script',
    file: 'MarckScript-Regular.ttf', license: 'OFL-marckscript.txt', licenseName: OFL, author: 'Marck Script – Denis Masharov',
    profile: p(1.0, false, 1.12), tags: ['fueller', 'kreativ', 'verbunden'], pen: 'fueller',
  },
  {
    id: 'feine-schreibschrift', name: 'Feine Schreibschrift', description: 'Zart, geneigt, elegant', family: 'Dawning of a New Day',
    file: 'DawningofaNewDay.ttf', license: 'OFL-dawningofanewday.txt', licenseName: OFL, author: 'Dawning of a New Day – Kimberly Geswein',
    profile: p(1.0, false, 0.84), tags: ['verbunden', 'fueller', 'minimal'], pen: 'fueller',
  },
  {
    id: 'notizblock', name: 'Notizblock', description: 'Schmal, hoch, schnell notiert', family: 'Just Me Again Down Here',
    file: 'JustMeAgainDownHere.ttf', license: 'OFL-justmeagaindownhere.txt', licenseName: OFL, author: 'Just Me Again Down Here – Kimberly Geswein',
    profile: p(0.9, false, 1.0), tags: ['schnell', 'klein', 'kuli'],
  },
  {
    id: 'marker-notizen', name: 'Marker-Notizen', description: 'Kräftig, kompakt, gut zum Hervorheben', family: 'Delicious Handrawn',
    file: 'DeliciousHandrawn-Regular.ttf', license: 'OFL-delicioushandrawn.txt', licenseName: OFL, author: 'Delicious Handrawn – Agung Rohmat',
    profile: p(1.0, false, 1.0), tags: ['schnell', 'kreativ'], pen: 'fineliner',
  },
  {
    id: 'gross-natuerlich', name: 'Groß und natürlich', description: 'Weit, entspannt, gut lesbar', family: 'Over the Rainbow',
    file: 'OvertheRainbow.ttf', license: 'OFL-overtherainbow.txt', licenseName: OFL, author: 'Over the Rainbow – Kimberly Geswein',
    profile: p(1.0, false, 1.45), tags: ['gross', 'ipad'],
  },
  {
    id: 'luftig', name: 'Luftig', description: 'Dünn, weit und ruhig', family: 'The Girl Next Door',
    file: 'TheGirlNextDoor.ttf', license: 'OFL-thegirlnextdoor.txt', licenseName: OFL, author: 'The Girl Next Door – Kimberly Geswein',
    profile: p(0.95, false, 1.08), tags: ['minimal', 'gross'],
  },
  {
    id: 'pinselstift', name: 'Pinselstift', description: 'Brush-Pen, kräftig und lebendig', family: 'Caveat Brush',
    file: 'CaveatBrush-Regular.ttf', license: 'OFL-caveatbrush.txt', licenseName: OFL, author: 'Caveat Brush – Impallari Type',
    profile: p(1.1, false, 1.0), tags: ['kreativ', 'gross'], pen: 'fineliner',
  },
  {
    id: 'marker', name: 'Marker (Großbuchstaben)', description: 'Für Überschriften und Plakate', family: 'Permanent Marker',
    file: 'PermanentMarker-Regular.ttf', license: 'Apache-permanentmarker.txt', licenseName: APACHE, author: 'Permanent Marker – Font Diner',
    profile: p(0.9, false, 0.85), tags: ['kreativ'], pen: 'fineliner',
  },
  {
    id: 'wilder-marker', name: 'Wilder Marker', description: 'Rau, groß, ausdrucksstark', family: 'Rock Salt',
    file: 'RockSalt-Regular.ttf', license: 'Apache-rocksalt.txt', licenseName: APACHE, author: 'Rock Salt – Font Diner',
    profile: p(0.85, false, 0.8), tags: ['kreativ', 'unregelmaessig'], pen: 'fineliner',
  },
  {
    id: 'verspielt', name: 'Verspielt', description: 'Fröhliche, eigenwillige Druckbuchstaben', family: 'Swanky and Moo Moo',
    file: 'SwankyandMooMoo.ttf', license: 'OFL-swankyandmoomoo.txt', licenseName: OFL, author: 'Swanky and Moo Moo – Kimberly Geswein',
    profile: p(1.0, false, 0.98), tags: ['kreativ', 'druck'],
  },
  {
    id: 'schwungschrift', name: 'Schwungschrift', description: 'Verbunden und ausladend', family: 'Homemade Apple',
    file: 'HomemadeApple.ttf', license: 'Apache-homemadeapple.txt', licenseName: APACHE, author: 'Homemade Apple – Font Diner',
    profile: p(0.8, true, 0.88), tags: ['verbunden','unregelmaessig','fueller'],
  },
];

/** Schrift für Sonderzeichen, die der gewählten Handschrift fehlen (griechische Buchstaben, ∞, ∑ …). */
export const FALLBACK_FONT_ID = 'mynerve';

export const DEFAULT_FONT_ID = 'mynerve';

export const SAMPLE_SENTENCE = 'Schüler messen die Größe der Straße.';
