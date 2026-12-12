import { describe, expect, it } from 'vitest';
import { optimizeFormatting } from '../../src/engine/tidy';
import { countVisibleWords } from '../../src/engine/wordcount';

describe('Formatierung optimieren', () => {
  it('tut nichts bei sauberem Text', () => {
    const t = '# Öl und Wasser\n\n- eins\n- zwei\n\n| Atom | Ion |\n| --- | --- |\n| Natrium | Natriumion |';
    expect(optimizeFormatting(t)).toEqual({ text: t, changes: [] });
  });
  it('vereinheitlicht Aufzählungen, Nummern, Überschriften und Leerzeilen', () => {
    const r = optimizeFormatting('#Versuch\n\n\n\n• Salz   \n• Wasser\n1) Lösen\n2) Beobachten\n\n');
    expect(r.text).toBe('# Versuch\n\n- Salz\n- Wasser\n1. Lösen\n2. Beobachten\n');
    expect(r.changes.join(' / ')).toContain('2 Aufzählungspunkte');
    expect(r.changes.join(' / ')).toContain('1 Überschrift');
  });
  it('macht aus Tabulator-Zeilen eine Tabelle (Chemie-Testfall)', () => {
    const r = optimizeFormatting('Ionen:\nAtom\tIon\nNatrium\tNatriumion\nChlor\tChlorid-Ion\nFertig.');
    expect(r.text).toBe('Ionen:\n\n| Atom | Ion |\n| --- | --- |\n| Natrium | Natriumion |\n| Chlor | Chlorid-Ion |\n\nFertig.');
    expect(r.changes[0]).toBe('1 Tabelle aus Tabulatoren gesetzt');
  });
  it('ändert keine Wörter und lässt Codeblöcke unberührt', () => {
    const t = '• Öl und Wasser\n```\n•  roh\t\tbleibt\n```';
    const r = optimizeFormatting(t);
    expect(countVisibleWords(r.text)).toBe(countVisibleWords(t));
    expect(r.text).toContain('•  roh\t\tbleibt');
    expect(r.text.startsWith('- Öl und Wasser')).toBe(true);
  });
  it('lässt #-Zahlen und Gedankenstriche im Satz stehen', () => {
    expect(optimizeFormatting('#1 im Test – gut').changes).toEqual([]);
  });
});
