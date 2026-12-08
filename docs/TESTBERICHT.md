# Testbericht Scriptavelle 2.0

**Stand:** 08.12.2026 · **Branch:** `claude/scriptavelle-v2` · **Version:** 2.0.0

Ehrliche Einordnung vorweg:

- Alle Tests liefen in **simulierten** Umgebungen: Playwright mit Chromium und WebKit im Container.
- **Kein Test auf einem echten iPad, iPhone oder Mac.** WebKit ist dieselbe Engine wie Safari, aber nicht Safari selbst. Apple Pencil, echte Bildschirmtastatur, Goodnotes und „Zum Home-Bildschirm“ sind damit nicht geprüft.
- **Firefox wurde nicht getestet.** In der Testumgebung ist kein Firefox installiert, und eine Installation war nicht erlaubt.
- Konten und Sync wurden gegen **echtes Postgres 16** mit dem vollständigen Schema geprüft: RLS, Rollen, Funktionen, Trigger.
- Die Anmeldung (Supabase Auth/GoTrue) lief nur gegen einen **lokalen Ersatz** (`dev/local-supabase/`), nicht gegen ein echtes Supabase-Projekt. Ein solches Projekt existiert noch nicht.

## 1. Automatische Tests (alle grün)

| Suite | Befehl | Ergebnis |
| --- | --- | --- |
| Lint | `npm run lint` | 0 Fehler, 71 Hinweise (React-Compiler-Stilregeln, ungenutzte catch-Parameter; keine Funktionsfehler) |
| Typen + Build | `npm run build` | bestanden. Hauptbundle 348 kB (gzip 107 kB), vorher 824 kB. Export, Vorlagen-Scan und Handschrift-Editor werden erst bei Bedarf geladen |
| Unit/Integration | `npm test` | **144 bestanden**, 10 weitere nur mit Postgres (siehe nächste Zeile). Geprüft:<br>– Handschrift-Engine mit echtem HarfBuzz<br>– Regler und 8 Voreinstellungen inkl. Mindest-Wortabstand<br>– Umlaute, ß, Zahlen, Satzzeichen<br>– Mathe: 21 Formeln × 42 Schriften mit gerasterter Überlappungsprüfung, Zeilenabstand auf liniert und kariert, Erkennung an/aus, fehlerhafte Eingaben<br>– Einstellungs-Migration, Drei-Wege-Abgleich der Einstellungen, Intro-Zeitplan |
| Zwei-Geräte-Sync | `SCRIPTAVELLE_TEST_PG=1 npm test` | **154 bestanden** (inkl. 10 Sync-Tests gegen echtes Postgres mit RLS): Hoch- und Herunterladen, Änderungen übernehmen, Konfliktkopie, Ordner, Favoriten, Papierkorb, endgültige Löschung, Einstellungen zusammenführen, offline arbeiten, Gast-Übernahme nur nach Zustimmung, eigene Handschriften |
| Datenbank | `npm run test:db` | **3 Suiten bestanden**: RLS (fremde Daten unsichtbar und unveränderbar), Plattform (Unterordner, Farben, Profilbilder), Konten (Benutzername, Wiederherstellungscode, Sitzungen, Rollen, Sperren, Zwei-Faktor-Pflicht für die Verwaltung, letzter Owner nicht löschbar, Schema `private` gesperrt) |
| End-to-End Gast | `npm run build && npm run test:e2e` | **45 bestanden** (je 15 in Chromium Desktop 1280×860, Chromium Smartphone Pixel 7, WebKit iPad Pro 11 quer). Einzelprüfungen siehe unten |
| End-to-End Konten | `npm run test:e2e:account` | **30 bestanden** (iPad = WebKit, Mac = Chromium, gegen lokalen Supabase-Ersatz + echtes Postgres). Einzelprüfungen siehe unten |

### Gast-E2E (je Profil)

- Eröffnungsanimation erscheint und lässt sich überspringen.
- Landingpage zeigt eine echte Handschrift-Vorschau.
- „Jetzt losschreiben“ öffnet den Editor mit gerenderter Seite.
- Autosave: Text bleibt nach Neuladen erhalten.
- PDF-Export liefert eine echte PDF-Datei.
- **Export:** PNG, JPG, mehrseitig als ZIP, Goodnotes (ganzes Dokument, transparenter Hintergrund) und ein **29-seitiges PDF**. Die Seitenzahl wird mit pdf-lib gezählt; die Erstellung dauerte 1,0–1,4 s.
- Schriftauswahl: Kategorie, Auswahl lässt das Fenster offen, Favorit, „vorherige Schrift“.
- Handschrift: Voreinstellung, Schreibtempo und Variante (Seed) bleiben gespeichert.
- Bibliothek listet das Dokument und findet es per Suche; Kontextmenü, Zuletzt, Vorlagen, Meta-Zeile.
- Ohne Server erscheint ein ehrlicher Hinweis statt einer Schein-Anmeldung.
- Rechtsseiten zeigen markierte Platzhalter.
- Dunkelmodus.
- **Datensicherheit:** Ein Dokument aus einer älteren Datenbankversion (v2, alte Einstellungen, ungültige Werte) bleibt nach dem Update vollständig erhalten. Die Einstellungen werden bereinigt übernommen, die Variante (Seed) bleibt gleich.
- Keine unbehandelten Fehler auf der Seite.

### Konto-E2E

**Registrierung und Übernahme**
- Gastdokument auf dem iPad.
- Registrierung mit E-Mail: Bestätigungsmail, Login vorher gesperrt, Bestätigungslink meldet an und bietet die Übernahme der Gastdaten an.
- Begrüßung mit Namen und Avatar-Menü.

**Synchronisierung zwischen iPad und Mac**
- Das Dokument erscheint auf dem Mac; Bearbeitung in beide Richtungen.
- Favorit und Schreibprofil werden synchronisiert.
- **Gleichzeitig:** Das iPad entfernt einen Favoriten, der Mac ändert Einstellungen – der Favorit bleibt entfernt.
- Offline bearbeiten und beim Wiederverbinden hochladen.
- Gleichzeitige Änderung erzeugt eine Konfliktkopie, nichts geht verloren.
- Ein zweites Konto sieht keine fremden Dokumente.

**Kontopflege**
- Abmelden, Passwort vergessen, mit neuem Passwort anmelden.
- Profilbild hochladen.
- Daten exportieren und Konto löschen.

**Konten ohne E-Mail**
- **Registrierung nur mit Benutzername:** Der Wiederherstellungscode wird angezeigt; ein vergebener Name wird sofort gemeldet.
- Dokumente eines Kontos ohne E-Mail werden synchronisiert.
- Anmeldung per Benutzername auf einem anderen Gerät.
- Angemeldete Geräte: andere Geräte abmelden.
- Passwort mit dem Wiederherstellungscode zurücksetzen.
- E-Mail-Adresse nachträglich hinzufügen und damit anmelden.

**Verwaltung**
- Normale Konten haben keinen Zugang zur Verwaltung.
- Ein Owner ohne Zwei-Faktor sieht nur die Checkliste; nach Einrichtung der Zwei-Faktor-Bestätigung öffnet sich die Verwaltung.
- Sperren meldet alle Geräte des Nutzers ab; Entsperren gibt das Konto wieder frei.
- Das Audit-Protokoll enthält die Aktionen.
- Eine neue Anmeldung des Owners fragt den zweiten Faktor ab.

**Abschluss**
- Abmelden entfernt die Kontodaten vom geteilten Gerät.
- Keine unbehandelten Fehler.

## 2. iPad-Darstellung (WebKit, simuliert)

Die Screenshots liegen in `docs/screenshots/v2/` und wurden einzeln angesehen. Geprüft wurden:

- **Größen:** 820×1180 (iPad Air hoch), 1180×820 (quer), 768×1024 (iPad mini hoch), 1366×1024 (iPad Pro 13″ quer).
- **Ansichten je Größe:** Startseite, Bibliothek, Editor, Schriftauswahl, Einstellungen, „Über“.

Schriftauswahl:

- Bottom Sheet im Hochformat, Seitenleiste im Querformat.
- Früher geprüft (siehe `PROGRESS.md`), ebenfalls simuliert: 810×1080, 834×1194, 1024×1366 je hoch/quer, Split View 375/507 px, simulierte Bildschirmtastatur, Dunkelmodus.

## 3. Nicht getestet / manuell zu prüfen

| Bereich | Warum nicht automatisch | Was manuell tun |
| --- | --- | --- |
| Echtes iPad (Safari, Pencil, Tastatur, Drehen, Home-Bildschirm-App) | kein echtes Gerät verfügbar | App auf dem iPad öffnen, Schrift wählen im Hoch- und Querformat, Pencil-Handschrift anlegen, als App installieren, offline öffnen |
| Goodnotes-Import | App nicht verfügbar | *Export → Goodnotes* → „In Goodnotes öffnen“ über das Teilen-Menü |
| Firefox | nicht installiert | Startseite, Editor, PDF-Export kurz durchklicken |
| Echtes Supabase (Mails, Anonym-Anmeldung, TOTP, Turnstile) | Projekt existiert noch nicht | Abnahmeliste in `DEPLOYMENT.md`, Abschnitt 7 |
| Kontolöschung in echtem Supabase | Rechte des echten Projekts unbekannt | mit Testkonto prüfen (`DEPLOYMENT.md`, Abschnitt 3, Punkt 6) |

## 4. Während des Abschlusstests gefundene Fehler

- **Test-Gerüst der Zwei-Geräte-Sync-Suite** (`tests/support/pgSupabase.ts`): Seit der Konto-Migration verlangt der Server zu jeder Anfrage eine bestehende Sitzung; das Gerüst legte keine an. Alle 9 Sync-Tests schlugen daher fehl. Behoben: Das Gerüst legt jetzt eine Sitzung an und sendet `session_id` mit. Die App selbst war nicht betroffen; der Konto-E2E prüft Sync über die echte Anmeldung.
