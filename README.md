# Scriptavelle

**Make it yours. · Your words. Your style.** — ein Produkt von **MHL Interactive**.

Scriptavelle verwandelt getippten Text – auch komplette ChatGPT-Antworten mit Formeln, Funktionsgraphen und Geometrie – in natürlich wirkende Handschrift auf echtem Papier. Ergebnis als Vektor-PDF, PNG (auch transparent), SVG oder direkt an Goodnotes. Funktioniert ohne Konto komplett lokal und offline; mit Konto (eigenes Supabase-Projekt) werden Dokumente, Ordner, Vorlagen, Einstellungen und eigene Handschriften zwischen Geräten synchronisiert – mit Konflikterkennung und Versionsverlauf.

> Hervorgegangen aus „Schreibblatt“ (Git-Tag `schreibblatt-v1`).

## Schnellstart

Voraussetzung: Node.js 20+.

```bash
npm install
npm run dev            # Entwicklung, auch im WLAN (iPad: „Network“-Adresse öffnen)
npm run build          # Typprüfung + Produktions-Build nach dist/
npm run preview        # dist/ lokal ausliefern (Port 4173)
```

Ohne `.env.local` läuft Scriptavelle im **Gastmodus**: alles lokal (IndexedDB), Konto-Seiten sagen ehrlich „kein Konto-Server eingerichtet“. Für Konten und Sync: `.env.example` nach `.env.local` kopieren und ausfüllen – Schritt für Schritt in **[DEPLOYMENT.md](DEPLOYMENT.md)**.

## Tests

```bash
npm test               # Unit- und Integrationstests (Vitest): Engine, Mathe, Grafiken, Bibliothek, Sync-Logik
npm run test:db        # Datenbank: Migration + RLS/RPC-Tests gegen echtes Postgres (PG*-Variablen)
SCRIPTAVELLE_TEST_PG=1 npm test   # zusätzlich: Zwei-Geräte-Sync gegen echtes Postgres
npm run build && npm run test:e2e # End-to-End: Chromium Desktop, Smartphone, WebKit (iPad)
```

Die E2E-Tests brauchen Playwright (`npm i -D playwright && npx playwright install chromium webkit`). Details und aktuelle Ergebnisse: [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Dokumentation

| Datei | Inhalt |
| --- | --- |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | **Design System 1.0 – verbindlich für jede UI-Änderung:** Marke, Farbvariablen, Typografie, Komponenten, Bewegung, Corporate Language, geprüfte Zustände |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Supabase einrichten, Migrationen, Admin, Auth-Mails, Hosting, Sicherheit, Monitoring, benötigte Zugangsdaten |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Erledigt / offen, Entscheidungen, bekannte Probleme, Testergebnisse, nächste Schritte |
| [docs/TESTBERICHT.md](docs/TESTBERICHT.md) | Testergebnisse 2.0, was simuliert ist, manuelle Prüfliste |
| [docs/OWNER.md](docs/OWNER.md) | Owner-Anleitung: Zugang, Rollen, Verwaltung |
| [docs/ACCOUNTS.md](docs/ACCOUNTS.md) | Kontosystem (Benutzername ohne E-Mail, Sicherheit, Einrichtung) |
| `.env.example` | alle Umgebungsvariablen (nur öffentliche Werte) |
| `supabase/migrations/` | Datenbankschema, RLS-Regeln, RPC-Funktionen |
| `src/branding/` | Marke (Name, Slogans, Farben), Logo |

## Projektstruktur

```
src/
  engine/      Handschrift-Engine: Layout, HarfBuzz-Shaping, Variationsmodell, Papier, Textparser
  math/        TeX-Teilmenge und handschriftlicher Formelsatz
  figures/     Funktionsgraphen und Geometrie (```graph / ```geo)
  render/      Canvas-Vorschau, Vektor-PDF, SVG
  export/      PNG/JPG/ZIP, Teilen, Goodnotes
  fonts/       Schriftbibliothek, Import, eigene Handschriften
  handwriting/ Vorlagen-Scan für die eigene Handschrift
  data/        lokale Bibliothek (IndexedDB), Einstellungen, Vorlagen
  backend/     Supabase: Auth, Sync, Fernkonfiguration, Fehlerberichte (optional, lazy geladen)
  pages/       Landingpage, Bibliothek, Editor, Konto, Einstellungen, Admin, Rechtsseiten
  intro/       Eröffnungsanimation (GSAP-Zeitleiste: MHL-Monogramm, Stift schreibt „Scriptavelle“, Slogan)
  pwa/         Service Worker (Vorlage) und Installationslogik
supabase/      Migrationen und Datenbanktests
tests/         Unit-, Sync- und E2E-Tests
```

## Funktionen

### Handschrift
- 42 frei lizenzierte Handschriften mit ä ö ü ß, sortiert nach Kategorien (ordentlich, normal, schnelle Mitschrift, unordentlich, klein & eng, verbunden …), jede mit Beispielsatz in der Auswahl.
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

## Grenzen (ehrlich)

- Goodnotes übernimmt PDF-Seiten bzw. Bilder. Die Handschrift ist dort **kein bearbeitbarer Goodnotes-Stiftstrich**; man kann darauf weiterschreiben, Bilder verschieben und skalieren.
- Web Share mit Dateien gibt es in Safari auf iPad/iPhone (und Chrome auf Android/Windows). Firefox und manche Desktop-Browser können nicht teilen; dann wird heruntergeladen.
- Bilder in die Zwischenablage kopieren: Safari ab 13.1, Chrome/Edge; Firefox erst in neueren Versionen.
- Griechische Buchstaben und viele Sonderzeichen gibt es nur in wenigen Schriften; sie werden aus der Schülerhandschrift ergänzt oder als Strich gezeichnet.
- Sehr große PNGs (600 dpi) werden in Streifen kodiert, damit iPads nicht an das Canvas-Limit stoßen; JPG wird oberhalb davon in der Auflösung reduziert.
- Nanum Pen Script und die Edu-Schriften wurden nicht aufgenommen, weil ihnen ä/ö/ü/ß fehlen.

## Technik

- React 19, TypeScript, Vite; Hash-Routing (läuft auf jedem statischen Hosting, auch offline).
- **HarfBuzz (WebAssembly)** für Text-Shaping (Kerning, kontextuelle Alternativen, Stilsets, Gewichtsachse).
- **Ein Layout für alles**: `src/engine/layout.ts` berechnet jede Glyphe als Matrix in pt. Vorschau, Vektor-PDF (pdf-lib), SVG und Bild-Export zeichnen exakt dieselben Daten; gleicher Seed → identisches Blatt.
- Local-first: IndexedDB mit Notfallkopie; optionale Synchronisierung über Supabase (Postgres + Row Level Security).
- PWA: Manifest, Icons, Service Worker mit Offline-Editor (`src/pwa/sw-template.js`, erzeugt beim Build).
- Keine Abhängigkeit von Claude oder anderen KI-Diensten zur Laufzeit.

## Schriften und Lizenzen

Lizenztexte liegen in `public/fonts/licenses/` und sind in der App unter „Lizenzen“ aufgelistet.

| Name in der App | Schrift | Lizenz |
| --- | --- | --- |
| Schülerhandschrift | Mynerve – Carolina Short | SIL Open Font License 1.1 |
| Schulschrift | Playwrite DE VA – TypeTogether | SIL Open Font License 1.1 |
| Ausgangsschrift | Playwrite DE SAS – TypeTogether | SIL Open Font License 1.1 |
| Grundschrift | Playwrite DE Grund – TypeTogether | SIL Open Font License 1.1 |
| Alltagsschrift | Caveat – Impallari Type | SIL Open Font License 1.1 |
| Schulheft | Schoolbell – Font Diner | Apache License 2.0 |
| Saubere Druckschrift | Handlee – Joe Prince | SIL Open Font License 1.1 |
| Druckschrift | Patrick Hand – Patrick Wagesreiter | SIL Open Font License 1.1 |
| Schwungvoll | Kalam – Indian Type Foundry | SIL Open Font License 1.1 |
| Rund | Indie Flower – Kimberly Geswein | SIL Open Font License 1.1 |
| Kindlich rund | Coming Soon – Open Window | Apache License 2.0 |
| Groß und locker | Gloria Hallelujah – Kimberly Geswein | SIL Open Font License 1.1 |
| Filzstift | Gochi Hand – HT Fonts | SIL Open Font License 1.1 |
| Technische Druckschrift | Architects Daughter – Kimberly Geswein | SIL Open Font License 1.1 |
| Schmal | Shadows Into Light Two – Kimberly Geswein | SIL Open Font License 1.1 |
| Mitschrift | Shadows Into Light – Kimberly Geswein | SIL Open Font License 1.1 |
| Eilig geneigt | Nothing You Could Do – Kimberly Geswein | SIL Open Font License 1.1 |
| Klein und eng | Just Another Hand – Astigmatic | Apache License 2.0 |
| Winzig | Sue Ellen Francisco – Kimberly Geswein | SIL Open Font License 1.1 |
| Schmale Druckschrift | Neucha – Jovanny Lemonad | SIL Open Font License 1.1 |
| Krakelig | Reenie Beanie – James Grieshaber | SIL Open Font License 1.1 |
| Kräftig unordentlich | Covered By Your Grace – Kimberly Geswein | SIL Open Font License 1.1 |
| Hastig | Zeyada – Kimberly Geswein | SIL Open Font License 1.1 |
| Gedrängt | Loved by the King – Kimberly Geswein | SIL Open Font License 1.1 |
| Feiner Strich | Waiting for the Sunrise – Kimberly Geswein | SIL Open Font License 1.1 |
| Leicht und luftig | Annie Use Your Telescope – Kimberly Geswein | SIL Open Font License 1.1 |
| Locker verbunden | Cedarville Cursive – Kimberly Geswein | SIL Open Font License 1.1 |
| Geneigte Schreibschrift | La Belle Aurore – Kimberly Geswein | SIL Open Font License 1.1 |
| Natürliche Notizen | Playpen Sans – TypeTogether | SIL Open Font License 1.1 |
| Pencil-Notizen | Shantell Sans – Shantell Martin, Arrow Type | SIL Open Font License 1.1 |
| Leicht kursiv | Grape Nuts – Sarah Cadigan-Fried | SIL Open Font License 1.1 |
| Füllerschrift | Marck Script – Denis Masharov | SIL Open Font License 1.1 |
| Feine Schreibschrift | Dawning of a New Day – Kimberly Geswein | SIL Open Font License 1.1 |
| Notizblock | Just Me Again Down Here – Kimberly Geswein | SIL Open Font License 1.1 |
| Marker-Notizen | Delicious Handrawn – Agung Rohmat | SIL Open Font License 1.1 |
| Groß und natürlich | Over the Rainbow – Kimberly Geswein | SIL Open Font License 1.1 |
| Luftig | The Girl Next Door – Kimberly Geswein | SIL Open Font License 1.1 |
| Pinselstift | Caveat Brush – Impallari Type | SIL Open Font License 1.1 |
| Marker (Großbuchstaben) | Permanent Marker – Font Diner | Apache License 2.0 |
| Wilder Marker | Rock Salt – Font Diner | Apache License 2.0 |
| Verspielt | Swanky and Moo Moo – Kimberly Geswein | SIL Open Font License 1.1 |
| Schwungschrift | Homemade Apple – Font Diner | Apache License 2.0 |

## Marke

„Scriptavelle“ und „MHL Interactive“ sind in `src/branding/brand.ts` zentral konfiguriert. Die Eröffnungsanimation (ab 2.0) enthält keine Schulbezüge mehr: MHL-Monogramm → ein Stift schreibt die Wortmarke „Scriptavelle“ (Instrument Serif, SIL OFL, als Pfade in `src/intro/introWord.ts`) → „Your words. / Your style.“ Vollständig ca. 7,9 s beim ersten Besuch, danach ca. 3,5 s; Modi Automatisch / Vollständig / Kurz / Aus und „Erneut abspielen“ in den Einstellungen; der Owner legt den Standard für Nutzer ohne eigene Wahl fest.
