// „Formatierung optimieren“: optionale, vorher sichtbare Aufräumhilfe für
// eingefügte Texte. Ändert nie Wörter, nur Zeichen, die die Gliederung tragen:
// Aufzählungszeichen, Überschriften ohne Leerzeichen, Tabulator-Tabellen,
// doppelte Leerzeilen und Leerzeichen am Zeilenende. Codeblöcke bleiben unberührt.

export interface TidyResult {
  text: string;
  /** Kurze, verständliche Liste der Änderungen (leer = nichts zu tun) */
  changes: string[];
}

const BULLET = /^(\s*)[•◦▪▫●○■□–—‣⁃]\s*/;
const NUM_PAREN = /^(\s*)(\d{1,3})\)\s+/;
const HEADING_NOSPACE = /^(#{1,6})([^\s#])/;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function optimizeFormatting(raw: string): TidyResult {
  const src = raw.replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const out: string[] = [];
  let bullets = 0;
  let numbers = 0;
  let headings = 0;
  let trailing = 0;
  let tables = 0;
  let blanks = 0;
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (/^\s*```/.test(l)) {
      inCode = !inCode;
      out.push(l);
      continue;
    }
    if (inCode) {
      out.push(l);
      continue;
    }
    // Tabulator-getrennte Blöcke (z. B. aus Tabellenkalkulation oder Word) → Markdown-Tabelle
    if (l.includes('\t') && !l.trim().startsWith('|')) {
      const block: string[][] = [];
      let j = i;
      while (j < lines.length && lines[j].includes('\t') && lines[j].trim()) {
        block.push(lines[j].split('\t').map((c) => c.trim()));
        j++;
      }
      const cols = block[0].length;
      if (block.length >= 2 && cols >= 2 && block.every((r) => r.length === cols)) {
        if (out.length && out[out.length - 1].trim()) out.push('');
        out.push(`| ${block[0].join(' | ')} |`, `| ${block[0].map(() => '---').join(' | ')} |`, ...block.slice(1).map((r) => `| ${r.join(' | ')} |`));
        if (j < lines.length && lines[j].trim()) out.push('');
        tables++;
        i = j - 1;
        continue;
      }
    }
    const t = l.replace(/[ \t]+$/, '');
    if (t !== l) trailing++;
    l = t;
    if (BULLET.test(l) && l.replace(BULLET, '').trim()) {
      l = l.replace(BULLET, '$1- ');
      bullets++;
    } else if (NUM_PAREN.test(l)) {
      l = l.replace(NUM_PAREN, '$1$2. ');
      numbers++;
    }
    if (HEADING_NOSPACE.test(l) && !/^#{1,6}\d/.test(l)) {
      l = l.replace(HEADING_NOSPACE, '$1 $2');
      headings++;
    }
    if (!l.trim()) {
      // höchstens eine Leerzeile hintereinander
      if (out.length && !out[out.length - 1].trim()) {
        blanks++;
        continue;
      }
      l = '';
    }
    out.push(l);
  }
  while (out.length && !out[out.length - 1].trim() && src.trim()) {
    out.pop();
    blanks++;
  }
  const text = out.join('\n') + (src.endsWith('\n') && out.length ? '\n' : '');
  const changes: string[] = [];
  if (tables) changes.push(`${plural(tables, 'Tabelle', 'Tabellen')} aus Tabulatoren gesetzt`);
  if (bullets) changes.push(`${plural(bullets, 'Aufzählungspunkt', 'Aufzählungspunkte')} vereinheitlicht`);
  if (numbers) changes.push(`${plural(numbers, 'Nummer', 'Nummern')} als „1.“ geschrieben`);
  if (headings) changes.push(`${plural(headings, 'Überschrift', 'Überschriften')} erkannt`);
  if (blanks) changes.push(`${plural(blanks, 'überzählige Leerzeile', 'überzählige Leerzeilen')} entfernt`);
  if (trailing && !changes.length) changes.push('Leerzeichen am Zeilenende entfernt');
  return text === src ? { text: raw, changes: [] } : { text, changes };
}

// ---------------------------------------------------------------------------
// „Text bereinigen“: Einleitungen und Hilfsangebote aus Chat-Antworten erkennen.
// Nur Vorschläge – entfernt wird erst, wenn der Nutzer die Zeile bewusst auswählt.
// Läuft vollständig lokal, ohne KI.

export interface ChatterLine {
  /** Zeilennummer im Originaltext (0-basiert) */
  line: number;
  text: string;
  where: 'start' | 'end';
}

const INTRO_RE =
  /^(natürlich|klar|gerne?|sicher|selbstverständlich|okay|ok|alles klar|super|gute frage|tolle frage|hier (ist|sind|kommt|kommen|findest du)|ich (habe|hab) (dir|für dich)|sure|of course|certainly|absolutely|here('s| is| are))\b/i;
const OUTRO_RE =
  /^(wenn du (möchtest|willst|magst|magst,|noch|weitere|mehr|fragen)|falls du (noch|weitere|mehr|fragen|möchtest|willst)|soll ich|möchtest du|willst du|magst du|brauchst du|kann ich dir|ich hoffe|hoffe,? (das|dies|es)|viel erfolg|viel spaß|lass (mich|es mich) wissen|sag (mir )?bescheid|melde dich|let me know|if you('d| would) like|hope (this|that) helps|would you like|do you want|feel free)\b/i;

const plainLine = (l: string) => l.replace(/^[\s>#*_-]+/, '').replace(/[*_]+/g, '').trim();
const isChatterShape = (l: string) => {
  const t = l.trim();
  if (!t || t.length > 220) return false;
  // Tabellen, Formeln, Codeblöcke, Aufzählungen und Überschriften sind Inhalt
  if (/^(\||```|~~~|\$\$|\\\[|#|[-*•]\s|\d+[.)]\s)/.test(t) || /\\\(|\$[^$]+\$/.test(t)) return false;
  return true;
};

/** Sucht am Anfang (bis zu 2 Zeilen) und am Ende (bis zu 3 Zeilen) typische Chat-Floskeln. */
export function findChatter(raw: string): ChatterLine[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const nonBlank = lines.map((l, i) => ({ l, i })).filter((x) => x.l.trim());
  if (nonBlank.length < 2) return [];
  const out: ChatterLine[] = [];
  for (const { l, i } of nonBlank.slice(0, 2)) {
    if (!isChatterShape(l) || !INTRO_RE.test(plainLine(l))) break;
    // Eine Einleitung kündigt an (endet mit „:“ oder ist ein kurzer Satz)
    if (!/[:!.]\s*$/.test(l.trim()) && l.trim().length > 90) break;
    out.push({ line: i, text: l.trim(), where: 'start' });
  }
  const tail: ChatterLine[] = [];
  for (const { l, i } of nonBlank.slice(-3).reverse()) {
    if (out.some((o) => o.line === i)) break;
    if (!isChatterShape(l) || !OUTRO_RE.test(plainLine(l))) break;
    tail.unshift({ line: i, text: l.trim(), where: 'end' });
  }
  // Nie den ganzen Text als Floskel vorschlagen
  if (out.length + tail.length >= nonBlank.length) return [];
  return [...out, ...tail];
}

/** Entfernt die gewählten Zeilen; Trennlinien und Leerzeilen, die dadurch am Rand stehen, fallen mit weg. */
export function removeLines(raw: string, remove: readonly number[]): string {
  if (!remove.length) return raw;
  const drop = new Set(remove);
  const kept = raw.replace(/\r\n?/g, '\n').split('\n').filter((_, i) => !drop.has(i));
  const edge = (l: string | undefined) => l !== undefined && (!l.trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l));
  while (kept.length && edge(kept[0])) kept.shift();
  while (kept.length && edge(kept[kept.length - 1])) kept.pop();
  return kept.join('\n');
}
