// Kleine Schnittstelle zur Eröffnungsanimation, ohne die Animation selbst zu laden.

export const INTRO_REPLAY_EVENT = 'scriptavelle:intro-replay';

/** Spielt die Eröffnungsanimation sofort erneut ab. */
export function replayIntro(mode: 'full' | 'short' = 'full'): void {
  window.dispatchEvent(new CustomEvent(INTRO_REPLAY_EVENT, { detail: mode }));
}
