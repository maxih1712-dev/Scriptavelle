import type { FontProfile } from '../engine/layout';

export type FontTag =
  | 'ordentlich'
  | 'normal'
  | 'schnell'
  | 'unordentlich'
  | 'klein'
  | 'gross'
  | 'verbunden'
  | 'druck'
  | 'kuli'
  | 'bleistift';

export const FONT_CATEGORIES: { tag: FontTag; label: string }[] = [
  { tag: 'ordentlich', label: 'Ordentliche Schülerschrift' },
  { tag: 'normal', label: 'Normale Schülerschrift' },
  { tag: 'schnell', label: 'Schnelle Mitschrift' },
  { tag: 'unordentlich', label: 'Unordentlich' },
  { tag: 'klein', label: 'Klein & eng' },
  { tag: 'gross', label: 'Groß & locker' },
  { tag: 'verbunden', label: 'Verbundene Schreibschrift' },
  { tag: 'druck', label: 'Handschriftliche Druckschrift' },
  { tag: 'kuli', label: 'Kugelschreiber' },
  { tag: 'bleistift', label: 'Bleistift' },
];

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
  pen?: 'kuli' | 'bleistift' | 'fueller' | 'fineliner';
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
    profile: p(1.15, false, 1.0), tags: ['normal', 'ordentlich', 'kuli'],
  },
  {
    id: 'schulschrift', name: 'Schulschrift', description: 'Ordentlich und verbunden', family: 'Playwrite DE VA',
    file: 'PlaywriteDEVA.ttf', license: 'OFL-playwritedeva.txt', licenseName: OFL, author: 'Playwrite DE VA – TypeTogether',
    variations: { wght: 220 }, profile: p(1.35, true, 0.96), tags: ['ordentlich', 'verbunden', 'kuli'], pen: 'fueller',
  },
  {
    id: 'ausgangsschrift', name: 'Ausgangsschrift', description: 'Klassische Schreibschrift', family: 'Playwrite DE SAS',
    file: 'PlaywriteDESAS.ttf', license: 'OFL-playwritedesas.txt', licenseName: OFL, author: 'Playwrite DE SAS – TypeTogether',
    variations: { wght: 220 }, profile: p(1.35, true, 0.96), tags: ['ordentlich', 'verbunden'], pen: 'fueller',
  },
  {
    id: 'grundschrift', name: 'Grundschrift', description: 'Klare, runde Schulbuchstaben', family: 'Playwrite DE Grund',
    file: 'PlaywriteDEGrund.ttf', license: 'OFL-playwritedegrund.txt', licenseName: OFL, author: 'Playwrite DE Grund – TypeTogether',
    variations: { wght: 200 }, profile: p(1.1, false, 0.96), tags: ['ordentlich', 'druck'],
  },
  {
    id: 'alltag', name: 'Alltagsschrift', description: 'Locker, mit wechselnden Buchstaben', family: 'Caveat',
    file: 'Caveat.ttf', license: 'OFL-caveat.txt', licenseName: OFL, author: 'Caveat – Impallari Type',
    variations: { wght: 430 }, profile: p(1.25, false, 1.0), tags: ['normal', 'schnell', 'kuli'],
  },
  {
    id: 'schulheft', name: 'Schulheft', description: 'Typische Schülerdruckschrift', family: 'Schoolbell',
    file: 'Schoolbell.ttf', license: 'Apache-schoolbell.txt', licenseName: APACHE, author: 'Schoolbell – Font Diner',
    profile: p(1.0, false, 0.97), tags: ['normal', 'druck', 'kuli'],
  },
  {
    id: 'saubere-druckschrift', name: 'Saubere Druckschrift', description: 'Ordentlich und gleichmäßig', family: 'Handlee',
    file: 'Handlee.ttf', license: 'OFL-handlee.txt', licenseName: OFL, author: 'Handlee – Joe Prince',
    profile: p(1.1, false, 1.0), tags: ['ordentlich', 'druck', 'kuli'],
  },
  {
    id: 'druckschrift', name: 'Druckschrift', description: 'Gut lesbare Druckbuchstaben', family: 'Patrick Hand',
    file: 'PatrickHand.ttf', license: 'OFL-patrickhand.txt', licenseName: OFL, author: 'Patrick Hand – Patrick Wagesreiter',
    profile: p(1.3, false, 1.0), tags: ['druck', 'ordentlich', 'normal'],
  },
  {
    id: 'schwungvoll', name: 'Schwungvoll', description: 'Leicht geneigt, mit Schwung', family: 'Kalam',
    file: 'Kalam.ttf', license: 'OFL-kalam.txt', licenseName: OFL, author: 'Kalam – Indian Type Foundry',
    profile: p(0.95, false, 1.0), tags: ['normal', 'kuli'],
  },
  {
    id: 'rund', name: 'Rund', description: 'Weich und gleichmäßig', family: 'Indie Flower',
    file: 'IndieFlower.ttf', license: 'OFL-indieflower.txt', licenseName: OFL, author: 'Indie Flower – Kimberly Geswein',
    profile: p(1.2, false, 1.0), tags: ['normal', 'gross'],
  },
  {
    id: 'kindlich', name: 'Kindlich rund', description: 'Große, runde Buchstaben', family: 'Coming Soon',
    file: 'ComingSoon.ttf', license: 'Apache-comingsoon.txt', licenseName: APACHE, author: 'Coming Soon – Open Window',
    profile: p(0.9, false, 0.95), tags: ['druck', 'gross', 'normal'],
  },
  {
    id: 'gross-locker', name: 'Groß und locker', description: 'Raumgreifend, entspannt', family: 'Gloria Hallelujah',
    file: 'GloriaHallelujah.ttf', license: 'OFL-gloriahallelujah.txt', licenseName: OFL, author: 'Gloria Hallelujah – Kimberly Geswein',
    profile: p(1.0, false, 0.92), tags: ['gross', 'normal'],
  },
  {
    id: 'filzstift', name: 'Filzstift', description: 'Kräftig und groß', family: 'Gochi Hand',
    file: 'GochiHand.ttf', license: 'OFL-gochihand.txt', licenseName: OFL, author: 'Gochi Hand – HT Fonts',
    profile: p(1.0, false, 0.98), tags: ['gross', 'druck'], pen: 'fineliner',
  },
  {
    id: 'technisch', name: 'Technische Druckschrift', description: 'Breit, wie im Technikunterricht', family: 'Architects Daughter',
    file: 'ArchitectsDaughter.ttf', license: 'OFL-architectsdaughter.txt', licenseName: OFL, author: 'Architects Daughter – Kimberly Geswein',
    profile: p(0.9, false, 0.95), tags: ['gross', 'druck'], pen: 'bleistift',
  },
  {
    id: 'schmal', name: 'Schmal', description: 'Eng und zügig', family: 'Shadows Into Light Two',
    file: 'ShadowsIntoLightTwo.ttf', license: 'OFL-shadowsintolighttwo.txt', licenseName: OFL, author: 'Shadows Into Light Two – Kimberly Geswein',
    profile: p(0.7, false, 1.0), tags: ['schnell', 'klein', 'bleistift'],
  },
  {
    id: 'mitschrift', name: 'Mitschrift', description: 'Dünn und schnell notiert', family: 'Shadows Into Light',
    file: 'ShadowsIntoLight.ttf', license: 'OFL-shadowsintolight.txt', licenseName: OFL, author: 'Shadows Into Light – Kimberly Geswein',
    profile: p(0.8, false, 1.0), tags: ['schnell', 'bleistift'],
  },
  {
    id: 'eilig', name: 'Eilig geneigt', description: 'Schnelle, schräge Mitschrift', family: 'Nothing You Could Do',
    file: 'NothingYouCouldDo.ttf', license: 'OFL-nothingyoucoulddo.txt', licenseName: OFL, author: 'Nothing You Could Do – Kimberly Geswein',
    profile: p(0.85, false, 0.92), tags: ['schnell', 'unordentlich'],
  },
  {
    id: 'eng', name: 'Klein und eng', description: 'Hohe, schmale Buchstaben', family: 'Just Another Hand',
    file: 'JustAnotherHand.ttf', license: 'Apache-justanotherhand.txt', licenseName: APACHE, author: 'Just Another Hand – Astigmatic',
    profile: p(1.0, false, 0.95), tags: ['klein', 'schnell'],
  },
  {
    id: 'winzig', name: 'Winzig', description: 'Klein, schmal, platzsparend', family: 'Sue Ellen Francisco',
    file: 'SueEllenFrancisco.ttf', license: 'OFL-sueellenfrancisco.txt', licenseName: OFL, author: 'Sue Ellen Francisco – Kimberly Geswein',
    profile: p(0.8, false, 0.95), tags: ['klein', 'bleistift'], pen: 'bleistift',
  },
  {
    id: 'neucha', name: 'Schmale Druckschrift', description: 'Aufrecht und kompakt', family: 'Neucha',
    file: 'Neucha.ttf', license: 'OFL-neucha.txt', licenseName: OFL, author: 'Neucha – Jovanny Lemonad',
    profile: p(1.0, false, 0.98), tags: ['klein', 'druck'],
  },
  {
    id: 'krakelig', name: 'Krakelig', description: 'Unruhig, wie mit Bleistift', family: 'Reenie Beanie',
    file: 'ReenieBeanie.ttf', license: 'OFL-reeniebeanie.txt', licenseName: OFL, author: 'Reenie Beanie – James Grieshaber',
    profile: p(0.9, false, 1.05), tags: ['unordentlich', 'bleistift', 'schnell'], pen: 'bleistift',
  },
  {
    id: 'kraeftig-unordentlich', name: 'Kräftig unordentlich', description: 'Breiter Strich, wild', family: 'Covered By Your Grace',
    file: 'CoveredByYourGrace.ttf', license: 'OFL-coveredbyyourgrace.txt', licenseName: OFL, author: 'Covered By Your Grace – Kimberly Geswein',
    profile: p(0.9, false, 0.98), tags: ['unordentlich', 'gross'], pen: 'fineliner',
  },
  {
    id: 'hastig', name: 'Hastig', description: 'Schnell hingeschrieben', family: 'Zeyada',
    file: 'Zeyada.ttf', license: 'OFL-zeyada.txt', licenseName: OFL, author: 'Zeyada – Kimberly Geswein',
    profile: p(0.9, false, 1.0), tags: ['unordentlich', 'schnell'],
  },
  {
    id: 'gedraengt', name: 'Gedrängt', description: 'Eng, unordentlich, schmal', family: 'Loved by the King',
    file: 'LovedByTheKing.ttf', license: 'OFL-lovedbytheking.txt', licenseName: OFL, author: 'Loved by the King – Kimberly Geswein',
    profile: p(0.9, false, 0.95), tags: ['unordentlich', 'klein', 'schnell'],
  },
  {
    id: 'feiner-strich', name: 'Feiner Strich', description: 'Leicht, wie mit Bleistift', family: 'Waiting for the Sunrise',
    file: 'WaitingForTheSunrise.ttf', license: 'OFL-waitingforthesunrise.txt', licenseName: OFL, author: 'Waiting for the Sunrise – Kimberly Geswein',
    profile: p(0.9, false, 0.98), tags: ['bleistift', 'normal'], pen: 'bleistift',
  },
  {
    id: 'leicht', name: 'Leicht und luftig', description: 'Dünner, gleichmäßiger Strich', family: 'Annie Use Your Telescope',
    file: 'AnnieUseYourTelescope.ttf', license: 'OFL-annieuseyourtelescope.txt', licenseName: OFL, author: 'Annie Use Your Telescope – Kimberly Geswein',
    profile: p(0.95, false, 1.0), tags: ['bleistift', 'normal'], pen: 'bleistift',
  },
  {
    id: 'locker-verbunden', name: 'Locker verbunden', description: 'Zügige Schreibschrift', family: 'Cedarville Cursive',
    file: 'CedarvilleCursive.ttf', license: 'OFL-cedarvillecursive.txt', licenseName: OFL, author: 'Cedarville Cursive – Kimberly Geswein',
    profile: p(1.0, true, 1.0), tags: ['verbunden', 'schnell'],
  },
  {
    id: 'geneigt-verbunden', name: 'Geneigte Schreibschrift', description: 'Schräg und verbunden', family: 'La Belle Aurore',
    file: 'LaBelleAurore.ttf', license: 'OFL-labelleaurore.txt', licenseName: OFL, author: 'La Belle Aurore – Kimberly Geswein',
    profile: p(1.0, true, 0.98), tags: ['verbunden'],
  },
  {
    id: 'schwungschrift', name: 'Schwungschrift', description: 'Verbunden und ausladend', family: 'Homemade Apple',
    file: 'HomemadeApple.ttf', license: 'Apache-homemadeapple.txt', licenseName: APACHE, author: 'Homemade Apple – Font Diner',
    profile: p(0.8, true, 0.88), tags: ['verbunden', 'unordentlich'],
  },
];

/** Schrift für Sonderzeichen, die der gewählten Handschrift fehlen (griechische Buchstaben, ∞, ∑ …). */
export const FALLBACK_FONT_ID = 'mynerve';

export const DEFAULT_FONT_ID = 'mynerve';

export const SAMPLE_SENTENCE = 'Schüler messen die Größe der Straße.';
