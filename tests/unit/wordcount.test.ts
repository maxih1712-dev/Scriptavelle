import { describe, expect, it } from 'vitest';
import { countVisibleWords } from '../../src/engine/wordcount';

describe('Wortzähler zählt sichtbaren Inhalt', () => {
  it('„Öl und Wasser“ = 3 Wörter, mit oder ohne Überschriftszeichen', () => {
    expect(countVisibleWords('Öl und Wasser')).toBe(3);
    expect(countVisibleWords('# Öl und Wasser')).toBe(3);
    expect(countVisibleWords('### Öl und Wasser')).toBe(3);
  });
  it('Tabellentrennzeilen zählen 0', () => {
    expect(countVisibleWords('|---|---|')).toBe(0);
    expect(countVisibleWords('| :--- | :---: | ---: |')).toBe(0);
  });
  it('Tabelle mit Atom/Ion und Natrium/Natriumion = 4 Wörter', () => {
    expect(countVisibleWords('| Atom | Ion |\n|---|---|\n| Natrium | Natriumion |')).toBe(4);
    expect(countVisibleWords('Atom | Ion\n--- | ---\nNatrium | Natriumion')).toBe(4);
  });
  it('Formatierung, Listen und Formeln', () => {
    expect(countVisibleWords('**Ergebnis:** Das Salz löst sich')).toBe(5);
    expect(countVisibleWords('- erstens\n1. zweitens\n> Zitat')).toBe(3);
    expect(countVisibleWords('Es gilt \\(a^2 + b^2 = c^2\\) immer.')).toBe(4);
    expect(countVisibleWords('Na<u>Cl</u> löst sich')).toBe(3);
    expect(countVisibleWords('Zeile<br>zwei')).toBe(2);
    expect(countVisibleWords('')).toBe(0);
    expect(countVisibleWords('  \n # \n')).toBe(0);
    expect(countVisibleWords('Na → Na⁺ + e⁻')).toBe(3);
  });
});
