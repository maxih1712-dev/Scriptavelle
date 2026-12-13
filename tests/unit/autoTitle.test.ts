import { describe, expect, it } from 'vitest';
import { autoTitle, topicFromText } from '../../src/data/autoTitle';

const D = new Date(2026, 11, 13);

describe('Automatische Dokumentnamen (§13)', () => {
  it('Beispiele aus dem Auftrag', () => {
    expect(autoTitle('# Zellatmung\n\nGlucose wird abgebaut.', 'Biologie', D)).toBe('Biologie – Zellatmung');
    expect(autoTitle('Die Berliner Mauer\n\n1961 wurde sie gebaut.', 'Geschichte', D)).toBe('Geschichte – Die Berliner Mauer');
    expect(autoTitle('## Logarithmen\n\n\\(\\log_2 8 = 3\\)', 'Mathematik', D)).toBe('Mathematik – Logarithmen');
  });
  it('Fach aus der Überschrift „Fach: Thema“ und kein doppeltes Fach', () => {
    expect(autoTitle('# Biologie: Zellatmung', null, D)).toBe('Biologie – Zellatmung');
    expect(autoTitle('# Biologie: Zellatmung', 'Biologie', D)).toBe('Biologie – Zellatmung');
    expect(autoTitle('# Geschichte der Berliner Mauer', 'Geschichte', D)).toBe('Geschichte der Berliner Mauer');
  });
  it('entfernt Formatierung, Aufgabenpräfixe und Chat-Einleitungen', () => {
    expect(topicFromText('Natürlich, hier ist deine Antwort:\n\n**Aufgabe 3:** Fotosynthese')).toBe('Fotosynthese');
    expect(topicFromText('**4a und b)** So lassen sich die Moleküle darstellen.\n\n| a | b |')).toBe('So lassen sich die Moleküle darstellen');
    expect(topicFromText('# 1. Lineare Funktionen')).toBe('Lineare Funktionen');
    expect(topicFromText('Thema: Die Weimarer Republik')).toBe('Die Weimarer Republik');
  });
  it('Überschrift vor erster Zeile, erste Zeile nur bis zum Satzende', () => {
    expect(topicFromText('Einleitender Satz ohne Punkt\n\n## Kernpunkte der Reformation')).toBe('Kernpunkte der Reformation');
    expect(topicFromText('Die Zelle ist die kleinste Einheit des Lebens. Sie besteht aus Organellen.')).toBe('Die Zelle ist die kleinste Einheit des Lebens');
  });
  it('ohne Thema: neutrale Bezeichnung mit Datum', () => {
    expect(autoTitle('', null, D)).toBe('Notiz vom 13.12.2026');
    expect(autoTitle('| 1 | 2 |\n| --- | --- |', null, D)).toBe('Notiz vom 13.12.2026');
    expect(autoTitle('', 'Chemie', D)).toBe('Chemie – Notiz vom 13.12.2026');
  });
  it('lange Titel und Sonderzeichen', () => {
    const t = autoTitle('# Die Auswirkungen der Industrialisierung auf die Lebensbedingungen der Arbeiterfamilien im 19. Jahrhundert', 'Geschichte', D);
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t.endsWith('…')).toBe(true);
    expect(t.startsWith('Geschichte – Die Auswirkungen')).toBe(true);
    expect(autoTitle('# H₂O & CO₂ – Moleküle/Bindungen?', null, D)).toBe('H₂O & CO₂ – Moleküle/Bindungen?');
  });
});
