// Empfehlungen (Home-Bildschirm, Konto) – höchstens eine aktive pro Sitzung.
//
// • „Später“ pausiert alle aktiven Empfehlungen für sieben Tage (in diesem Speicherbereich).
// • „Nicht mehr anzeigen“ gilt dauerhaft für genau diese Empfehlung.
// • Schließen (×) beendet die Empfehlung für diese Sitzung.
// • Freiwillig aufgerufene Hilfen (Einstellungen, Landingpage) sind davon unberührt.

export type RecoId = 'install' | 'account';

const KEY = 'scriptavelle.reco.v1';
const SESSION_KEY = 'scriptavelle.reco.session';
/** Altschlüssel des Konto-Hinweises aus 2.0 (Zeitpunkt bis „Später“) */
const LEGACY_CLOUD_KEY = 'scriptavelle.cloudHint.hidden';
export const SNOOZE_MS = 7 * 86400_000;

interface Stored {
  snoozeUntil: number;
  never: RecoId[];
}

function read(): Stored {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Stored>;
    return { snoozeUntil: typeof o.snoozeUntil === 'number' ? o.snoozeUntil : 0, never: Array.isArray(o.never) ? o.never.filter((x): x is RecoId => x === 'install' || x === 'account') : [] };
  } catch {
    return { snoozeUntil: 0, never: [] };
  }
}
function write(s: Stored) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Speicher voll oder gesperrt – dann gilt die Wahl nur für diese Sitzung */
  }
}
function sessionGet(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}
function sessionSet(v: string) {
  try {
    sessionStorage.setItem(SESSION_KEY, v);
  } catch {
    /* egal */
  }
}

let memSession: string | null = null;

/**
 * Wählt die Empfehlung für diese Sitzung aus den passenden Kandidaten (in Prioritätsreihenfolge).
 * Ist in dieser Sitzung schon eine erschienen, bleibt es bei ihr – oder bei keiner, wenn sie geschlossen wurde.
 */
export function pickRecommendation(candidates: RecoId[], now = Date.now()): RecoId | null {
  const s = read();
  let legacy = 0;
  try {
    legacy = Number(localStorage.getItem(LEGACY_CLOUD_KEY) ?? 0);
  } catch {
    /* egal */
  }
  const open = candidates.filter((c) => !s.never.includes(c) && !(c === 'account' && legacy > now));
  const current = sessionGet() ?? memSession;
  if (current) {
    if (current === 'closed') return null;
    return open.includes(current as RecoId) && s.snoozeUntil <= now ? (current as RecoId) : null;
  }
  if (s.snoozeUntil > now || !open.length) return null;
  memSession = open[0];
  sessionSet(open[0]);
  return open[0];
}

/** „Später“: alle aktiven Empfehlungen sieben Tage pausieren. */
export function snoozeRecommendations(now = Date.now()) {
  write({ ...read(), snoozeUntil: now + SNOOZE_MS });
  closeRecommendation();
}

/** „Nicht mehr anzeigen“ für diese Empfehlung. */
export function neverRecommend(id: RecoId) {
  const s = read();
  if (!s.never.includes(id)) write({ ...s, never: [...s.never, id] });
  closeRecommendation();
}

/** Für diese Sitzung schließen. */
export function closeRecommendation() {
  memSession = 'closed';
  sessionSet('closed');
}

/** Nur für Tests. */
export function resetRecommendationSession() {
  memSession = null;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* egal */
  }
}
