# Changelog

## 2.3.0 „The Ink Update“ – veröffentlicht am 14.12.2026 (`main` = `08d1cb2`)

Vom Owner am 14.12.2026 freigegeben. Sicherung der Vorversion 2.2.2: Branch `claude/sicherung-v2.2.2` = `7ce4ec9`.
Gerätetest auf einem echten iPad steht noch aus (Prüfliste in `docs/RELEASE_2.3_BERICHT.md`). Die radierbaren Stiftstriche in der .goodnotes-Datei („Scriptavelle Ink“) gibt es seit 2.2;
neu in 2.3 sind Seitenauswahl, Papieroptionen und die übrigen Punkte unten.

### Goodnotes
- Seitenauswahl für die radierbare Datei: „Alle Seiten“, „Aktuelle Seite“ oder „Seiten auswählen“ (z. B. „1–3, 5“) mit
  Meldung direkt am Feld (leer, ungültig, nicht vorhanden, doppelt). Dateiname nennt die Seiten („Titel - Seiten 2, 4“).
- Papier nur für den Export: „Wie im Blatt“, „Weiß“ oder „Ohne Linien“.
- Fortschritt „Seite x von y“ mit „Abbrechen“; nach dem Abbruch kommt keine verspätete Datei. Schutz vor Doppeltipp.

### Startseite (nur die fünf freigegebenen Stellen)
- Profilring in der angemeldeten Ansicht wieder rund (war 36 × 44 statt 36 × 36).
- Letzter Satz im Hero, Text der Karte „Export für Goodnotes“, Schritt 3 und kleine Radierer-Demo im Abschnitt „Gemacht fürs iPad“,
  FAQ und veraltete Aussagen zum Export („als PDF teilen“).

### Einfügen und Schnellstart
- „Text einfügen“ in der Übersicht zeigt eine Vorschau mit Titel, Fach, Handschrift und Papier; von dort direkt
  „Für Goodnotes teilen“, „PDF speichern“ oder „Im Editor bearbeiten“. Das Dokument entsteht erst mit einer Aktion, genau eines.
- Smart Paste: Komma nach Formeln bleibt Text, einzelne Formeln wie NH₃ werden erkannt, Fußnoten-Sternchen bleiben erhalten.
- „Formatierung optimieren“ heißt jetzt „Text bereinigen“ und schlägt zusätzlich Chat-Einleitungen und Hilfsangebote zum
  Entfernen vor – jede Zeile einzeln wählbar, mit Vorschau und Rückgängig. Alles lokal.

### Komfort
- Automatische Dokumentnamen aus Überschrift oder erstem Satz, mit Fach („Biologie – Zellatmung“). Manuelle Titel bleiben.
- „Als Vorgabe für „Fach“ speichern“ im Editor: neue Blätter im Ordner übernehmen Handschrift, Papier und bevorzugten Export.
- Nach der ersten eigenen Handschrift (ohne Konto) ein einmaliger Hinweis auf das kostenlose Konto, „Später“ wird gemerkt.
- Einmalige Vorstellung „Neu in Scriptavelle 2.3“ für bestehende Nutzer, erneut aufrufbar in den Einstellungen.

### Behoben während der Abnahme
- Konto-Hinweis wurde einzeilig abgeschnitten, jetzt mit Umbruch.
- Papierangabe im Schnellstart nannte die Vorlage („Liniert 8 mm“), auch wenn das Fach kariertes Papier vorgibt.

## 2.2.2 – veröffentlicht am 13.12.2026 (`main` = `7ce4ec9`)

- Radierbare .goodnotes-Datei: Papier und Schrift passen jetzt im Maßstab zusammen. Bisher zeigte Goodnotes das Papier
  um den Faktor 1,83 vergrößert (Karos zu groß, roter Rand außerhalb der Seite), die Schrift wirkte dadurch
  zusammengepresst (Screenshot des Owners, 13.12.). Ursache: Goodnotes misst Seiten und Striche in 132 Einheiten pro Zoll,
  das Papier-PDF in 72 pt pro Zoll. Seitengröße und Striche werden jetzt mit 11/6 umgerechnet, wie in echten
  Goodnotes-Dateien (an vier Beispieldateien nachgemessen).
- Vom Owner am 13.12.2026 auf dem iPad in Goodnotes geprüft (Karo-Test): funktioniert.

## 2.2.1 – veröffentlicht am 13.12.2026 (`main` = `946f309`)

- „Für Goodnotes teilen“ liefert jetzt standardmäßig die radierbare .goodnotes-Datei (ganzes Dokument) statt einer PDF.
  Andere Formate bleiben über den Pfeil wählbar und werden pro Gerät gemerkt; die alte Standardwahl „PDF“ wirkt nicht weiter.
  Im Goodnotes-Fenster steht „Radierbare Handschrift (.goodnotes)“ jetzt an erster Stelle.
- Lange Dokumenttitel überlappen auf dem iPad nicht mehr (siehe unten).

## 2.2.0 – 13.12.2026

### Goodnotes
- Neu im Goodnotes-Menü: „Radierbare Handschrift (.goodnotes)“. Jeder Buchstabe wird als eigene Goodnotes-Stiftstriche
  gespeichert, das Papier (Linien, Karos, Rand) als Seitenhintergrund. Mit dem Apple Pencil lassen sich einzelne
  Buchstaben wegradieren; Linien und übrige Schrift bleiben. Die Datei entsteht lokal auf dem Gerät.
  Selbst gezeichnete Handschrift nutzt die originalen Stiftpunkte.
- Vom Owner am 13.12.2026 auf dem iPad in Goodnotes geprüft (Import, Radieren).
- Hinweis: Das Goodnotes-Dateiformat ist nicht offiziell dokumentiert; künftige Goodnotes-Versionen könnten es ändern.

### Übersicht (Korrektur, Teil von 2.2.1)
- Lange Dokumenttitel in „Zuletzt bearbeitet“ und in der Kartenansicht überlappen auf dem iPad nicht mehr: Titel bleiben
  in ihrer Karte (bis zu zwei Zeilen, dann „…“), Herz und Menü stehen wieder neben dem Datum.

## 2.1.0 – veröffentlicht am 12.12.2026 (`main` = `e778ebc`)

### Start und Übersicht
- Wiederkehrende Nutzer landen direkt in der Übersicht; das Intro läuft nicht in jeder neuen Sitzung erneut.
- Übersicht mit Schnellstart: „Text einfügen“, „Neues Blatt“, „Weiterarbeiten“ – auf dem iPad ohne Scrollen sichtbar.
- Scriptavelle Quick: Einfügen aus der Zwischenablage (auch Tabellen und Formeln) legt genau ein Dokument an.
- Leere Suche mit „Suche löschen“.
- Fachordner: Ordner können ein Schreibprofil für neue Blätter haben (z. B. Mathematik → kariert, schwarzer Stift,
  Mathematical Notes). Vorhandene Dokumente bleiben unverändert.

### iPad, Home-Bildschirm und Offline
- Anleitung „Zum Home-Bildschirm hinzufügen“ an den passenden Stellen, ohne zu drängen.
- Sicherung und Wiederherstellung aller lokalen Inhalte (Dokumente, Ordner, eigene Handschriften, Profile, Vorlagen).
- Offline-Update ohne Datenverlust; nicht ladbare Bereiche zeigen „Neu laden“ statt eines leeren Bildschirms.
- Editor-Leiste: höchstens zwei Zeilen auf Telefonen, Schriftknopf überall sichtbar, Touch-Ziele 44 px.
- Geprüft in Split View und frei skalierten Fenstern (320–1366 px).

### Konto und Synchronisierung
- Registrierung: Benutzername und Passwort zuerst, alles Weitere optional.
- Nach Anmeldung oder Registrierung geht es dorthin zurück, wo man war (z. B. ins offene Dokument).
- Übernahme von Gastinhalten mit Auswahl je Dokument; keine Duplikate bei erneuter Anmeldung.
- Geteilte iPads: Favoriten und Schreibprofile gehören zum jeweiligen Konto.
- Ehrlicher Sync-Status („Auf diesem Gerät gespeichert“, „Synchronisiert“, „Offline“ …).
- Speicherfehler im Editor mit „Erneut versuchen“ und „Text sichern“.

### Goodnotes
- „Für Goodnotes teilen“ direkt im Editor (PDF oder PNG über das Teilen-Menü), vorbereitete Datei wird wiederverwendet.

### Text, Tabellen und Handschrift
- Mehrseitige Tabellen wiederholen die Kopfzeile auf jeder Folgeseite.
- Wortzähler zählt nur sichtbare Wörter (keine Markdown-Zeichen; eine Formel = ein Wort).
- „Formatierung optimieren“ mit Vorschau und Rückgängig (Tabulator-Tabellen, Aufzählungen, Überschriften, Leerzeilen).

### Marke und Gestaltung
- Corporate Design System 1.0 (`docs/DESIGN_SYSTEM.md`) und Corporate Language.
- Markenhinweis „MHL Interactive · Part of MINT-Cochem“.

### Nicht enthalten
- Keine eigene `.goodnotes`-Datei (Format nicht offen dokumentiert).
- Keine aktive KI-Funktion; nur der Plan in `docs/AI_ARCHITECTURE.md`.
- Keine neue Servermigration.

## 2.0.0
Siehe `PROJECT_STATUS.md` (Konten ohne E-Mail, Verwaltung, Schriftauswahl für iPad, neues Intro, Bibliothek, Drei-Wege-Sync u. a.).
