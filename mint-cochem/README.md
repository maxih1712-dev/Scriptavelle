# MINT-Cochem Gruppe – Website

Website der MINT-Cochem Gruppe mit ihren beiden Marken **MHL-Foundation Inc.** (Höhenballon, in Entwicklung) und **MHL-Interactive** (Scriptavelle).
Eigenständiger Bereich im Scriptavelle-Repository, unabhängig von der Scriptavelle-App.

![Titelansicht](docs/screenshots/titelansicht-desktop.jpg)

## Starten

```bash
cd mint-cochem
npm install
npm run dev        # Entwicklung: http://localhost:5300
npm start          # Produktions-Build + Vorschau: http://localhost:4300
```

| Befehl | Zweck |
| --- | --- |
| `npm run build` | Typprüfung und statischer Build nach `dist/` (reines HTML/CSS/JS, auf jedem Webspace lauffähig) |
| `npm test` | baut, startet die Vorschau und prüft den ganzen Pfad (Intro, Überspringen, Navigation, Direktlink, reduzierte Bewegung, Mobilmenü) |
| `npm run shots` | Screenshots aller Abschnitte auf Desktop, iPad quer/hoch und Smartphone (`BASE=… OUT=…`) |
| `node tests/intro-frames.mjs` | Einzelbilder des Intros zu festen Zeitpunkten und Bildraten-Messung (`BASE=… OUT=… TIMES=…`) |
| `npm run images` | Bilder aus `media/originals/` neu erzeugen (`npm run images -- ballon-start` für ein einzelnes) |

Playwright wird für die Tests nicht mitinstalliert; die Skripte nutzen eine global vorhandene Installation.

## Aufbau

```
index.html                 Hülle; Kopf und Inhalt werden beim Entwickeln/Bauen eingesetzt (vite.config.ts)
src/data/site.ts           alle Texte, Marken, Projekte, Navigation – hier wird redigiert
src/data/photos.json       zentrale Bildliste: Datei, Alt-Text, Bildunterschrift, Urheber, Lizenz, Ausschnitt, Fokuspunkte
src/site/render.ts         erzeugt das statische HTML aus den Daten
src/site/paper.ts          Maße des echten Scriptavelle-Blatts (Linienabstand, Rand) für den Papier-Abschnitt
src/styles/main.css        gesamtes Design
src/main.ts                Kopfzeile, Mobilmenü, aktiver Navigationspunkt, Intro-Steuerung
src/intro/                 austauschbares Intro (siehe CLAUDE_INTRO_PROMPT.md)
scripts/build_images.py    Schwarz-Weiß-Umsetzung, Ausschnitte, WebP-Größen, Manifest
media/originals/           unveränderte Ausgangsbilder
brand-source/              Original-Markenunterlagen (PDF, JPEG)
public/brand/              aufbereitete Markenassets (siehe unten)
tests/                     e2e.mjs, screenshots.mjs, intro-frames.mjs
```

Eine weitere Marke entsteht durch einen Eintrag in `brands` in `src/data/site.ts`: Navigation, Markenübersicht und Footer übernehmen sie automatisch; ohne eigenes `layout` erhält sie einen schlichten Abschnitt.

## Markenassets (`public/brand/`)

Alle Logos wurden aus dem Markenhandbuch (`brand-source/MINT-Cochem_Logo.pdf`, enthält nur Rasterbilder) vektorisiert und gegen das Original geprüft; eng auf das Motiv beschnitten, ohne Hintergrund und ohne Beschriftung.

| Datei | Verwendung |
| --- | --- |
| `mint-logo.svg` | Hauptlogo auf hellem Grund |
| `mint-logo-nacht.svg` | Hauptlogo „Auf Dunkel“ (direkt aus dem dunklen Feld des Handbuchs) – Titelansicht und Intro |
| `mint-signatur.svg` / `mint-signatur-nacht.svg` | waagerechte Signatur „MINT \| COCHEM GRUPPE“ – Kopfzeile, Abschluss, Footer |
| `mint-icon.svg`, `mint-zeichen.svg` | Punkt-Icon (Favicon, App-Icon) bzw. die vier Zeichen allein |
| `mhl-foundation-logo*.svg` | MHL-Foundation Inc. (aus dem gelieferten Foto vektorisiert) |
| `scriptavelle-logo*.svg` | Scriptavelle by MHL Interactive (aus den Vektor-PDFs) |
| `png/` | Rastervarianten für Präsentationen, Social Media, Touch-Icons |

Regeln aus dem Handbuch: Schutzraum mindestens zwei Punktbreiten; vollständige Wortmarke erst ab 100 px Breite, darunter das Punkt-Icon. Farben: Tinte `#15140F`, Knochen `#ECE7DE`, Glut `#B8452A` (sparsam: aktiver Navigationspunkt, Status), Stein `#D9D3C7`. Schriften: Syne ExtraBold (Titel), IBM Plex Mono (Text) – beide unter SIL OFL in `public/fonts/`.

## Texte: Haltung

Die Seite spricht wenig und erfindet nichts. Was fehlt, fehlt mit Absicht („Über Starttermin, Nutzlast und Ziel sprechen wir, wenn der Ballon zurück ist.“). Keine Messwerte, Termine, Teamgrößen, Partner oder Kunden, solange sie nicht bestätigt sind – erfundene Größe wirkt sofort unecht. Neue Angaben in `src/data/site.ts` eintragen; der Abschnitt „Stand der Dinge“ der Foundation liest sie aus `facts`.

## Bilder austauschen

1. Neues Original nach `media/originals/` legen.
2. Eintrag in `src/data/photos.json` anpassen: `file`, `alt`, `caption`, `credit`, `license` (eigene Fotos: `"eigenes Material"` – dann entfällt der Fotonachweis), optional `crop` `[x, y, b, h]` als Anteile, `focus` je Ausrichtung, `bw` (Kanalmischung für Schwarz-Weiß; fehlt `color: true`, wird umgesetzt).
3. `npm run images -- <id>` ausführen. Fokuspunkte (`focus.landscape`, `focus.portrait`) steuern den Ausschnitt auf Desktop/iPad quer bzw. iPad hoch/Smartphone.

Wird `titel-ballon` ersetzt, müssen `balloon.cx`, `balloon.cy` (Mittelpunkt, Anteile) und `balloon.r` (Radius, Anteil der Bildbreite) neu gemessen werden – davon hängt der Match-Cut im Intro ab.

### Fremdbilder und Lizenzen

| Bild | Urheber | Lizenz | Quelle |
| --- | --- | --- | --- |
| Titelbild: Radiosonden-Start, Paranal (Chile) | ESO/G. Gillet | CC BY 4.0 | eso.org/public/images/img_4773-potw |
| Ballonkante (Intro), Ballon vor dem Loslassen | Indiana University South Bend (Photouploadforscience) | CC BY 4.0 | Wikimedia Commons, „2024-07-02 Weather Balloon Launch 025“ |
| Ballon mit Sonde, Silhouetten | Indiana University South Bend (Photouploadforscience) | CC BY 4.0 | Wikimedia Commons, „2024-07-02 Weather Balloon Launch 027“ |
| Reichsburg Cochem im Nebel | Mmpabst | CC BY-SA 4.0 | Wikimedia Commons, „Reichsburg cochem im nebel.jpg“ |

Alle Fremdbilder sind in Schwarz-Weiß umgesetzt und im Tonwert angepasst, teils beschnitten; das steht im Bildnachweis im Footer (wird automatisch aus `photos.json` erzeugt). Die bearbeitete Fassung des Cochem-Bilds steht ebenfalls unter CC BY-SA 4.0. Die Scriptavelle-Blätter sind echte, unveränderte Exporte (eigenes Material).

## Wo eigene Fotos am meisten bringen

1. **Foundation-Opener** (`intro-sonde`): ein eigenes Bild vom Ballon oder der Nutzlast im Bau – im Moment trägt ein fremder Start die ganze Marke.
2. **Titelbild und Intro** (`titel-ballon`, `intro-kante`): eigene Aufnahme der Ballonhülle in Gegenlicht oder Dämmerung; dann ist die erste Sekunde der Seite wirklich die eigene.
3. **Breites Foundation-Bild** (`ballon-start`): Werkstatt, Hände, Material – Details ohne Gesichter wirken geheimnisvoller als Gruppenbilder.
4. **Abschluss** (`cochem-nebel`): eigenes Bild aus Cochem, idealerweise mit Nebel über der Mosel.

## Offene Fragen

- **Impressum und Datenschutzerklärung** fehlen. Für eine geschäftsmäßige Website in Deutschland sind beide Pflicht (Anbieter, Anschrift, Kontakt). Bitte Angaben liefern; die Seite bekommt dann zwei schlichte Unterseiten im Footer.
- **Rechtsform:** „Inc.“ bezeichnet eine US-Kapitalgesellschaft. Ist die MHL-Foundation Inc. als solche eingetragen? Falls nicht, sollte der Zusatz rechtlich geprüft werden.
- **Gruppe:** Gründung, Sitz (Anschrift), Personen, Partner, Förderung – bewusst noch nicht genannt, bis bestätigt.
- **Wettbewerb:** Der Bezug zu Jugend forscht steht auf Wunsch nicht mehr auf der Seite.
- **Höhenballon:** Ist die Stratosphäre als Ziel bestätigt? Starttermin, Nutzlast, Messziele, Flughöhe und Ergebnisse werden erst nach Bestätigung ergänzt (`facts` in `src/data/site.ts`). Ein Projekt-Codename könnte die Marke weiter schärfen.
- **MHL-Interactive:** Gibt es ein eigenes Logo der Marke? Bisher steht dort das Scriptavelle-Logo („by MHL Interactive“).
- **MINT:** Die Bedeutung des Kürzels wird nicht ausgeschrieben; falls gewünscht, in den Grundsätzen ergänzen.
- **Eigene Fotos:** siehe oben.
