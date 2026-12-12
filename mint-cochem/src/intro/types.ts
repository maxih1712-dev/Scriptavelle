// Schnittstelle der austauschbaren Intro-Komponente.
//
// Die Startseite ist ohne Intro vollständig (finale Titelansicht in
// `.hero`). Ein Intro ist ein Modul mit einer Funktion `playIntro`, die
// diese Schnittstelle erfüllt. Ersetzen = src/intro/intro.ts austauschen
// (oder in src/main.ts ein anderes Modul importieren).

export type IntroEndReason =
  | 'complete' // vollständig gelaufen, endet in der Titelansicht
  | 'skip' // Besucher hat übersprungen (Knopf, Taste, Scrollen, Tippen)
  | 'timeout' // Bildmaterial kam nicht rechtzeitig: direkt Titelansicht
  | 'interrupted' // Fenstergröße/Ausrichtung geändert oder Seite verborgen
  | 'error';

export interface IntroContext {
  /** Das bereits ins DOM gesetzte Intro-Element (#intro, aus <template id="intro-template">) */
  root: HTMLElement;
  /** Das Logo der Titelansicht – Endbild der Animation (Position und Größe übernehmen) */
  heroLogo: SVGSVGElement;
}

export interface IntroHandle {
  /** erfüllt sich genau einmal, nachdem das Intro-Element entfernt wurde */
  finished: Promise<IntroEndReason>;
  /** sofort beenden; Seite ist danach unmittelbar bedienbar */
  skip(): void;
}

export type PlayIntro = (ctx: IntroContext) => IntroHandle;
