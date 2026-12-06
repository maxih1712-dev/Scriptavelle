// Konfiguration der Eröffnungsanimation – wiederverwendbar für alle
// MHL-Interactive-Produkte (nur `product` austauschen).
//
// Das Wappen ist FIKTIV („Gymnasium zum Tintenfass“) und nur im Stil einer
// grünen Strichzeichnung gehalten. Soll ein echtes Schullogo erscheinen, darf das
// nur mit schriftlicher Erlaubnis der Schule geschehen: Dann `crest` auf
// { kind: 'image', src: '/pfad/logo.svg' } umstellen.

export type CrestConfig =
  | {
      kind: 'paths';
      /** SVG-Pfade im Koordinatensystem viewBox (Strichzeichnung) */
      paths: string[];
      viewBox: [number, number];
      color: string;
      strokeWidth: number;
      title: string;
      motto: string;
    }
  | { kind: 'image'; src: string; title?: string; motto?: string; color: string };

export interface IntroConfig {
  crest: CrestConfig;
  studio: string;
  presents: string;
  /** Tinte für Partikel und Studio-Logo */
  ink: string;
  paper: string;
}

export const MHL_INTRO: IntroConfig = {
  crest: {
    kind: 'paths',
    viewBox: [240, 200],
    color: '#86ad55',
    strokeWidth: 4.6,
    title: 'GYMNASIUM ZUM TINTENFASS',
    motto: 'LITTERA SCRIPTA MANET',
    paths: [
      // Fluss
      'M18 182 q12 -9 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0',
      // Hügel
      'M26 166 C 62 128 178 128 214 166',
      // Sonne bzw. Rundbogen hinter der Burg
      'M66 112 a40 40 0 1 1 74 -26',
      // Turm mit Spitzdach und Fahne
      'M114 140 V60 H140 V140',
      'M110 60 L127 34 L144 60 Z',
      'M127 34 V14 h15 l-4 5 l4 5 h-15',
      'M120 78 h14 M120 98 h14',
      // Mauer mit Zinnen
      'M84 140 V112 h8 v-7 h8 v7 h8 v-7 h6',
      // Häuschen links
      'M50 148 V126 l13 -11 l13 11 v22',
      'M58 148 v-10 h10 v10',
      // Tintenfass rechts mit Feder
      'M160 148 v-22 q0 -6 6 -6 h22 q6 0 6 6 v22 z',
      'M171 120 v-7 h12 v7',
      'M178 112 C 186 86 202 64 226 50 C 222 70 206 92 182 108',
      'M190 96 l10 -10',
    ],
  },
  studio: 'MHL INTERACTIVE',
  presents: 'präsentiert',
  ink: '#1f2d78',
  paper: '#f7f4ee',
};
