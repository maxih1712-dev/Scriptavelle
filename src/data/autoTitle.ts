// Sinnvolle Dokumentnamen (2.3, §13) – lokale Regeln, keine KI.
//
// Reihenfolge: aussagekräftige Überschrift → verständliche erste Zeile → neutrale
// Bezeichnung mit Datum. Formatierung, Aufgabenpräfixe („Aufgabe 3:“, „4a)“) und typische
// Chat-Einleitungen werden entfernt. Ist das Fach bekannt (Fachordner) und steht es noch
// nicht im Titel, wird es vorangestellt: „Biologie – Zellatmung“.
//
// Bestehende Dokumente behalten ihre Namensregel (siehe `nextAutoTitle`), manuell vergebene
// Titel (`titleLocked`) werden nie überschrieben.

const MAX = 60;

const INTRO_RE =
  /^(natürlich|klar|gerne?|sicher|selbstverständlich|okay|ok|alles klar|super|gute frage|tolle frage|hier (ist|sind|kommt|kommen|findest du)|ich (habe|hab) (dir|für dich)|sure|of course|certainly|here('s| is| are))\b/i;

/** Bekannte Schulfächer (für Ordnernamen ohne Fachprofil und „Fach: Thema“-Überschriften). */
export const SUBJECT_WORDS = [
  'Mathematik', 'Mathe', 'Deutsch', 'Englisch', 'Französisch', 'Spanisch', 'Latein', 'Italienisch', 'Russisch',
  'Biologie', 'Bio', 'Chemie', 'Physik', 'Naturwissenschaften', 'NaWi', 'Informatik', 'Technik',
  'Geschichte', 'Erdkunde', 'Geografie', 'Geographie', 'Politik', 'Sozialkunde', 'Gemeinschaftskunde', 'Wirtschaft',
  'Religion', 'Ethik', 'Philosophie', 'Kunst', 'Musik', 'Sport', 'Pädagogik', 'Psychologie',
];
const SUBJECT_RE = new RegExp(`^(${SUBJECT_WORDS.join('|')})$`, 'i');

export function isSubjectName(name: string): boolean {
  return SUBJECT_RE.test(name.trim());
}

/** Reine Formatierung entfernen (Markdown, Formelbegrenzer, HTML-Unterstreichung). */
function plain(line: string): string {
  return line
    .replace(/^\s*>+\s*/, '')
    .replace(/^#{1,6}\s*/, '')
    .replace(/^\s*([-*•–]|\d{1,3}[.)])\s+/, '')
    .replace(/<\/?u>|<\/?b>|<\/?strong>|<\/?em>|<\/?i>/gi, '')
    .replace(/\*\*|__|(?<![\w*])\*(?=\S)|(?<=\S)\*(?![\w*])/g, '')
    .replace(/\\[()[\]]/g, '')
    .replace(/\$+/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Aufgaben- und Gliederungspräfixe: „Aufgabe 3:“, „Nr. 2 –“, „4a und b)“, „Teil 1:“, „Thema:“ … */
function stripPrefixes(s: string): string {
  let t = s;
  for (let k = 0; k < 3; k++) {
    const before = t;
    t = t
      .replace(/^(aufgabe|aufg\.|übung|nr\.|nummer|teil|frage|lösung|antwort)\s*\d*[a-z]?(\s*(und|\+|,|-|–)\s*\d*[a-z]\)?)*\s*[:.)–-]?\s*/i, '')
      .replace(/^\d{1,3}\s*[a-z]?(\s*(und|\+|,)\s*[a-z])?\s*[).:]\s*/i, '')
      .replace(/^[a-z]\)\s*/i, '')
      .replace(/^(thema|titel|überschrift|zusammenfassung|stichpunkte|notizen)\s*[:–-]\s*/i, '')
      .trim();
    if (t === before) break;
  }
  return t;
}

const isCodeOrTable = (l: string) => /^\s*(\||```|~~~|\$\$|\\\[|\\begin|-{3,}$|\*{3,}$)/.test(l);

/** Kürzen an einer Wortgrenze. */
function clip(s: string, max = MAX): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:–-]+$/, '')}…`;
}

/** Thema aus dem Text (ohne Fach); leer, wenn keines erkennbar ist. */
export function topicFromText(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let inCode = false;
  const cands: { s: string; heading: boolean }[] = [];
  for (const raw of lines) {
    if (/^\s*(```|~~~)/.test(raw)) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !raw.trim() || isCodeOrTable(raw)) continue;
    const heading = /^\s*#{1,6}\s/.test(raw) || /^\s*(\*\*|__)[^*_].*(\*\*|__):?\s*$/.test(raw.trim());
    const p = plain(raw);
    if (!p) continue;
    cands.push({ s: p, heading });
    if (cands.length >= 12) break;
  }
  const usable = cands
    .map((c) => ({ ...c, s: stripPrefixes(c.s).replace(/[:.]+$/, '').trim() }))
    .filter((c) => c.s && /\p{L}{2}/u.test(c.s) && !INTRO_RE.test(c.s));
  // Überschrift vor erster Zeile; eine Überschrift, die nur ein Aufgabenpräfix war, zählt nicht
  const pick = usable.find((c) => c.heading) ?? usable[0];
  if (!pick) return '';
  let s = pick.s;
  // Erste Zeile ohne Überschrift: nur den ersten Satz verwenden
  if (!pick.heading) {
    const m = /^(.{12,}?[.!?])\s/.exec(s);
    if (m) s = m[1].replace(/[.]$/, '');
  }
  return s;
}

/** „Biologie: Zellatmung“ / „Biologie - Zellatmung“ → Fach und Thema trennen. */
function splitSubject(topic: string): { subject: string | null; rest: string } {
  const m = /^([\p{L}]+)\s*[:–—-]\s+(.+)$/u.exec(topic);
  if (m && isSubjectName(m[1])) return { subject: m[1], rest: m[2] };
  return { subject: null, rest: topic };
}

function dateLabel(now: Date): string {
  return `Notiz vom ${now.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
}

/**
 * Titel für ein neues, automatisch benanntes Dokument.
 * @param subject bekanntes Fach (Name des Fachordners) oder null
 */
export function autoTitle(text: string, subject: string | null = null, now = new Date()): string {
  const topic = topicFromText(text);
  if (!topic) return subject ? clip(`${subject} – ${dateLabel(now)}`) : dateLabel(now);
  const sp = splitSubject(topic);
  const subj = subject ?? sp.subject;
  const rest = sp.rest;
  if (!subj) return clip(rest);
  const has = new RegExp(`(^|[^\\p{L}])${subj.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu').test(rest);
  if (has || rest.toLowerCase() === subj.toLowerCase()) return clip(rest);
  return clip(`${subj} – ${rest}`);
}
