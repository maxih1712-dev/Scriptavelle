import { describe, expect, it } from 'vitest';
import { hasBold, parseText, stripBold } from '../../src/engine/parse';

describe('stripBold', () => {
  it('entfernt **, __, <b> und <strong>', () => {
    expect(stripBold('Das **Atom** und __Molekül__ <b>fett</b> <strong>x</strong>')).toBe('Das Atom und Molekül fett x');
  });
  it('wirkt in Tabellen und Listen', () => {
    const src = '| **Teilchen** | Ladung |\n|---|---|\n| **Proton** | +1 |\n- **Punkt:** Text';
    expect(stripBold(src)).toBe('| Teilchen | Ladung |\n|---|---|\n| Proton | +1 |\n- Punkt: Text');
  });
  it('lässt Rechenzeichen, Maskierung, Formeln und Code stehen', () => {
    const src = '3 * 4 und x**2 und \\*\\*nicht\\*\\* und \\(a**b**\\) und `**code**`\n```\n**block**\n```';
    expect(stripBold(src)).toBe(src);
    expect(hasBold(src)).toBe(false);
  });
  it('behält Kursiv', () => {
    expect(stripBold('***beides*** und *kursiv*')).toBe('*beides* und *kursiv*');
  });
  it('danach erkennt der Parser keine Fettschrift mehr im Fließtext', () => {
    const { blocks } = parseText(stripBold('Ein **wichtiger** Satz mit __viel__ Fett.'));
    const json = JSON.stringify(blocks);
    expect(json).not.toContain('"bold":true');
    expect(json).not.toContain('**');
  });
});
