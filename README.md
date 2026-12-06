# Schreibblatt

Getippten Text – auch komplette ChatGPT-Antworten mit Formeln – in natürlich aussehende Handschrift auf Heftpapier verwandeln und als PDF, PNG oder JPG speichern oder direkt an Goodnotes weitergeben. Ohne Anmeldung, ohne Wasserzeichen, ohne Seitenlimit, kostenlos. Alles läuft lokal im Browser; Text, Einstellungen, importierte Schriften und eigene Handschriften bleiben auf dem Gerät.

## Starten

Voraussetzung: Node.js 20 oder neuer.

```bash
npm install
```

Entwicklung (auch im WLAN erreichbar, z. B. vom iPad aus über die angezeigte „Network“-Adresse):

```bash
npm run dev
```

Produktionsversion bauen und lokal ausliefern (Port 4173):

```bash
npm run build && npm run preview
```

Der Ordner `dist/` ist eine rein statische Website (relative Pfade) ohne Server-Komponente und ohne API-Schlüssel.

## Funktionen

### Handschrift
- 29 frei lizenzierte Handschriften mit ä ö ü ß, sortiert nach Kategorien (ordentlich, normal, schnelle Mitschrift, unordentlich, klein & eng, verbunden …), jede mit Beispielsatz in der Auswahl.
- Natürliche Unregelmäßigkeiten: Grundlinie, Größe, Neigung, Abstand und Tintenton schwanken pro Wort und Buchstabe; Buchstaben werden zusätzlich leicht verformt (mehrere Varianten pro Glyphe), Schriften mit Stilsets nutzen ihre Alternativbuchstaben. Wiederholte Buchstaben sehen dadurch nicht identisch aus.
- Reproduzierbar: Gleiche Eingabe und gleiche „Variante“ ergeben immer dasselbe Blatt; „↻ Andere Variante“ würfelt neu.
- Regler: Natürlichkeit, Unregelmäßigkeit, Schriftgröße, Neigung, Größenvariation, Buchstaben-, Wort- und Zeilenabstand, Grundlinienschwankung, Tintenintensität, Strichstärke.
- Voreinstellungen: Sehr ordentlich, Ordentlich, Normal, Schnell geschrieben, Unterrichtsmitschrift, Unordentlich.
- Stifte (Kugelschreiber, Füller, Fineliner, Bleistift) und frei wählbare Tintenfarbe.
- Eigene TTF/OTF-Schriften importieren (dauerhaft in IndexedDB).
- **Eigene Handschrift erstellen**: Buchstaben mit Apple Pencil, Finger oder Maus schreiben (Druckstärke, Handballen-Erkennung), bis zu drei Varianten pro Zeichen; gespeichert als Vektorstriche in IndexedDB. Fehlende Zeichen kommen aus der Schülerhandschrift.

### Mathematik
- Erkennt LaTeX/KaTeX (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`), MathML, Unicode-Formeln und einfache Schreibweisen wie `sqrt(25)`, `x^2`, `x**2`, `1/2`, `H_2O`, `CO_2`. Datumsangaben wie `12/05/2026` bleiben Text.
- Wurzeln (auch n-te), Brüche, Potenzen, Indizes, Logarithmen, Gleichungssysteme, Ungleichungen, Integrale, Summen, Grenzwerte, griechische Buchstaben, Vektoren, Matrizen, Winkelfunktionen, Beträge, Chemie-Formeln. Formeln werden handschriftlich gesetzt; Zeilen mit hohen Formeln bekommen automatisch Platz.
- Einfügen aus ChatGPT liest `text/html` und `text/plain`; KaTeX-Ausgaben werden ohne doppelte Formeln übernommen.
- Liste „Automatisch erkannte Formeln“: jede Erkennung lässt sich einzeln als Text oder Formel festlegen; automatische Erkennung abschaltbar.
- Mathe-Leiste: √ ∛ x² x³ xⁿ π ± ≠ ≤ ≥ ∞ ∑ ∫ Δ α β γ → · ÷, Bruch, Wurzel, Potenz, Index, Formel-Editor mit Vorschau, Gleichungssystem-Assistent.

### Formatierung
`# Überschrift`, `**fett**`, `<u>unterstrichen</u>`, nummerierte Aufgaben, Aufzählungen, Markdown-Tabellen. Optionen: Überschriften unterstreichen / größer / farbig, Ergebnisse doppelt unterstreichen, Abstand zwischen Aufgaben.

### Papier
Kariert 5 mm / 4 mm, Liniert 7 mm / 8 mm, Blanko, Gepunktet, Collegeblock (mit Lochung und Kopfzeile), mit Korrekturrand, Goodnotes Weiß, Cremefarben, Transparent. Anpassbar: Papier- und Linienfarbe, Linienstärke, Kästchengröße, Rand links/rechts/beide, Seitenränder, A4/A5, hoch/quer.

### Export
- **PDF**: Vektor-PDF, alle/aktuelle/ausgewählte Seiten (`1-3, 5`), A4/A5, hoch/quer, Dateiname.
- **PNG**: 150/300/600 dpi, mit Papier, weiß oder transparent, ganze Seite, auf die Schrift zugeschnitten oder markierter Bereich; mehrere Seiten als ZIP.
- **JPG** mit Qualitätsregler.
- **In Goodnotes öffnen**: ganzes Dokument, aktuelle Seite (PDF oder Bild), nur Handschrift transparent, ausgewählter Bereich – über das Teilen-Menü (Web Share) oder als Download.
- **Als Bild kopieren** (Zwischenablage), auch transparent.

### Bedienung
Layouts: ab 1280 px Text | Blatt | Einstellungen nebeneinander; ab 900 px (iPad quer) Text/Einstellungen links, Blatt rechts; darunter (iPad hoch) Umschalter „Text“/„Vorschau“ und eine Einstellungs-Schublade.

## Grenzen

- Goodnotes übernimmt PDF-Seiten bzw. Bilder. Die Handschrift ist dort **kein bearbeitbarer Goodnotes-Stiftstrich**; man kann darauf weiterschreiben, Bilder verschieben und skalieren.
- Web Share mit Dateien gibt es in Safari auf iPad/iPhone (und Chrome auf Android/Windows). Firefox und manche Desktop-Browser können nicht teilen; dann wird heruntergeladen.
- Bilder in die Zwischenablage kopieren: Safari ab 13.1, Chrome/Edge; Firefox erst in neueren Versionen.
- Griechische Buchstaben und viele Sonderzeichen gibt es nur in wenigen Schriften; sie werden aus der Schülerhandschrift ergänzt oder als Strich gezeichnet.
- Sehr große PNGs (600 dpi) werden in Streifen kodiert, damit iPads nicht an das Canvas-Limit stoßen; JPG wird oberhalb davon in der Auflösung reduziert.
- Nanum Pen Script und die Edu-Schriften wurden nicht aufgenommen, weil ihnen ä/ö/ü/ß fehlen.

## Technik

- React 19, TypeScript, Vite
- **HarfBuzz (WebAssembly)** für Text-Shaping (Kerning, kontextuelle Alternativen, Stilsets, Gewichtsachse).
- **Ein Layout für alles**: `src/engine/layout.ts` berechnet jede Glyphe als Matrix in pt. Vorschau (`src/render/canvas.ts`), Vektor-PDF (`src/render/pdf.ts`, pdf-lib) und Bild-Export (`src/export/raster.ts`) zeichnen exakt dieselben Daten.
- Formelsatz: `src/math/tex.ts` (TeX-Teilmenge) und `src/math/layout.ts` (Boxen-Layout, handschriftliche Symbole).
- Einfügen: `src/engine/paste.ts` (HTML → Markdown/TeX, MathML → TeX).
- Eigene Handschrift: perfect-freehand für Strichkonturen.

## Schriften und Lizenzen

Lizenztexte liegen in `public/fonts/licenses/` und sind in der App unter „Lizenzen“ aufgelistet.

| Name in der App | Schrift | Lizenz |
| --- | --- | --- |
| Schülerhandschrift | Mynerve – Carolina Short | OFL 1.1 |
| Schulschrift | Playwrite DE VA – TypeTogether | OFL 1.1 |
| Ausgangsschrift | Playwrite DE SAS – TypeTogether | OFL 1.1 |
| Grundschrift | Playwrite DE Grund – TypeTogether | OFL 1.1 |
| Alltagsschrift | Caveat – Impallari Type | OFL 1.1 |
| Schulheft | Schoolbell – Font Diner | Apache 2.0 |
| Saubere Druckschrift | Handlee – Joe Prince | OFL 1.1 |
| Druckschrift | Patrick Hand – Patrick Wagesreiter | OFL 1.1 |
| Schwungvoll | Kalam – Indian Type Foundry | OFL 1.1 |
| Rund | Indie Flower – Kimberly Geswein | OFL 1.1 |
| Kindlich rund | Coming Soon – Open Window | Apache 2.0 |
| Groß und locker | Gloria Hallelujah – Kimberly Geswein | OFL 1.1 |
| Filzstift | Gochi Hand – HT Fonts | OFL 1.1 |
| Technische Druckschrift | Architects Daughter – Kimberly Geswein | OFL 1.1 |
| Schmal | Shadows Into Light Two – Kimberly Geswein | OFL 1.1 |
| Mitschrift | Shadows Into Light – Kimberly Geswein | OFL 1.1 |
| Eilig geneigt | Nothing You Could Do – Kimberly Geswein | OFL 1.1 |
| Klein und eng | Just Another Hand – Astigmatic | Apache 2.0 |
| Winzig | Sue Ellen Francisco – Kimberly Geswein | OFL 1.1 |
| Schmale Druckschrift | Neucha – Jovanny Lemonad | OFL 1.1 |
| Krakelig | Reenie Beanie – James Grieshaber | OFL 1.1 |
| Kräftig unordentlich | Covered By Your Grace – Kimberly Geswein | OFL 1.1 |
| Hastig | Zeyada – Kimberly Geswein | OFL 1.1 |
| Gedrängt | Loved by the King – Kimberly Geswein | OFL 1.1 |
| Feiner Strich | Waiting for the Sunrise – Kimberly Geswein | OFL 1.1 |
| Leicht und luftig | Annie Use Your Telescope – Kimberly Geswein | OFL 1.1 |
| Locker verbunden | Cedarville Cursive – Kimberly Geswein | OFL 1.1 |
| Geneigte Schreibschrift | La Belle Aurore – Kimberly Geswein | OFL 1.1 |
| Schwungschrift | Homemade Apple – Font Diner | Apache 2.0 |
