# Radierbare Handschrift (.goodnotes) – Testdatei und Prüfstand

Stand 13.12.2026 · Branch `claude/scriptavelle-v2` · nicht auf `main`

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
