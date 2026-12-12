// Wortzähler: zählt nur, was auf dem Blatt sichtbar ist. Markdown-Zeichen
// (# Überschrift, **fett**, Listen, Tabellenstriche und Trennzeilen), HTML-Reste
// und Codezäune zählen nicht; eine Formel zählt als ein Wort.

const MATH = /\\\((?:[^\\]|\\(?!\)))*\\\)|\\\[(?:[^\\]|\\(?!\]))*\\\]|\$\$[^$]*\$\$|\$[^$\n]+\$/g;
const WORDLIKE = /[\p{L}\p{N}]/u;

export function countVisibleWords(raw: string): number {
  if (!raw.trim()) return 0;
  let n = 0;
  const text = raw.replace(/\r\n?/g, '\n').replace(MATH, () => {
    n++;
    return ' ';
  });
  for (let line of text.split('\n')) {
    if (/^\s*```/.test(line)) continue;
    line = line
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]{1,200}>/g, '')
      .replace(/^\s{0,3}#{1,6}\s+/, '')
      .replace(/^\s*>\s?/, '')
      .replace(/^\s*(?:[-*+•]|\d{1,3}[.)])\s+/, '')
      .replace(/\|/g, ' ')
      .replace(/(\*\*|__|~~|\*|_)/g, ' ');
    for (const t of line.split(/\s+/)) if (WORDLIKE.test(t)) n++;
  }
  return n;
}
