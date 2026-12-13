# Radierbare Handschrift (.goodnotes) – Testdatei und Prüfstand

Stand 13.12.2026 · ab Version 2.2.0

**iPad-Test durch den Owner am 13.12.2026: funktioniert** (Goodnotes-Version nicht notiert).

## Dateien

| Datei | Inhalt |
| --- | --- |
| `Radierer-Test.goodnotes` | Mit unserem Exporter über die echte App erzeugt: neues Blatt, Text „Hallo“, Standardpapier liniert (8 mm, Korrekturrand), Goodnotes-Menü → „Radierbare Handschrift (.goodnotes)“. 9 KB, 1 Seite, 8 Stiftstriche. |
| `Radierer-Test-rekonstruiert.png` | Unabhängig dekodiert: Papier aus dem PDF-Anhang gerendert, Striche aus dem Notizstrom darübergezeichnet. |
| `Radierer-Test-Simulation-ohne-zweites-l.png` | Oben: Original. Unten: dieselbe Datei ohne den Strich des zweiten „l“ – erstes „l“, übrige Buchstaben und Linien bleiben. Simulation auf Datenebene, kein Goodnotes-Test. |
| `Exportmenue.png` | Das Goodnotes-Menü mit der neuen Option. |

## Aufbau der Datei

ZIP mit `schema.pb` (24), `index.notes.pb`, `index.attachments.pb`, `index.events.pb` (Dokument, Anhang, Vorlage, Seite),
`notes/<ID>` (Stiftstriche), `attachments/<ID>` (Papier als PDF in exakter Seitengröße), `thumbnail.jpg`.
Jeder Strich: Kugelschreiber-Typ 2, eine Breite, Punktfolge (TPL `vuA(v)A(S(uu))A(S(uuuu))vA(f)` in einem Apple-LZ4-Rahmen),
Farbe als RGBA. Die Papierlinien sind Teil des PDF-Hintergrunds und keine Striche.

Maßstab (ab 2.2.2): Goodnotes misst die Seite (Vorlage, Feld 8) und alle Strichkoordinaten und -breiten in 132 Einheiten
pro Zoll, das Papier-PDF dagegen in pt (72 pro Zoll) und streckt es auf die Seite. Faktor 11/6 (`GN_UNITS_PER_PT`),
nachgemessen an echten Goodnotes-Dateien (PDF 455,04 × 588,45 pt, Seite 834,24 × 1078,82). Bis 2.2.1 standen beide in pt,
dadurch erschien das Papier in Goodnotes 1,83-fach vergrößert.

Code: `src/export/gnInk.ts` (Striche aus dem Layout), `src/export/gnNative.ts` (Datei), `src/export/goodnotes.ts`
(`buildGnNative`), Option in `src/components/ExportDialogs.tsx`. Tests: `tests/unit/goodnotesNative.test.ts`
mit eigenem Leser `tests/support/gnDecode.ts`; e2e in `tests/e2e/run.mjs`.

## Herkunft des Formatwissens

Goodnotes veröffentlicht das Format nicht. Aufbau und Feldnummern folgen dem beobachteten Schema 24 aus
[natural-ink](https://github.com/LambertAlpha/natural-ink) (`docs/goodnotes-format.md`, `src/natural_ink/goodnotes.py`),
eigene Umsetzung in TypeScript. Laut dessen Doku hat der Autor eine so erzeugte Datei in Goodnotes importiert, radiert,
mit dem Lasso verschoben und gespeichert/wieder geöffnet; Goodnotes-Version und Plattform sind dort nicht festgehalten,
Teil-Radieren und Umfärben gelten dort als ungeprüft. Gegengelesen mit den echten Beispieldateien des unabhängigen
Parsers [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes) (nur gelesen, kein fremder Code ausgeführt).

natural-ink – MIT License, Copyright (c) 2026 LambertAlpha:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
> rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
> persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice
> and this permission notice shall be included in all copies or substantial portions of the Software.
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
