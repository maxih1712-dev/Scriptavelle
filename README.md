# Schreibblatt

Getippten Text in natürlich aussehende Handschrift auf A4-Heftpapier verwandeln und als echte, mehrseitige PDF speichern. Ohne Anmeldung, ohne Wasserzeichen, ohne Seitenlimit. Alles läuft lokal im Browser.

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

Der Ordner `dist/` ist eine rein statische Website (relative Pfade). Er kann auf jedem statischen Hosting liegen, z. B. in einem Unterordner, und braucht keine API-Schlüssel.

## Bedienung

- **Text**: Beim ersten Öffnen steht eine Beispielaufgabe da. Einmal einfügen ersetzt sie vollständig. Danach werden Text und Einstellungen automatisch auf dem Gerät gespeichert (localStorage) und beim nächsten Besuch wiederhergestellt.
- **Struktur**: Jede Zeile bleibt eine eigene Zeile, Leerzeilen bleiben erhalten.
  - `# Überschrift` → unterstrichene Überschrift (wird nicht allein ans Seitenende gestellt)
  - `1. Aufgabe`, `2)`, `a)` → nummerierte Aufgabe mit hängendem Einzug
  - `- Punkt`, `• Punkt`, `* Punkt` → Aufzählung
  - Einrückung mit Leerzeichen/Tab → eingerückte Unterpunkte
- **Handschrift**: Acht mitgelieferte Schriften, jede mit demselben Beispielsatz in der Auswahl. Eigene TTF/OTF-Dateien können importiert werden; sie bleiben in IndexedDB auf dem Gerät.
- **Einstellungen**: Schriftgröße, Kuli-Blau/Schwarz, natürliche Variation (0 % = ruhig), „Andere Variante“, liniert/kariert/blanko, Zeilenabstand, roter Heftrand (links/rechts/beide), Wortabstand.
- **PDF herunterladen**: erzeugt sofort eine A4-PDF. Auf dem iPad danach „Öffnen“ bzw. „Teilen / In Dateien sichern“ in der Meldung verwenden.

Layouts: ab 1280 px Breite Text | Blatt | Einstellungen nebeneinander; ab 900 px (iPad quer) Text/Einstellungen links, Blatt rechts; darunter (iPad hoch) Umschalter „Text“/„Vorschau“ und eine Einstellungs-Schublade, die das Blatt sichtbar lässt.

## Technik

- React 19, TypeScript, Vite
- **HarfBuzz (WebAssembly)** für echtes Text-Shaping: Kerning und kontextuelle Alternativen, damit verbundene Schreibschrift korrekt zusammenhängt. Wortbreiten für den Umbruch stammen aus der tatsächlich geladenen Schrift.
- **Ein Layout für alles**: `src/engine/layout.ts` berechnet für jede Glyphe eine Matrix in pt auf der A4-Seite. Die Canvas-Vorschau (`src/render/canvas.ts`) und der PDF-Export (`src/render/pdf.ts`, pdf-lib) zeichnen exakt diese Matrizen. Glyphen werden als Vektorpfade (PDF-Form-XObjects) eingebettet – scharf in jeder Druckgröße, auch mit importierten Schriften.
- **Reproduzierbare Variation**: Zufallswerte werden aus Absatzinhalt, Wortposition und der gewählten Variante abgeleitet. Ein Absatz sieht nach Ansichtswechsel, Neuladen und im Export identisch aus; Änderungen an einem Absatz verändern andere Absätze nicht. Variiert werden ganze Wörter (Grundlinie, Drehung, Größe, Abstand, Tintenton), bei Druckschriften zusätzlich minimal einzelne Buchstaben.
- **Papier**: Grundlinien liegen exakt auf den Papierlinien (liniert und kariert). Letzte Grundlinie bei 281–282 mm, sodass Unterlängen der letzten Zeile vollständig auf dem Blatt bleiben.

## Schriften und Lizenzen

Alle mitgelieferten Schriften stehen unter der SIL Open Font License 1.1; die Lizenztexte liegen in `public/fonts/licenses/`.

| Name in der App | Schrift |
| --- | --- |
| Schulschrift | Playwrite DE VA (TypeTogether) |
| Ausgangsschrift | Playwrite DE SAS (TypeTogether) |
| Alltagsschrift | Caveat (Impallari Type) |
| Druckschrift | Patrick Hand (Patrick Wagesreiter) |
| Grundschrift | Playwrite DE Grund (TypeTogether) |
| Schwungvoll | Kalam Light (Indian Type Foundry) |
| Rund | Indie Flower (Kimberly Geswein) |
| Schmal | Shadows Into Light Two (Kimberly Geswein) |

## Ordner `docs/`

- `referenz-schriftbot/`: Screenshots aus dem Rundgang durch das Referenzprodukt (nur Arbeitsreferenz).
- `tests/`: Screenshots aus den Tests und eine damit erzeugte Beispiel-PDF.
