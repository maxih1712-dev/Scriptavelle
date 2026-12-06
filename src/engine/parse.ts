// Zerlegt eingefügten Text in Blöcke: Überschriften, Absätze, Leerzeilen, Listenpunkte.

export type Block =
  | { kind: 'blank'; key: string }
  | {
      kind: 'para';
      key: string;
      text: string;
      heading: boolean;
      /** Einrückungsebene (0 = keine). */
      indent: number;
      /** Aufzählungszeichen oder Nummer, z. B. "1." oder "•". */
      marker: string | null;
    };

const BULLET_RE = /^([-*•–·▪◦‣●])\s+(.*)$/;
// "1.", "2)", "a)", "(b)" – aber nicht "z. B."
const NUMBER_RE = /^(\d{1,3}[.)]|\(?[a-zA-Z]\))\s+(.*)$/;

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b\ufeff]/g, '');
}

export function parseText(raw: string): Block[] {
  const lines = normalizeText(raw).split('\n');
  const blocks: Block[] = [];
  const seen = new Map<string, number>();
  for (const rawLine of lines) {
    const expanded = rawLine.replace(/\t/g, '    ');
    const trimmedEnd = expanded.replace(/\s+$/, '');
    if (trimmedEnd.trim() === '') {
      blocks.push({ kind: 'blank', key: `blank-${blocks.length}` });
      continue;
    }
    const lead = trimmedEnd.length - trimmedEnd.trimStart().length;
    let indent = Math.min(4, Math.floor(lead / 2));
    let text = trimmedEnd.trim();
    let heading = false;
    let marker: string | null = null;

    const h = /^(#{1,6})\s+(.*)$/.exec(text);
    if (h) {
      heading = true;
      text = h[2];
      indent = 0;
    } else {
      const b = BULLET_RE.exec(text);
      const n = b ? null : NUMBER_RE.exec(text);
      if (b) {
        marker = '•';
        text = b[2];
        if (b[1] === '-' || b[1] === '–') marker = '–';
      } else if (n) {
        marker = n[1];
        text = n[2];
      }
    }
    text = text.replace(/ {2,}/g, ' ');
    // Stabiler Schlüssel aus dem Inhalt: Änderungen an anderen Absätzen
    // verändern das Schriftbild dieses Absatzes nicht.
    const base = `${heading ? '#' : ''}${indent}|${marker ?? ''}|${text}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    blocks.push({ kind: 'para', key: `${base}#${n}`, text, heading, indent, marker });
  }
  // Leerzeilen am Ende spielen keine Rolle.
  while (blocks.length && blocks[blocks.length - 1].kind === 'blank') blocks.pop();
  return blocks;
}
