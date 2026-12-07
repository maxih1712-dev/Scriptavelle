// Weihnachtsmodus: zentral vom Owner gesteuert (Auto = 1. Dezember bis 6. Januar, An, Aus),
// jede Person kann ihn für sich ausschalten. Nie im Editor und nie in Exporten.

export type SeasonalMode = 'auto' | 'on' | 'off';

/** Liegt das Datum im automatischen Zeitraum (1.12.–6.1., Ortszeit)? */
export function inChristmasSeason(d: Date = new Date()): boolean {
  const m = d.getMonth();
  const day = d.getDate();
  return m === 11 || (m === 0 && day <= 6);
}

/** Ist der Weihnachtsmodus für diese Person aktiv? */
export function festiveActive(mode: SeasonalMode, userOff: boolean, d: Date = new Date()): boolean {
  if (userOff || mode === 'off') return false;
  return mode === 'on' || inChristmasSeason(d);
}
