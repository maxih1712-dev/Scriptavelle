# Scriptavelle 2.3.0 „The Ink Update“ – Abschlussbericht Release-Kandidat

Stand: 13.12.2026 · Branch `claude/scriptavelle-v2` · Live (`main`) unverändert 2.2.2 (`7ce4ec9`)
Wiederherstellungspunkt: Branch `claude/sicherung-v2.2.2` = `7ce4ec9`

> Nichts davon ist veröffentlicht. Kein Merge oder Push auf `main`, keine Live-Migration, kein
> Produktiv-Deployment ohne ausdrückliche Freigabe. Keine neuen Dienste, keine Serveränderung, keine KI-Anfragen.

---

## 1 · Fertige Funktionen

| Bereich | Inhalt | Commit |
|---|---|---|
| P0 Profilring (§05) | Ring in der angemeldeten öffentlichen Ansicht war oval (Knopf 36 × 44, weil die Flex-Leiste ihn auf die Höhe des Nachbarknopfs streckte). Jetzt 36 × 36 auf Desktop, iPad hoch/quer und iPhone, mit Initialen und mit Foto. Regressionstest im Konto-E2E. | `ea46702` |
| Startseite (§06/07/17) | Nur die fünf erlaubten Stellen, siehe Abschnitt 2. | `ea46702`, `8d7c029` |
| Radierer-Demo (§08/09) | Im iPad-Rahmen von „Gemacht fürs iPad“: Ruhezustand wie bisher, Aktion „Radierer ausprobieren“ lädt die Demo erst bei Bedarf (5 kB). Papier bleibt, Striche verschwinden; Rückgängig, Zurücksetzen, Tastatur-Alternative „Ein Wort radieren“. Bei Fehlern bleibt die alte Vorschau. | `8d7c029` |
| Goodnotes-Seitenauswahl (§10) | Alle / Aktuelle Seite / Seiten auswählen („1–3, 5“), Prüfung am Feld, Papier „Wie im Blatt / Weiß / Ohne Linien“, Fortschritt und Abbrechen, Dateiname mit Seiten. | `6e0261c` |
| Smart Paste (§11) | Chemie-Tabelle war bereits korrekt. Behoben: Komma nach Formel, einzelne Formeln (NH₃), Fußnoten-Sternchen. „Text bereinigen“ mit einzeln wählbaren Chat-Floskeln, Vorschau, Rückgängig. | `6e0261c` |
| Schnellstart (§12) | „Text einfügen“ → Vorschau (Titel, Fach, Handschrift, Papier, Seiten) → „Für Goodnotes teilen“ / „PDF speichern“ / „Im Editor bearbeiten“. Genau ein Dokument, „Abbrechen“ hinterlässt nichts. | `77eaff4` |
| Dokumentnamen (§13) | Überschrift oder erster Satz, ohne Aufgabenpräfixe und Chat-Einleitungen, mit Fach („Biologie – Zellatmung“), max. 60 Zeichen. Alte und manuelle Titel bleiben. | `77eaff4` |
| Fachvorgaben (§14) | „Als Vorgabe für „Fach“ speichern“ (Handschrift, Papier, Größe, Tinte, Abstände, Stil, Ränder, bevorzugter Export). Kompatibel mit älteren Versionen. | `77eaff4` |
| Konto-Hinweis (§15) | Nach der ersten eigenen Handschrift, nur ohne Konto, einmal je Gerät. | `77eaff4` |
| Update-Vorstellung (§16) | Nur für bestehende Nutzer, an der Stelle der Empfehlung, „Ausprobieren“ öffnet die Seitenauswahl. Erneut über Einstellungen. | `77eaff4` |
| Abnahme (§18–21/24) | Testdateien, Viewports, Leistung, Versionswechsel, Version 2.3.0, CHANGELOG, dieser Bericht. Zwei Fehler behoben (siehe 1.1). | dieser Commit |

### 1.1 Konkret behobene Fehler

- Profilring oval in der angemeldeten Startseite (P0).
- Smart Paste: „, x²“ – Komma wurde Teil der nächsten Formel; NH₃/CH₄ allein nicht als Formel erkannt; „* Quelle …“ wurde Aufzählung, Sternchen ging verloren.
- Abnahme: Konto-Hinweis einzeilig abgeschnitten → umbricht jetzt.
- Abnahme: Schnellstart zeigte „Liniert 8 mm“, obwohl die Fachvorgabe kariert war (Bezeichnung las nur den Vorlagennamen). Die Datei war richtig, nur die Angabe falsch. Neuer Unit-Test.

## 2 · Die fünf erlaubten Stellen der Startseite

Keine neuen Abschnitte, Navigationspunkte, Banner, Pop-ups, keine globalen Layout- oder Schriftänderungen. Code-Diff der Startseite: nur `src/pages/Landing.tsx`, Ring-CSS in `platform.css`, Demo als neue, nachgeladene Komponente.

| # | Stelle | Vorher | Nachher |
|---|---|---|---|
| 1 | Profilring | 36 × 44, oval | 36 × 36, rund |
| 2 | Letzter Satz im Hero | „Fertig für Goodnotes.“ | „In Goodnotes kannst du einzelne Buchstaben radieren.“ |
| 3 | Karte „Export für Goodnotes“ | „PDF mit Vektorschrift, mit oder ohne Papier, PNG …“ | „Mit Scriptavelle Ink kannst du in Goodnotes einzelne Buchstaben radieren. PDF, PNG und SVG stehen ebenfalls zur Auswahl.“ |
| 4 | „Gemacht fürs iPad“ | Schritt 3 „… im Teilen-Menü Goodnotes wählen. Fertig.“ | Schritt 3 nennt „Radierbar“; Aktion „Radierer ausprobieren“ im vorhandenen iPad-Rahmen |
| 5 | FAQ / veraltete Exportaussagen | FAQ beschrieb PDF; „als PDF teilen“ | FAQ-Antwort aktualisiert, Frage „Kann ich die Handschrift in Goodnotes radieren?“, „Öffnen, tippen, teilen“, Meta-Beschreibung |

Vorher/Nachher-Bilder: `docs/screenshots/2.3/landing-*-vorher.png` / `-nachher.png` (Desktop, iPad hoch und quer, Smartphone, Funktionen, FAQ, iPad-Abschnitt), Profilring: `profilring-vorher-nachher.png`, `profilring-ipad-*.png`, Demo: `radierer-demo-aktiv.png`, `radierer-demo-radiert.png`.

## 3 · Tests und Ergebnisse (Browserprüfungen)

| Prüfung | Ergebnis |
|---|---|
| `tsc -b` | fehlerfrei |
| `oxlint` | 0 Fehler (nur bestehende Stil-Warnungen) |
| Unit (`vitest`) | 261 bestanden, 11 übersprungen (25 Dateien), neu u. a. `goodnotesPages`, `smartPaste`, `smartPasteHtml`, `autoTitle`, `updateIntro`, `paperLabel` |
| End-to-End (`npm run test:e2e`) | 63 von 63 bestanden |
| Konto-E2E mit lokalem Backend (`npm run test:e2e:account`) | 39 von 39 bestanden (inkl. Profilring rund, Gastdaten, Sync, geteiltes iPad) |
| Viewports (WebKit, touch): 768 × 1024, 810 × 1080, 820 × 1180, 834 × 1194, 1024 × 1366, jeweils hoch und quer | Startseite, Übersicht, Editor: kein waagrechtes Überlaufen; Schnellstart und Goodnotes-Dialog vollständig sichtbar, Hauptaktion erreichbar; keine Fehler. Bilder `viewports-768-hoch.png`, `viewports-1194-quer.png`, `landing-viewports.png` |
| Konto-Hinweis (lokales Backend, abgemeldet) | erscheint nach erster eigener Handschrift, „Später“ schließt, beim zweiten Mal kein Hinweis. Bild `konto-hinweis-eigene-handschrift.png` |
| Fachvorgabe | „Als Vorgabe für „Chemie“ speichern“ mit „PDF“ → neues Blatt in Chemie: kariert 5 mm, Schnellstart zeigt „Kariert 5 mm“, Goodnotes-Format „PDF“. Bild `fachvorgabe-dialog.png` |
| Versionswechsel 2.2.2 → 2.3.0 (gleiche Adresse, Service Worker aktiv) | Offline-Dokument bleibt, neues Bundle aktiv, Update-Vorstellung erscheint |
| Schnellstart | 2 Aktionen bis zum Teilen-Dialog mit Zwischenablage-Erlaubnis, 3 ohne; genau 1 Dokument auch bei Doppeltipp |

### 3.1 Die fünf .goodnotes-Testdateien

Über den echten Exportweg erzeugt (Editor → „Für Goodnotes teilen“ → „Radierbare Handschrift“, Chromium) und mit dem unabhängigen Decoder zurückgelesen. Ablage: `docs/goodnotes/2.3/`.

| Datei | Inhalt | Decoder-Befund |
|---|---|---|
| `Ink-Test.goodnotes` | „Hallo“, Ä Ö Ü ö ß, mm nn ll tt rr | 1 Seite, 104 Striche, Umlautpunkte als eigene kurze Striche, liniert mit Rand |
| `Mathe-Test.goodnotes` | Karo 5 mm, Rand rechts, Brüche, Potenzen, Wurzeln | 1 Seite, 79 Striche, Bruchstriche und Wurzelzeichen vorhanden |
| `Tabelle-Test.goodnotes` | Chemietabelle aus §11 | 1 Seite, 527 Striche, Kopf fett, Tiefstellungen H₂S/CO₂/NH₃; gleiche Aufteilung wie Vorschau und PDF (`docs/screenshots/2.3/tabelle-vorschau-pdf-goodnotes.png`) |
| `Mehrseitig-Test - Seiten 2, 4.goodnotes` | Seiten 2 und 4 von 5 | 2 Seiten in Reihenfolge 2, 4 (Seitenzahlen „2“, „4“ auf dem Papier) |
| `Einzelseite-Test - Seite 3.goodnotes` | nur Seite 3 | 1 Seite, Seitenzahl „3“ |

Alle Dateien: Seitenvorlage 1091,34 × 1543,46 Goodnotes-Einheiten = A5 in pt × 11/6 (Maßstab aus 2.2.2 unverändert), Papier-PDF je Seite als Anhang, Titel im Dokument gesetzt. Übersicht der Rekonstruktion: `docs/goodnotes/2.3/dekodiert-uebersicht.png`.

### 3.2 Leistung (Chromium im Container, kein iPad)

Dokument mit Überschriften und 21 Zeilen je Seite.

| Seiten | Vorschau nach Tastendruck | PDF | .goodnotes (alle Seiten) | Dateigröße |
|---|---|---|---|---|
| 1 | 49 ms | 0,8 s | 0,5 s | 173 kB |
| 5 | 70 ms | 1,8 s | 0,8 s | 956 kB |
| 15 | 98 ms | 3,2 s | 1,3 s | 3,2 MB |
| 30 | 111 ms | 4,8 s | 2,1 s | 6,6 MB |

Abbruch bei 22 Seiten: keine verspätete Datei, Wiederholung danach erfolgreich. Beim Start geladene Dateien: 2.2.2 = 230,8 kB gzip, 2.3.0 = 237,8 kB gzip (+7 kB, +3 %; Radierer-Demo, Schnellstart, Text bereinigen und Update-Vorstellung werden nachgeladen).

## 4 · Kurzer Abnahmetest auf einem echten iPad

Ein Gerätetest war in dieser Umgebung nicht möglich. Bitte prüfen (Gerät, iPadOS- und Goodnotes-Version notieren):

1. Angemeldet die öffentliche Seite öffnen: Profilring rund, Kontomenü öffnet. „Radierer ausprobieren“ mit dem Pencil, danach normal weiterscrollen.
2. Chemietabelle in Safari kopieren, in der Übersicht „Text einfügen“, in Split View ansehen, „Für Goodnotes teilen“.
3. In Goodnotes bei „Hallo“ (`Ink-Test.goodnotes`) ein l radieren: zweites l und Linien bleiben. Teilradierer separat.
4. Ein Wort per Lasso verschieben, Dokument schließen, erneut öffnen: Ergebnis gespeichert?
5. `Mehrseitig-Test - Seiten 2, 4.goodnotes` und `Einzelseite-Test - Seite 3.goodnotes` importieren: Maßstab, Reihenfolge, Rand, Karos (`Mathe-Test.goodnotes`) vergleichen.

## 5 · Offen, Einschränkungen, verschoben

- **Gerätetests offen:** alles aus Abschnitt 4, dazu Radierer-Demo mit echtem Finger/Pencil, Split View und Bildschirmtastatur im Schnellstart, Öffnen über das Home-Bildschirm-Icon nach dem Update.
- **Leistungswerte** stammen aus Chromium im Container; ein iPad ist langsamer.
- Das Goodnotes-Format ist nicht offiziell dokumentiert; künftige Goodnotes-Versionen könnten es ändern.
- **Verschoben (P3):** native Ausschnitte („Ausgewählter Bereich“ bleibt Bild), Stundenplan, weitere Schriftbild-Verbesserungen, integrierte KI (Vorbereitung bleibt unverändert).

## 6 · Stand und Einschätzung

- Branch `claude/scriptavelle-v2`, Commits `ea46702`, `8d7c029`, `6e0261c`, `77eaff4` und der Abnahme-Commit mit diesem Bericht.
- Wiederherstellung: `claude/sicherung-v2.2.2` (= `7ce4ec9`) bzw. vorherigen Netlify-Deploy wiederherstellen.
- **Einschätzung:** Aus Browsersicht veröffentlichungsreif. Empfohlen vor dem Merge: Abschnitt 4 auf einem echten iPad (vor allem Punkt 3 und 5). Die Veröffentlichung erfolgt nur nach ausdrücklicher Freigabe.
