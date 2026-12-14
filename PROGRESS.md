# Scriptavelle – PROGRESS (Übergabedatei für die nächste Sitzung)

> **Zuerst lesen.** Diese Datei ist der Einstiegspunkt, um nahtlos weiterzuarbeiten.

## ★ Live: Scriptavelle 2.3.0 „The Ink Update“ (Masterprompt vom 13.12.2026)

**2.3.0 ist live** (`main` = `08d1cb2`, am 14.12.2026 vom Owner freigegeben, Fast-Forward ohne Force-Push). Live-Bundle meldet
`scriptavelle/2.3.0`; Rauchtest live (WebKit iPad): Hero-Text neu, Radierer-Demo startet, Schnellstart liefert `Zellatmung.goodnotes`, keine Fehler.
Rückweg: Branch `claude/sicherung-v2.2.2` = `7ce4ec9` bzw. vorherigen Netlify-Deploy wiederherstellen. Offen: iPad-Gerätetest (Bericht, Abschnitt 4).

Ausgangsstand: `main` = `7ce4ec9` (2.2.2 live), Sicherung `claude/sicherung-v2.2.2`. Entwicklung auf `claude/scriptavelle-v2`.
Produktionsdeploy nur mit ausdrücklicher Freigabe des Owners.

| Paket | Stand |
| --- | --- |
| P0 Profilring (§05) | **erledigt.** Ursache: `.land-actions` ist eine Flex-Leiste; `.account-menu` und `.account-btn` wurden auf die Höhe des Nachbarknopfs „Zur Bibliothek“ (44 px) gestreckt → Knopf 36 × 44, Ring per `box-shadow` + `border-radius: 50%` oval. Im Dashboard 36 × 36, deshalb dort unsichtbar. Fix lokal in `src/styles/platform.css` (Knopf nie strecken, `align-self: center`, Tippfläche 44 × 44 über `::before`). Gemessen (lokale Testumgebung, angemeldet): Desktop, iPad hoch/quer, iPhone je 36 × 36 (Differenz 0), mit Initialen und Foto hoch/quer, Dashboard und Editor ebenso; Kontomenü öffnet. Regressionstest in `tests/e2e/account.mjs`. Bilder: `docs/screenshots/2.3/profilring-*`. |
| Landing-Texte (§06/07/17) | **erledigt.** Hero: bevorzugte Fassung „In Goodnotes kannst du einzelne Buchstaben radieren.“ (iPhone/iPad hoch: gleiche Zeilenzahl; iPad quer/Desktop: +1 Zeile, Knopf 15 px tiefer – Vorschau unverändert). Karte „Export für Goodnotes“, Schritt 3, FAQ (Antwort ersetzt + „Kann ich die Handschrift in Goodnotes radieren?“), „als PDF teilen“ → „teilen“ (Bereich „Sofort startklar“, Stelle 5), Meta-Beschreibung (unsichtbar). Vorher/Nachher: `docs/screenshots/2.3/landing-*`. |
| Radierer-Demo (§08/09) | **erledigt.** `IpadExample` in `Landing.tsx` (Ruhezustand = bisherige Seite + Aktion „Radierer ausprobieren“), `src/components/landing/EraserDemo.tsx` (lazy, 5 kB + vorhandenes `gnInk`), `eraserHit.ts`. Beispielsatz „Heute schreiben wir über die Zellatmung.“ auf A6 liniert (gleiches Seitenverhältnis wie die A5-Vorschau, Rahmen bleibt gleich groß). Papier und Stiftstriche getrennt, Radierer 11 CSS-px, Trefferprüfung in pt über `getBoundingClientRect` (CSS-Skalierung/Pixeldichte). `touch-action: none` nur auf der aktiven Fläche; Ende bei pointerup/cancel/lostcapture/blur/visibilitychange; Wegscrollen oder Esc beendet die Demo. Rückgängig/Zurücksetzen erscheinen bei Bedarf, „Ein Wort radieren“ als Tastatur-Alternative, Status per `aria-live`. Rahmen bleibt `aria-hidden`, Bedienung darunter. Ladefehler/Renderfehler → ursprüngliche Vorschau, Aktion entfällt. Geprüft (Playwright: Chromium Desktop, WebKit iPad hoch/quer, iPhone): Tinte −18 %, Linien und Rand unverändert, Rückgängig exakt, Fokus zurück. Touch mit echtem Finger/Pencil: Gerätetest offen. |
| Seitenauswahl/Papier/Fortschritt (§10) | **erledigt.** Karte „Radierbare Handschrift (.goodnotes)“ oben im Goodnotes-Dialog: „Alle Seiten (N) / Aktuelle Seite (n) / Seiten auswählen“ (nur ab 2 Seiten), Eingabe akzeptiert „1–3, 5, 8“ und „1-3, 5, 8“, Meldung direkt am Feld (`checkPageList` in `exporters.ts`: leer, ungültig, außerhalb, doppelt). Papier „Wie im Blatt / Weiß / Ohne Linien“ (`gnPaperVariant`, gilt nur für den Export). Dateiname `Titel - Seite 3` / `Titel - Seiten 2, 4` (`gnFileBase`). Fortschritt „Seite x von y“, „Abbrechen“ (AbortController, keine späte Datei), Doppeltipp-Schutz, Fehlermeldung bei wenig Speicher. Schnellteilen in der Kopfleiste exportiert immer alle Seiten; gemerkt wird nur das Format. Geprüft (Playwright): Validierung, Seiten 2+4 / Seite 3 / aktuelle Seite / ohne Linien, Abbruch bei 22 Seiten ohne späte Datei, 30-Zeilen-Dokument; Dateien mit eigenem Decoder rekonstruiert (richtige Seiten in richtiger Reihenfolge). Unit `goodnotesPages.test.ts`. Bild: `docs/screenshots/2.3/goodnotes-dialog-seitenauswahl-ipad.png`. |
| Smart Paste (§11) | **erledigt.** Ist-Analyse mit den Testfällen: Chemie-Tabelle (Markdown und HTML) war bereits korrekt (Köpfe fett, keine Sternchen). Behoben: (1) Komma nach einer Formel mit Begrenzern rutschte in die nächste Formel („, x²“), (2) einzelne Formeln wie NH₃/CH₄ ohne andere Signale wurden nicht erkannt (Vorprüfung kannte nur ₀₁₂/²³⁴), (3) Fußnotenzeile „* Quelle …“ wurde zum Aufzählungspunkt (Sternchen verschwand) – jetzt Fußnote, wenn im Text ein Fußnoten-Sternchen steht und keine Nachbarzeile ein „* “-Punkt ist. „Formatierung optimieren“ → „Text bereinigen“: schlägt zusätzlich Chat-Einleitungen/Hilfsangebote vor (`findChatter`, lokal), jede Zeile einzeln anzuhaken, Vorschau, „Übernehmen“, „Bereinigung rückgängig“. Tests: `smartPaste.test.ts`, `smartPasteHtml.test.ts` (inkl. Skript/Bild aus HTML werden verworfen). |
| Schnellstart (§12) | **erledigt.** „Text einfügen“ liest die Zwischenablage nur nach Tipp (sonst Einfügefeld mit Fokus) und zeigt dann `QuickSheet` (lazy, 7,6 kB): Vorschau Seite 1, Titel, Fach (Ordnerwahl), Handschrift, Papier, Seitenzahl. Hauptaktion „Für Goodnotes teilen“ (alle Seiten, radierbar, Fortschritt/Abbrechen, „Jetzt teilen“ bei zweitem Tipp), dazu „PDF speichern“, „Im Editor bearbeiten“. Dokument entsteht erst mit einer Aktion – genau eines (Doppeltipp geprüft), „Abbrechen“ davor hinterlässt nichts. Einstellungen: Fachprofil > persönlicher Standard > Werk (`quickSettings`), gleicher Seed in Vorschau, Datei und Dokument (`quickLayout` rechnet wie der Editor). Aktionen bis zum System-Dialog: 2 (Zwischenablage erlaubt: „Text einfügen“ → „Für Goodnotes teilen“), 3 ohne Berechtigung (+ „Übernehmen“). Geprüft: Chromium, WebKit iPad hoch/quer, iPhone. Bilder: `docs/screenshots/2.3/schnellstart-*.png`. Split View/Bildschirmtastatur am echten iPad: offen. |
| Dokumentnamen (§13) | **erledigt.** `src/data/autoTitle.ts`: Überschrift > erste Zeile (erster Satz) > „Notiz vom TT.MM.JJJJ“; ohne Formatierung, Aufgabenpräfixe („Aufgabe 3:“, „4a und b)“, „1.“), Chat-Einleitungen; Fach aus Fachordner (Schulfach-Name oder Fachvorlage) oder „Fach: Thema“-Überschrift → „Biologie – Zellatmung“; max. 60 Zeichen an Wortgrenze. Alte Dokumente behalten ihre Regel (`nextAutoTitle` erkennt, nach welcher Regel der Titel entstand), manuelle Titel bleiben, Titel vom anderen Gerät werden beim Sync nicht überschrieben. Dateinamen nutzen den Titel. |
| Fachvorgaben (§14) | **erledigt (Lücke geschlossen).** Vorhanden waren Fachvorlagen (Papier+Stil) und eigene Schreibprofile (nur Handschrift). Neu: im Editor „Als Vorgabe für „Ordner“ speichern“ – übernimmt Handschrift, Papier, Schriftgröße, Tinte, Zeilenabstand, Schreibstil, Seitenränder und bevorzugten Export (Radierbar/PDF). Hinweis „Änderungen hier gelten nur für dieses Blatt“. Gespeichert als Fachprofil `source: 'subject', refId: 'sheet'` – ältere Versionen nutzen die gespeicherten Werte, nichts geht beim Sync verloren. Vererbung an Unterordner, vorhandene Dokumente unverändert. Stundenplan (P3): nicht umgesetzt. |
| Konto-Hinweis (§15) | **erledigt.** Nach dem ersten Speichern einer eigenen Handschrift (Zeichnen oder Vorlage), nur ohne Konto und nur wenn Konten verfügbar: „Deine Handschrift ist auf diesem Gerät gespeichert. Mit einem kostenlosen Konto …“ mit „Kostenloses Konto erstellen“ / „Später“; höchstens einmal je Gerät (`scriptavelle.handAccountHint.v1`). |
| Update-Vorstellung (§16) | **erledigt.** Karte an der Stelle der Dashboard-Empfehlung (nie beides), nur für bestehende Nutzer (eigenes Dokument älter als der erste Start von 2.3 auf dem Gerät), nicht während Einfügen/Schnellstart, nicht auf Startseite oder beim direkten Dokumenteinstieg. „Ausprobieren“ öffnet das zuletzt bearbeitete Dokument mit Goodnotes-Dialog auf „Seiten auswählen“, „Schließen“ speichert `prefs.updateIntroSeen = '2.3'` (mit Konto synchronisiert, Zusammenführung nimmt die höhere Version). Erneut aufrufbar: Einstellungen → Über → „Neu in Scriptavelle 2.3“. Bild: `docs/screenshots/2.3/update-vorstellung-ipad.png`. |
| Abnahme, Testdateien, RC (§18–21/24) | **erledigt.** Version 2.3.0 (`package.json`; Service-Worker-Cache über Inhalts-Hash), `CHANGELOG.md`, Bericht `docs/RELEASE_2.3_BERICHT.md`. Fünf Testdateien über den echten Exportweg in `docs/goodnotes/2.3/`, mit Decoder geprüft (Seiten 2+4 bzw. 3 richtig, Maßstab 11/6, Tabelle wie Vorschau/PDF). Viewports 768–1024 hoch/quer (WebKit) ohne Überlauf. Leistung 1/5/15/30 Seiten: .goodnotes 0,5/0,8/1,3/2,1 s (Chromium). Versionswechsel 2.2.2 → 2.3.0: Dokumente bleiben, Update-Vorstellung erscheint. Konto-Hinweis und Fachvorgabe im Browser geprüft; dabei behoben: Hinweistext abgeschnitten (`platform.css`), Papierangabe im Schnellstart (`paperLabel`, Test `paperLabel.test.ts`). Prüfungen: tsc ✓, oxlint 0 Fehler, Unit 261 ✓, E2E 63 ✓, Konto-E2E 39 ✓. |

**Nächster Schritt:** Owner testet auf dem iPad (Prüfliste im Bericht, Abschnitt 4). Danach – nur mit ausdrücklicher Freigabe – `claude/scriptavelle-v2` nach `main` (vorher Sicherungsbranch `claude/sicherung-v2.2.2` = `7ce4ec9` ist schon da).
Offen/verschoben: Gerätetests, native Ausschnitte und Stundenplan (P3), integrierte KI.

Lokale Testumgebung starten: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/sv-test -o '-p 54329 -k /tmp' start"`,
dann `PGHOST=/tmp PGPORT=54329 PGUSER=postgres bash scripts/local-backend.sh` und `npm run test:e2e:account`.

## ★ Aktuell: Scriptavelle 2.2.2 live (Maßstab der .goodnotes-Datei)

**2.2.1 ist live** (`main` = `946f309`, am 13.12.2026 vom Owner freigegeben, Live-Bundle meldet `scriptavelle/2.2.1`;
Sicherung der Vorversion 2.2.0: Branch `claude/sicherung-v2.2.0` = `8770b8b`). Inhalt: „Für Goodnotes teilen“ liefert standardmäßig
`.goodnotes` (Speicherschlüssel `scriptavelle.goodnotes.last.v2`, Standard `native`) und Kartentitel überlappen nicht mehr
(CSS in `platform.css`; Bestätigung am echten iPad steht aus).
**2.2.2 ist live** (`main` = `7ce4ec9`, am 13.12.2026 vom Owner freigegeben, Live-Bundle meldet `scriptavelle/2.2.2`, Goodnotes-Modul enthält 11/6;
Sicherung der Vorversion 2.2.1: Branch `claude/sicherung-v2.2.1` = `946f309`): Maßstab der .goodnotes-Datei. Owner-Screenshot 13.12.: in Goodnotes waren
die Karos fast doppelt so groß wie in der App, der rote Rand fehlte, die Schrift wirkte gequetscht. Ursache: Goodnotes misst die Seite
(Vorlage, Feld 8) und die Striche in 132 Einheiten/Zoll, das Papier-PDF in pt (72/Zoll). Echte Dateien: PDF 455,04 × 588,45 pt,
Seite 834,24 × 1078,82, Striche bis x ≈ 814 → Faktor genau 11/6. Fix: `GN_UNITS_PER_PT` in `gnNative.ts`, Seite und Striche
(Punkte, Breite) werden umgerechnet, das PDF bleibt in pt. Test prüft das Verhältnis auch an echten Dateien (`GN_SAMPLE`,
ex1–ex4 bestanden). Unit 219 ✓, e2e 60 ✓. iPad-Test durch den Owner am 13.12.2026 mit `Karo-Test.goodnotes`: funktioniert (Karos, Rand und Schrift passen).
Sicherung der Vorversion 2.1.0: Branch `claude/sicherung-v2.1.0` (= `e778ebc`). Rückweg wie bei 2.1.0: vorherigen Netlify-Deploy
wieder veröffentlichen oder Revert-Commit auf `main` (kein Force-Push). Hinweis „Experimentell“ im Menü entfernt.

### Radierbare Handschrift (.goodnotes) – Entwicklung 12.–13.12.2026

Auftrag des Owners vom 12.12.2026: Handschrift in Goodnotes mit dem Apple Pencil radierbar machen. Das hebt die frühere
Vorgabe „Abschnitt 09: keine `.goodnotes`-Datei“ ausdrücklich auf.

- **Renderer geprüft:** Schriften werden als gefüllte Glyphenumrisse gezeichnet (`render/canvas.ts`, `render/pdf.ts`), nicht als
  Stiftbahnen. Echte Stiftpfade gibt es nur für Layout-Striche (Unterstreichungen, Bruchstriche, Grafiken) und für selbst
  gezeichnete Handschrift (`fonts/drawn.ts`, Apple-Pencil-Punkte). Beides wird direkt übernommen (neu: `GlyphFont.pen`,
  `GlyphProvider.pen`, Formvariante über `warpTransform` exakt wie beim Umriss).
- **Sonst Mittellinie je Glyphe** (`export/gnInk.ts`): Glyphe einzeln rastern (8 px/pt), Zhang-Suen-Ausdünnung, Abstandskarte
  für die Breite, kurze Eckausläufer kappen, Äste an Verzweigungen gerade weiterführen, glätten, vereinfachen. Jede Glyphe für
  sich → Striche gehören nie zu zwei Buchstaben. „Hallo“ (Schülerhandschrift): H 3, a 2, l 1, l 1, o 1 = 8 Striche.
  Sichtvergleich Umriss/Strich für 4 Schriften: deckt gut ab; Näherung, Breite je Strich konstant (Median), kein Druckverlauf.
- **Datei** (`export/gnNative.ts`): Schema 24 nach natural-ink (MIT, Doku `docs/goodnotes/README.md`); Papier als PDF-Anhang,
  zufällige UUIDs je Export (jeder Import ein neues Dokument), LZ4 als gültiger Literal-Block. Alles lokal im Browser.
- **Geprüft:** eigener unabhängiger Leser (`tests/support/gnDecode.ts`, vollständiger LZ4-Decoder) liest unsere Dateien und alle 4
  echten Goodnotes-Beispieldateien des Parsers; Unit 8 Tests (Striche je Glyphe, Koordinaten exakt, Aufbau, Mehrseitig,
  Stiftpfade eigener Handschrift); Python-Gegenleser + Rekonstruktion des Seitenbilds; Simulation „Strich des zweiten l
  entfernt“; E2E alle grün in 3 Profilen, 29 Seiten mit Formeln → `.goodnotes` in 3,6–5,7 s.
- **Testdatei:** `docs/goodnotes/Radierer-Test.goodnotes` (über die echte App erzeugt).
- **iPad-Test 13.12.2026 (Owner): „Es klappt“** – `Radierer-Test.goodnotes` in Goodnotes geöffnet, Radieren funktioniert.
  Goodnotes-Version und Einzelheiten (Teil-Radierer, Neuöffnen, Sync) nicht gemeldet.
- **Noch offen:** Import in Goodnotes (Version notieren) · ein „l“ radieren, anderes „l“ und Linien bleiben ·
  Teil-Radierer vs. „ganzen Strich radieren“ · Schließen/Neuöffnen, Änderung bleibt · Sync auf ein zweites Gerät ·
  Teilen-Menü in Safari bietet Goodnotes an (sonst über Dateien-App importieren). Erst danach „experimentell“ entfernen.

## Vorher: Scriptavelle 2.1.0 ist LIVE (main = `e778ebc`, freigegeben vom Owner am 12.12.2026)

Sicherung des Vorgängers: Branch `claude/sicherung-v2.0.0` (= `a687324`, 2.0.0). Rückweg: in Netlify den vorherigen
Deploy wieder veröffentlichen oder `main` per Revert-Commit auf 2.0.0 zurückführen (kein Force-Push). Gerätetest steht noch aus.

### Vorheriger Stand: Release-Kandidat

**Nächster Schritt:** Nur noch Gerätetest (Checkliste in `docs/RELEASE_2.1_BERICHT.md`, Abschnitt 5) und ausdrückliche Freigabe
des Owners für `main`. Ohne Freigabe nichts veröffentlichen.

- **Auftrag:** Masterprompt v2 für 2.1 (16 Abschnitte, Blöcke A–F). Zieltermin RC: Mo, 14.12.2026.
  Kein Push auf `main` ohne ausdrückliche Freigabe des Auftraggebers.
- **Branch:** `claude/scriptavelle-v2`. Live (`main`) = `a687324` (Version 2.0.0).
- **Vorher-Screenshots/Messung:** im Sitzungs-Scratchpad (`v21/vorher`), Skript `v21/shots.cjs`
  (WebKit, 1024×768 u. a.). Befund vorher: Demo nicht übernommen, Intro in neuer Sitzung erneut,
  Wiederkehrer auf Werbeseite, letztes Dokument bei 1024×768 bei y=512–781, „PDF“ allein in Zeile 2 bei 390 px.
- **MINT-Markenblatt** wurde nicht mitgeliefert → Zuordnung nur als Text (`BRAND.attribution`).
- **Goodnotes:** Abschnitt 09 verbot eine `.goodnotes`-Datei – am 12.12.2026 vom Owner ausdrücklich aufgehoben (siehe oben).

| Block | Stand | Commit |
| --- | --- | --- |
| A Startlogik, Intro, Demo, Markenhinweis | erledigt | `5046e22`, `8bee07c` |
| B Übersicht, Text einfügen, Goodnotes, Leiste | erledigt (E2E alle grün, 3 Browser) | `2b40793` |
| Design System 1.0 (`docs/DESIGN_SYSTEM.md`) | erledigt, im README verlinkt; `--muted`/`--focus` für Kontrast angepasst | `11a4d92` |
| C Home-Bildschirm-Anleitung, Sicherung, Offline | erledigt (Prüfskripte `blockc`, `backupcheck`, `swcheck` grün; E2E grün) | siehe Log |
| D Konto, Registrierung, Sync-Status | erledigt (Konto-E2E 38 Prüfungen gegen lokale Testumgebung grün, `test:db` grün, Sync-Tests mit Postgres 11/11) | siehe Log |
| E Tabellen-Kopfzeile, Wortzähler, Mobil, iPad | erledigt (E2E inkl. Testfall 2 + 3 grün, 3 Profile; `ipadcheck`, `mobilecheck`, `tidycheck` grün) | siehe Log |
| F1 Fachordner (§14A) | erledigt (Unit 9 Tests, E2E „Fachordner“ grün in 3 Profilen) | siehe Log |
| F2 KI-Plan (§14B), Version 2.1.0, CHANGELOG | erledigt | siehe Log |
| F3 Gesamttest §15, Vorher/Nachher, Abschlussbericht §16 | erledigt – Bericht `docs/RELEASE_2.1_BERICHT.md`, Bilder `docs/screenshots/v2.1/` | siehe Log |

**Block B (Kurz):** Übersicht `src/pages/Dashboard.tsx` (`.quick-row`, Klassen `home`/`no-resume` statt `:has()` – WebKit!),
Einfügen `src/data/quick.ts` + `src/components/PasteSheet.tsx`, Goodnotes-Schnellteilen `src/export/goodnotes.ts`
(Schlüssel `scriptavelle.goodnotes.last`) + `.gn-split` im Editor. Schmale Leiste: CSS-`order` in `platform.css`
(Zeile 1 Zurück/Titel/Goodnotes/Export, Zeile 2 Ansicht/Stil/Status). Prüfskripte im Scratchpad `v21/`
(`dashcheck`, `pastecheck`, `editorcheck`, `gncheck`).

**Block C (Kurz):** Anleitung `src/components/InstallGuide.tsx` (Landing-Hero, Abschnitt „iPad & Goodnotes“, Übersicht, Einstellungen
„App & Offline“). Empfehlungen `src/data/recommend.ts` (`scriptavelle.reco.v1`, Sitzung `scriptavelle.reco.session`).
Sicherung v2 `src/data/backupFormat.ts` (rein, getestet) + `src/data/backup.ts` (IO) + `src/components/BackupUi.tsx`:
Dokumente, Ordner, eigene Handschriften/Schriften, Schreibprofile, Papiervorlagen, Favoriten; liest auch den 2.0-Export.
Import: Duplikate übersprungen, hier geänderte → Kopie „(Sicherung)“, IDs bleiben (UUID) für Wiedererkennung.
Web-App ohne Dokumente: „Schon in Safari gearbeitet?“. Manifest `start_url` jetzt `./` (id unverändert `./`).
Service Worker behält vorherige App-Hülle einen Wechsel lang; `vite:preloadError` → Hinweis „Neu laden“;
Update/Neuladen wartet 700 ms aufs Autospeichern. Editor: Schriftfehler blieb nie sichtbar (Rückfall löschte ihn) – behoben.

**Block D (Kurz):** Registrierung: Benutzername/Passwort zuerst, Optionales in `details[data-more]`, `name`/`autocomplete` für
Passwortmanager, Rechtstexte öffnen im neuen Tab (Formular bleibt). Rücksprung `src/data/authReturn.ts` (`goToAccount`,
`finishAuth`, `cancelAuth`; sessionStorage `scriptavelle.auth.return`, nur Pfad, 30 min, Positivliste) – alle Konto-Einstiege
laufen darüber; Anleitung öffnet sich nach der Anmeldung wieder. Gastdaten: `GuestClaimDialog` zeigt Titel, Auswahl je
Dokument + Handschriften + Favoriten/Profile; `claimGuestData(uid, ids)` nimmt Elternordner mit. Keine Duplikate:
`sameDocContent` in `src/backend/sync.ts` (gleicher Inhalt → keine Konfliktkopie). Geteilte iPads: `src/data/prefsOwner.ts`
(Favoriten, Schreibprofile, Vorlagen gehören dem Konto; Gast-Stand wird gemerkt und nach dem Abmelden wiederhergestellt;
Kennung `scriptavelle.prefs.owner`). Status-Texte nach §04 in `SyncBadge`; Editor-Speicherfehler mit „Erneut versuchen“ und
„Text sichern“. Leere Suche „Keine Dokumente für diese Suche gefunden.“ + „Suche löschen“.
Gefundene Fehler: Neuladen im Editor mit Konto zeigte manchmal „Dokument nicht gefunden“ (Anmeldung noch nicht
wiederhergestellt) – `EditorRoute` wartet jetzt; `lazyPage` (`src/lazyPage.tsx`) fängt leere Modul-Ergebnisse nach
abgefangenem `vite:preloadError` ab (vorher Absturz `e._result.default`).
Lokale Testumgebung: Postgres 16 unter `/var/lib/postgresql/sv-test` (Port 54329, `PGHOST=localhost PGUSER=postgres`),
Emulator `bash scripts/local-backend.sh`. Hinweis: Der Emulator begrenzt Registrierungen – vor jedem Lauf neu starten
(frische Datenbank), sonst „Zu viele Versuche“.

**Block E (Kurz):** Wortzähler `src/engine/wordcount.ts` (nur sichtbare Wörter, Formel = 1). Tabellenkopf auf
Folgeseiten: `src/engine/layout.ts` (`headers`/`tablePage`, Kopie mit `blockKey …|wdh<Seite>`; nur wenn ≤ ⅓ Seite).
„Formatierung optimieren“: `src/engine/tidy.ts` (Tabulator→Tabelle, Aufzählungen, `1)`→`1.`, `#Titel`, Leerzeilen;
Code bleibt) + Dialog mit Vorschau im Editor, 15 s rückgängig. Testfall 2/3 in `tests/e2e/run.mjs`.
Mobil: Schriftknopf „Ab“ auch ≤ 430 px (vorher ausgeblendet), Touch-Ziele 44 px in der Leiste in allen Modi.
Fokusmodus: Leisten bei `:focus-within` sichtbar (iPad hat kein Hover). Breitengrenzen: narrow < 900 ≤ medium < 1280 ≤ wide.

**Block F1 (Kurz):** Fachordner `src/data/folderProfiles.ts` – Profil je Ordner in `prefs.folderProfiles`
(synchronisiert über die vorhandene `user_settings`-Synchronisierung, **keine neue Servermigration**; Zusammenführung in
`mergePrefs`). Priorität in `createDoc`: `init.settings` (bewusste Auswahl) > Ordnerprofil (auch vom Elternordner geerbt,
`folderProfileFor`) > zuletzt verwendete Schrift / zuletzt bearbeitetes Blatt (Einfügen) > Werkseinstellung.
Eigenes Schreibprofil: aktuelle Werte, nach dem Löschen die beim Zuweisen gespeicherte Kopie („gelöscht – zuletzt
gespeicherte Werte“). Fachvorlagen: Mathematik, Naturwissenschaften, Sprachen, Geschichte, Kunst & Musik.
UI: Ordnerdialog „Schreibprofil für neue Blätter“, Ordneransicht „Neue Blätter: …“.

**Startlogik (Block A):** `public/boot.js` (synchron, vor dem ersten Bild) + `src/start.ts`.
Marker `scriptavelle.used` (Editor geöffnet). Neutraler Start `#/` → Web-App/Wiederkehrer nach `#/start`,
sonst Startseite; Startseite bewusst unter `#/willkommen`. Intro „Einmalig“ = Standard.

> Stand: 07.12.2026 · Letzter Produktionsstand: `main` @ `989bd5d` (live auf https://scriptavelle.netlify.app)
> Entwicklungszweig für Version 2.0: **`claude/scriptavelle-v2`** (von `main` abgezweigt)

## 0. Arbeitsregeln (vom Auftraggeber, verbindlich)

- **Nichts an der Produktionsseite veröffentlichen ohne ausdrückliche Freigabe.** Netlify baut jeden Push auf `main` automatisch → V2-Arbeit nur auf `claude/scriptavelle-v2`, Vorschau lokal (`vite preview`). Erst nach Freigabe nach `main` mergen.
- Keine kostenpflichtigen Dienste ohne Zustimmung. Keine erfundenen persönlichen/rechtlichen Angaben (Platzhalter `<Ph>` in `src/pages/LegalPage.tsx` stehen lassen).
- Keine erfundenen E-Mail-Adressen als technische Umgehung (gilt für die Registrierung ohne E-Mail).
- Keine Fake-Funktionen: Login, Sync, Admin-Zahlen müssen echt sein und echt getestet werden.
- Private Angaben des Auftraggebers nie in Code, Doku oder externe Anfragen.
- Kein Force-Push auf `main` ohne Erlaubnis (wurde einmal abgelehnt). Commit-Trailer:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` und `Claude-Session: https://claude.ai/code/session_01Pfh8rmgsyn6FBcCnF47V5x`. Git: `user.name Claude`, `user.email noreply@anthropic.com`. Keine Modellbezeichnungen in Commits.
- Netlify-CSP verbietet Inline-Skripte (deshalb `public/boot.js`).
- Antworten an den Auftraggeber auf Deutsch, kurz, ehrlich (Tests mit Ergebnis, Einschränkungen benennen).

## 1. Projekt in Kürze

- Web-App/PWA: React 19 + TypeScript, Vite 8, oxlint, Vitest, Playwright. Hash-Router. Lokal-first (IndexedDB), optional Supabase (Auth, Postgres mit RLS, Storage).
- Handschrift-Engine mit HarfBuzz (WASM): `src/engine/layout.ts` (`layoutDocument`, `drawPage`), Mathe in `src/math`, Grafiken `src/figures`, Export `src/export`.
- Intro: GSAP-Zeitleiste `src/intro/CineIntro.tsx`, Physik/Geometrie `src/intro/introGeo.ts`, Logo-Daten `src/intro/introArt.ts`, Stiftpfade `src/intro/introPen.ts` (generiert durch `scripts/intro-pen-paths.mjs`), Steuerung `src/intro/IntroGate.tsx` + `public/boot.js`.
- Konto/Sync: `src/backend/{config,client,auth,sync,remoteConfig,errors,session}.ts`, Seiten `src/pages/{AccountPage,AuthCallback,AdminPage,Dashboard,Editor,SettingsPage,Landing,LegalPage}.tsx`.
- Datenbank: `supabase/migrations/20261206000001_init.sql`, `20261207000002_platform.sql`, `20261208000003_accounts.sql`; Tests `supabase/tests/*.sql` (10_rls, 20_platform, 30_accounts).
- Lokaler Supabase-Ersatz (ohne Docker): `dev/local-supabase/server.mjs` + `scripts/local-backend.sh`.
- Doku: `README.md`, `DEPLOYMENT.md` (Abschnitt 0 = Schritt-für-Schritt Supabase Free + Netlify), `PROJECT_STATUS.md` (Funktionsübersicht, Testergebnisse, Verlauf).

### Befehle

```bash
npm install
npm run dev                                   # Gastmodus
npm run lint && npm test && npm run build     # Lint, Unit, Build
npm run test:e2e                              # Chromium Desktop/Smartphone + WebKit iPad (Port 4310)
PGHOST=/tmp PGPORT=54329 PGUSER=postgres npm run test:db              # Schema/RLS (64 Prüfungen)
PGHOST=/tmp PGPORT=54329 PGUSER=postgres SCRIPTAVELLE_TEST_PG=1 npm test   # Zwei-Geräte-Sync
# Konto-E2E gegen den lokalen Supabase-Ersatz:
PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./scripts/local-backend.sh   # Port 54321, Mails: /__dev/mail?to=
set -a; . ./.env.local.example; set +a; npx vite build --outDir dist-local
npx vite preview --outDir dist-local --port 4331 --strictPort --bypass-lock &
npm run test:e2e:account                                              # 34 Prüfungen (baut dist-local selbst, startet Preview auf 4331)
```

In der Cloud-Sitzung: Playwright über `NODE_PATH=/opt/node-tools/node_modules`; lokales Postgres lief auf Socket `/tmp`, Port 54329 (muss in einer neuen Sitzung ggf. neu gestartet werden). Debug: `?introdebug` macht `window.__introTl` erreichbar; `?nointro` überspringt die Intro.

## 2. Abgeschlossen (alles auf `main`, live)

| Stufe | Inhalt |
| --- | --- |
| S1–S7 | Handschrift-Engine (Variationsmodell, Stiftmodelle), 42 Schriften, Papier/Formate, Mathe (LaTeX-Teilmenge, Erkennung beim Einfügen), Export (PDF/PNG/JPG/SVG/ZIP, Teilen-Menü für Goodnotes), eigene Handschrift (Zeichnen/Scan), Bibliothek, Supabase-Backend mit RLS, Sync, Admin-RPCs, PWA, Landing, Rechtsseiten (Muster), Dunkelmodus |
| Plattform-Update P1–P9 | Konten (Registrierung mit Bestätigung, Login, Reset, Angemeldet bleiben, Profilbild, Anzeigename, E-Mail/Passwort ändern, Export, Löschung), Gastdaten-Übernahme ohne Duplikate, Speicherstatus (5 Zustände), Bibliothek mit Ordnerbaum/Farben/Symbolen/Drag-and-drop/Anheften/Mehrfachauswahl/Suche/Versionen, iPad-Optimierungen (810×1080, 1080×810, einklappbare Seitenleisten, Fokusmodus), Startseite (5 Fachbeispiele, Kontovorteile), Datenschutztexte präzisiert |
| Intro (aktuell live) | Schullogo zeichnet sich, „Hausaufgaben.exe“-Dialog, Physik-Einsturz, metallisches MHL, Stift schreibt „Scriptavelle“, Flug in die Navi. Voll 13,9 s, kurz 1,6 s (live gemessen: Ende nach 14,9 s bzw. 1,9–2,0 s). Modi: Automatisch/Vollständig/Kurz/Aus |
| Version | `package.json` 1.1.0 |

### Testergebnisse (letzter Lauf, 07.12.2026, simulierte Bildschirmgrößen, keine echten Geräte)

Unit 50/50 (inkl. Postgres-Sync) · DB 64/64 · E2E 30/30 (3× in Folge) · Konto-E2E 15/15 · Lint 0 Fehler · Intro per Video/Frames geprüft (Desktop, 810×1080, 1080×810) · Live-Messung der Intro-Dauer auf Netlify.

## 3. Ursache „keine Anmeldung sichtbar“ auf der Live-Seite (bereits geklärt)

`src/backend/config.ts`: `backendConfigured` ist nur wahr, wenn beim **Build** `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` gesetzt sind. In Netlify sind sie nicht gesetzt (Live-Bundle enthält keine `*.supabase.co`-Adresse) → App zeigt ehrlich „Diese Installation läuft ohne Konto-Server“, Login-Buttons sind ausgeblendet. Der Code ist fertig und gegen den lokalen Ersatz getestet. **Benötigt externe Einrichtung durch den Auftraggeber** (Supabase-Projekt Free, beide Migrationen, SMTP, Redirect-URLs, Netlify-Variablen) → `DEPLOYMENT.md` Abschnitt 0. Danach echter Test gegen echtes Supabase nötig (noch nie geschehen!).

## 4. Offene Anforderungen

### 4.1 NEU, höchste Priorität: Registrierung ohne E-Mail-Pflicht

**Anforderung:** Bei normalen Benutzerkonten ist die E-Mail **optional**. Registrierung ausschließlich mit Benutzername + Passwort muss möglich sein.

- Pflicht: eindeutiger Benutzername, Passwort, Passwort wiederholen. Optional: E-Mail, Anzeigename, Profilbild.
- Login mit Benutzername **oder** hinterlegter E-Mail.
- Konten ohne E-Mail: voller Funktionsumfang inkl. Cloud und Sync.
- Verfügbarkeitsprüfung Benutzername (live, entprellt; Regeln: 3–24 Zeichen `a-z0-9._-`, Groß/Klein egal, reservierte Namen wie admin/owner/support/scriptavelle/mhl sperren).
- Passwortstärke-Anzeige, Passwort anzeigen/verbergen (44-px-Touchziel, iPad-tauglich, `autocomplete="new-password"`/`username`).
- **Wiederherstellungscode** bei Registrierung ohne E-Mail (einmal anzeigen, kopieren/als Datei sichern, deutlicher Hinweis „sicher aufbewahren“; serverseitig nur als Hash; Einmalverwendung, danach neuer Code).
- E-Mail nachträglich hinzufügen (mit Bestätigung).
- Sichere Passwortwiederherstellung: per E-Mail-Link **oder** Benutzername + Wiederherstellungscode.
- Schutz vor automatisierten Registrierungen (Turnstile/hCaptcha – kostenlos, Schlüssel nötig – plus Ratenbegrenzung pro IP/Benutzername; bestehende Tabelle `rate_limits` nutzen).
- Serverseitige Authentifizierung, sichere Speicherung (Passwörter und Codes nur als Argon2id- oder bcrypt-Hash, nie im Klartext).
- Owner/Admin: bestätigte E-Mail **und** 2FA (TOTP) Pflicht → `is_admin()` zusätzlich an `aal2` und bestätigte E-Mail binden.

**Status: umgesetzt und getestet (lokaler Ersatz, nicht echtes Supabase).** Entscheidung und Details: `docs/ACCOUNTS.md`, Migration `supabase/migrations/20261208000003_accounts.sql`.

- Kein eigener Auth-Dienst, keine Edge Function, kein `service_role`: Geräte ohne E-Mail erhalten eine **anonyme Supabase-Sitzung** (`signInAnonymously`, CAPTCHA-fähig); die RPCs `register_username` / `login_username` / `recover_with_code` (security definer) verknüpfen sie mit dem Konto. Passwörter/Codes nur als bcrypt (pgcrypto) in `private.credentials`.
- Eigene Kontotabelle `public.accounts` (Benutzername, Rolle, Sperre); alle Fremdschlüssel und RLS laufen über `public.uid()` (Konto-ID aus der Sitzung, prüft Sperre, aktive Sitzung in `auth.sessions` und aal2 bei aktivem 2FA).
- E-Mail-Konten: normales `signUp` mit Benutzername in den Metadaten; Login per Benutzername oder E-Mail. E-Mail später hinzufügen: `begin_add_email` (Passwort) + `updateUser({email})`, Trigger macht die Gerätesitzung zur E-Mail-Identität.
- Verwaltungsrechte (`staff_role()`) nur mit E-Mail-Sitzung + bestätigter E-Mail + aal2 (TOTP). Ratenbegrenzung in `private.limits`, Audit-Log, Support-Freigaben (1–168 h, widerrufbar, protokolliert).
- Manuelle Einrichtung (Auftraggeber): anonyme Anmeldungen aktivieren, Turnstile-Schlüssel (optional, kostenlos), Migration 3 einspielen, ersten Owner per SQL setzen, pg_cron `select private.purge_stale()` → `DEPLOYMENT.md`.

### 4.2 Version 2.0 – Auftrag (Prioritäten laut Auftraggeber)

**P1**
- [x] 01 Analyse der Live-Seite mit Playwright (Intro 1./2. Besuch, alle Bereiche, Konsole, Netzwerk, Ladezeiten, SW/Cache, Breakpoints), Vorher-Screenshots nach `docs/screenshots/v1/`.
- [x] 04 Echtes Kontosystem: inkl. 4.1; Positionen: Startseite oben rechts [Anmelden][Kostenlos registrieren], Editor Profilsymbol oben rechts, Einstellungen „Mein Konto“, Bibliothek Cloud-Hinweis. Gastmodus bleibt vollständig. Übernahme-Dialog „Möchtest du deine bisherigen Dokumente und Favoriten in dein Konto übernehmen?“ (existiert, Text prüfen). Nicht als „fertig“ melden ohne echten Test gegen echtes Supabase.
- [x] 02/03 iPad-First + Schriftauswahl neu: Hochformat **Bottom Sheet** mit 3 Zuständen (≈30/55/88 %), Griff + Buttons, feste Kopfzeile, Suche, Kategorien ohne Abschneiden, **ein** Scrollbereich, bleibt beim Auswählen offen, Vorschau aktualisiert sofort, Seitennavigation passt sich an. Querformat: ein-/ausblendbare, vergrößerbare Seitenleiste, ggf. 2 Spalten. Schriftkarten (Name, echte Vorschau, Herz unabhängig von Auswahl, blauer Rahmen + Haken). Kategorien: Alle, Favoriten, Zuletzt, Natürlich, iPad-Handschrift, Apple-Pencil-Stil, Schülerhandschrift, Schnelle Mitschrift, Ordentlich, Unordentlich, Schreibschrift, Druckschrift, Klein und eng, Groß und locker, Mathematik. Favoriten sortierbar, zuletzt verwendete Schrift wiederherstellen. Vorschautext wählbar (Standard, eigener Dokumenttext, Alphabet, Zahlen/Mathe, eigener Text). Testgrößen je hoch/quer: 768×1024, 810×1080, 820×1180, 834×1194, 1024×1366, Split View, ab 375 px, Tastatur ein/aus, Home-Bildschirm. Touchziele ≥ 44 px, keine Hover-only-Funktionen, Safe Areas, `dvh`, Zustand beim Drehen erhalten.
- [x] Datensicherheit: bestehende lokale Dokumente bei allen Migrationen erhalten.

**P2**
- [x] 05 Cloud: zusätzlich Vorlagen, Farben, zuletzt verwendete Dokumente, Darstellungsoptionen syncen; Statusmeldungen inkl. „Synchronisierung fehlgeschlagen“ (prüfen, was schon da ist: `SyncBadge.tsx`).
  - Stand: Einstellungen-Sync (`user_settings`) umfasst Favoriten, zuletzt genutzte Schriften, Schreibprofile, Papiervorlagen, Schrift-Feinheiten, Vorschautext/-modus, Design, Bibliotheksansicht, Intro/Weihnachten; „Zuletzt verwendet“ ergibt sich aus den synchronisierten Dokumentdaten. Status „Synchronisierung fehlgeschlagen“ (Wortlaut angeglichen). **Neu:** Drei-Wege-Abgleich mit gespeichertem Ausgangsstand – auf einem Gerät entfernte Favoriten/Vorlagen/Profile kehren nicht mehr zurück (Unit-Test + Konto-E2E „Gleichzeitig: iPad entfernt Favorit, Mac ändert Einstellungen“). Konto-E2E 30/30 grün (lokaler Supabase-Ersatz).
- [x] 06 Bibliothek: Bereiche Zuletzt/Alle/Favoriten/Ordner/Vorlagen/Papierkorb, Sortierung Datum/Name, Raster/Liste, Miniaturen (vorhanden), Metazeile „Heute, 14:32 · 3 Seiten“, Long-Press-Kontextmenü auf dem iPad.
- [x] 07 Admin `/admin`: Rollen OWNER/ADMIN/SUPPORT/USER/GUEST serverseitig (Rollen-Tabelle + RLS + RPCs mit Protokoll), Benutzerverwaltung, sperren/entsperren, Sitzungen widerrufen (Edge Function mit service_role), Wartungsmodus/Ankündigungen/Feature-Flags (teils vorhanden), Weihnachtsmodus, Intro-Einstellungen, Supportanfragen, Fehlerberichte, Audit-Log, Systemstatus; nur echte Zahlen. Support-Freigabe einzelner Dokumente: zeitlich begrenzt, widerrufbar, protokolliert. Erster Owner nur per SQL/CLI (Anleitung), 2FA + bestätigte E-Mail Pflicht.
- [x] 08 **Intro neu:** Schullogo, MVCG, Schulname, Schulparodie („Hausaufgaben.exe“) **vollständig entfernen**. Erster Besuch 5–6 s: eleganter Einstieg → MHL Interactive → Stift schreibt „Scriptavelle“ (Stiftspitze exakt auf dem Pfad, vorhandene `introPen.ts` weiterverwenden) → Pause → Claim „Your words. / Your style.“ → weicher Übergang (vorhandener Flug in die Navi). Kurz 2,4–2,7 s (ruhiger, Schriftzug vollständig wahrnehmbar, kurzer Halt). Einstellungen: Vollständig/Kurz/Aus/Erneut abspielen; reduced motion; nicht bei Dokument-/Tabwechsel neu starten. Danach `introArt.ts`, Physik-Code und Logo-Hinweise in Doku entfernen bzw. aufräumen; Unit-Tests anpassen.

**P3**
- [x] 09 Handschrift: Regler Natürlichkeit, Schreibtempo, Neigung, Druck, Strichstärke, Wort-/Buchstabenabstand, Grundlinienschwankung; Presets (Saubere iPad-Mitschrift, Normaler Schultag, Schnelle Unterrichtsnotizen, Hektische Mitschrift, Klein kompakt, Lockere Schülerhandschrift, Ordentliche Mathematik, Persönliche Notizen); reproduzierbarer Seed je Dokument (vorhanden – prüfen); Glyphenprüfung äöüÄÖÜß, Zahlen, Satzzeichen, Mathe.
  - Umgesetzt: neue Einstellungen `speed`/`pressure` (0–100, 50 = bisheriges Schriftbild unverändert, Unit-Test), Engine: Tempo → Neigung, Helligkeit, Schwankungen; Druck → Strichstärke, Tintendichte. 8 benannte Presets als Karten, „Weitere Feinheiten“ (Unregelmäßigkeit, Größenvariation, Tinte), Variante als Zahlenfeld (1–999 999). Alte Sauberkeits-Presets → „eigen“. Wort-Lückenuntergrenze 0,7 × Leerzeichen.
  - Tests: `tests/unit/handwriting.test.ts` (12: Tempo/Druck-Wirkung, Migration, 8 Presets vollständig/reproduzierbar/innerhalb des Blatts, keine Wortberührung, Glyphenprüfung aller 42 Schriften für a–z, A–Z, 0–9, Satzzeichen und äöüÄÖÜß ohne Ersatzglyphe); E2E „Handschrift: Voreinstellung, Schreibtempo, Variante bleibt gespeichert“ auf Desktop, Smartphone, iPad (WebKit) grün.
- [x] 10 Mathe: `\pm \cdot \times \leq \geq \pi \alpha \Delta`, `x_{1,2}`, Mitternachtsformel als Testfall, Markdown/Unicode-Mathe, Gleichungssysteme, Log, Vektoren, Integrale, Summen; keine Zeilenüberschneidung (kariert/liniert); Erkennung abschaltbar; fehlerhafte Eingaben zerstören Text nicht.
  - Umgesetzt: Index/Exponent beginnen hinter der tatsächlichen Tinte des Grundzeichens (nicht nur hinter dem Vorschub); einfache Zeichen halten Mindestabstand zur Tinte des Vorgängers; Fallunterscheidung: Zeilen auf aufeinanderfolgenden Linien, Klammer umfasst genau die Zeilen (vorher symmetrisch zur Achse, zu hoch). Erkennung abschaltbar (Schalter vorhanden, jetzt getestet).
  - Tests: `tests/unit/math2.test.ts` (91): 21 Formeln aus dem Pflichtenheft in allen 42 Schriften ohne Fehler/Ersatzglyphe; keine Tintenüberlappung zwischen Zeichen einer Formel (Rasterung 0,12 pt, Schwelle 8 %, 3 Seeds, alle Schriften); keine Überschneidung zwischen Zeilen auf Liniert 7/8 mm und Kariert 5 mm; Erkennung an/aus; fehlerhafte Formeln lassen Text stehen.
- [x] 11 Export/Goodnotes iPad: Formate prüfen inkl. „Bearbeitbares Scriptavelle-Projekt“ (Import/Export-Datei), Ablauf Goodnotes über Web Share, Fallback-Download, Speicher bei langen Dokumenten.
  - Geprüft (E2E, Chromium Desktop/Smartphone + WebKit iPad, simuliert): 29-seitiges Dokument mit Formeln → PDF mit allen 29 Seiten (pdf-lib-Seitenzählung) in ≈ 1,2 s; PNG und JPG (Dateisignatur), alle Seiten als PNG-ZIP; Goodnotes „Ganzes Dokument als PDF“ und „Nur Handschrift (transparent)“ → Download-Fallback ohne Teilen-Menü. Teilen-Menü auf iPad: Safari verlangt direkte Nutzeraktion → „Jetzt teilen“-Knopf (vorhanden). Canvas-Grenze iOS (16 Mio. Pixel) wird eingehalten (Streifen-Rendering, dpi-Absenkung).
  - Projektdatei `.scriptavelle`: laut Auftraggeber vorerst nicht erforderlich. Grundlage (`src/export/project.ts`, `projectIO.ts`) liegt im Code, ist aber nicht in der Oberfläche sichtbar.
- [x] 15 Performance/PWA: Ladezeit (Hauptbundle ~800 kB aufteilen), Schriften, Splashscreen, sichere Updates ohne Datenverlust.

**P4**
- [x] 12 „Scriptavelle AI – Think it. Write it. – Demnächst verfügbar“: dezenter Eintrag Startseite + Editor, Infoansicht (Text siehe Auftrag), vorgefertigte, klar gekennzeichnete Demo („Erkläre mir exponentielles Wachstum“), keine echten KI-Aufrufe; Architekturkonzept `docs/AI_ARCHITECTURE.md` (OpenAI/Anthropic/Gemini, eigene API, MCP, Dokumente aus externen KI-Apps erstellen).
- [x] 13 Weihnachtsmodus: zentrale Konfiguration Auto (1.12.–6.1.)/An/Aus, Owner-Steuerung im Admin, Nutzer kann abschalten; dezent (Schnee in Intro, goldene Lichtpunkte, kleine Schneeflocke), nie im Editor/Export (außer optionaler Weihnachtsvorlage), leistungsschonend.
- [x] 14 Designsystem, Microinteractions, „Über Scriptavelle“ (Version 2.0, © 2026 MHL Interactive), Dark Mode prüfen.

**P5**
- [x] 16 Tests 1–7 (Gast, Konto, geräteübergreifend, iPad, Mathe, Admin, Stabilität 1/5/10/20 Seiten), Chromium + Firefox + WebKit, Screenshots je Größe visuell prüfen; klar „simuliert“ vs. „echtes Gerät“ kennzeichnen.
- [x] 18 Abschluss: Quellcode, `.env.example` ohne Geheimnisse, Migrationen, Setup- und Owner-Anleitung, Funktions- und Fehlerübersicht, Screenshots, ehrlicher Testbericht, manuelle Schritte, Projekt-ZIP, lokale Vorschau. **Keine Veröffentlichung ohne Freigabe.**

### 4.3 Sonstiges offen

- Zwei alte Commits (`aaf2770`, `6585575`) haben Autor `dev@localhost` → GitHub „Unverified“. Beheben nur per Historien-Neuschreibung + Force-Push auf `main` → **Entscheidung des Auftraggebers ausstehend**.
- Rechtstexte: Platzhalter ausfüllen (Auftraggeber), rechtliche Prüfung, AV-Verträge.
- Echtes Supabase-Projekt des Auftraggebers eingerichtet (08.12.2026, Region eu-west-1): 3 Migrationen, anonyme Anmeldung an, Passwort ≥ 8, Site-/Redirect-URLs, `pg_cron`-Aufräumen. Live-Test gegen das echte Projekt bestanden: Registrierung nur mit Benutzername (Chromium), Dokument-Sync, Anmeldung auf zweitem Gerät (WebKit), Kontolöschung; Testkonten danach entfernt. Offen: SMTP, Netlify-Variablen, Owner, Merge nach `main`.

## 5. Technische Entscheidungen (bisher)

- Lokal-first: IndexedDB ist die Quelle der Wahrheit auf dem Gerät; Sync lädt hoch/herunter, Konflikte erzeugen Konfliktkopien statt Überschreiben. Abmelden entfernt Kontodaten vom Gerät (geteilte iPads).
- Supabase nur mit anon-Schlüssel im Frontend; Sicherheit über RLS. `service_role` nie im Frontend.
- Kontolöschung: RPC `delete_my_account()` (security definer, löscht `auth.users`, Kaskade); Profilbild vorher per Storage-API entfernt.
- Intro: Modus wird in `public/boot.js` vor dem ersten Bild entschieden (`data-intro` am `<html>`), Intro ohne Suspense geladen (React-Suspense-Drosselung ~300 ms), Schlussflug richtet sich an Textbreite/Grundlinie des Navi-Schriftzugs aus.
- Netlify: `netlify.toml` mit CSP (`connect-src` erlaubt `*.supabase.co`), `no-cache` für `sw.js`/`index.html`/Manifest.

## 6. Fortschritt V2 / nächster Schritt

| Schritt | Stand |
| --- | --- |
| 01 Analyse + Vorher-Screenshots | erledigt (`docs/screenshots/v1/`) |
| 04 + 4.1 Kontosystem (Benutzername ohne E-Mail, Login Name/E-Mail, Wiederherstellungscode, E-Mail nachtragen, Geräte/Sitzungen, 2FA, Turnstile-Anbindung, Honigtopf) | erledigt, Konto-E2E 34/34, DB-Tests (3 Suiten) grün |
| 07 Verwaltung `/admin` (Überblick/Benutzer/Support/Betrieb/Fehler/Protokoll, Rollen, Sperren, Sitzungen, Weihnachts- und Intro-Vorgabe, Audit) | erledigt, im Konto-E2E geprüft (Owner + TOTP, Sperren/Entsperren, Audit) |
| 03 Schriftauswahl: iPad hoch/schmal = Bottom Sheet (30/55/88 %, Griff ziehen/antippen, Pfeiltasten, Wischen schließt, über der Tastatur), quer ≥ 900 px = Seitenleiste (300–680 px ziehbar, ab 560 px zweispaltig, ersetzt die rechte Leiste); Karten mit echter Vorschau, Herz unabhängig, blauer Rahmen + Haken, bleibt bei Auswahl offen, „↺ vorherige Schrift“; 15 Kategorien + weitere, Favoriten sortierbar, Zuletzt verwendet; Vorschautext Standard/Dokument/Alphabet/Zahlen-Mathe/eigener Text; neue Dokumente starten mit der zuletzt genutzten Schrift; Zustand bleibt bei Drehung | erledigt. Geprüft (WebKit, simuliert, keine echten Geräte): 768×1024, 810×1080, 820×1180, 834×1194, 1024×1366 je hoch und quer, Split View 375/507 px, Dunkelmodus, simulierte Bildschirmtastatur, Ziehen mit Maus. Neuer Gast-E2E-Test (Kategorie, Auswahl, Favorit, Neuladen) auf Desktop, Smartphone, iPad grün |
| 08 Intro neu ohne Schulbezug: MHL-Monogramm (silber, Lichtreflex) → Stift schreibt „Scriptavelle“ → „Your words. / Your style.“ → Wortmarke fliegt in die Navigation. Voll 5,55 s, kurz 2,55 s, reduzierte Bewegung nur Überblendungen (≈ 3 s / 1,7 s), Modi Automatisch/Vollständig/Kurz/Aus + „Erneut abspielen“, Owner-Vorgabe gilt ohne eigene Wahl (`introSet`), Schnee im Weihnachtsmodus. Schullogo-Daten (`introArt.ts`), Dialog und Einsturz-Physik entfernt | erledigt. Geprüft per Einzelbildern (WebKit, simuliert) 810×1080, 1194×834, 390×844, reduzierte Bewegung; Unit-Test prüft Dauer und Reihenfolge |
| 13 Weihnachtsmodus: Owner Auto (1.12.–6.1.)/An/Aus, persönlich abschaltbar (Einstellungen), Schnee oben auf Startseite und Bibliothek (Canvas, klickdurchlässig, pausiert im Hintergrund, bei reduzierter Bewegung stehend), Gruß passend zum Datum, Schnee im Intro; nie im Editor/Export | erledigt, im Browser geprüft (Editor ohne Schnee) |
| 12 Scriptavelle AI: `#/ai` „Think it. Write it. – Demnächst verfügbar“, gekennzeichnete Demo mit vorbereiteten Texten (keine KI-Aufrufe), „Beispiel in Handschrift öffnen“, Schalter `ai_teaser` (Migration 3), `docs/AI_ARCHITECTURE.md` | erledigt |
| 14 Über Scriptavelle: `#/ueber` (Version aus package.json = 2.0.0, © 2026 MHL Interactive, Schriften-/Lizenzübersicht, Open-Source-Liste), Links in Bibliothek, Einstellungen, Startseite; Dunkelmodus | erledigt |
| 06 Bibliothek: Navigation Übersicht / Zuletzt verwendet (gruppiert Heute, Gestern, 7 Tage, 30 Tage) / Alle Dokumente / Favoriten / Ordner / Vorlagen (Starter + eigene Papiervorlagen, löschbar) / Papierkorb; Sortierung Datum/Name/Erstellt/Eigene; Raster/Liste; Meta-Zeile „Heute, 14:32 · 3 Seiten“ (Seitenzahl lokal wie Vorschaubild); langes Drücken (Finger/Pencil) und Rechtsklick öffnen das Aktionsmenü, Menü bleibt im Bild | erledigt, E2E-Prüfung auf Desktop/Smartphone/iPad, langes Drücken per Touch (Chromium) geprüft |
| 09 Handschrift (Tempo, Druck, 8 Presets, Seed-Feld, Glyphenprüfung) | fertig, getestet |
| 10 Mathe (Abstände nach Tinte, Fallunterscheidung, Tests über alle Schriften) | fertig, getestet |
| 11 Export (PDF/PNG/JPG/ZIP/Goodnotes, 29 Seiten) | fertig, E2E auf 3 Profilen |
| 05 Sync (Drei-Wege-Abgleich Einstellungen) | fertig, Konto-E2E 30/30 |
| 15 Performance: Export (pdf-lib/fflate), Vorlagen-Scan, Handschrift-Editor bei Bedarf laden; Service Worker hält alle Teile offline vor | erledigt, Hauptbundle 824 → 348 kB (gzip 303 → 107 kB) |
| Datensicherheit: alte Datenbankversion (v2) mit alten Einstellungen wird verlustfrei übernommen | E2E-Prüfung auf 3 Profilen |
| 16 Abschlusstest: Lint, Build, 154 Unit-/Sync-Tests, 3 DB-Suiten, 45 Gast-E2E, 30 Konto-E2E, iPad-Screenshots `docs/screenshots/v2/` (WebKit simuliert); Firefox nicht verfügbar; Sync-Testgerüst an Sitzungspflicht angepasst | erledigt, `docs/TESTBERICHT.md` |
| 18 Abschluss: `DEPLOYMENT.md` (3 Migrationen, anonyme Anmeldung, Turnstile, Owner per SQL), `docs/OWNER.md`, `PROJECT_STATUS.md` (Funktionen, Grenzen, Einrichtung), Projekt-ZIP | erledigt |

Stand: Scriptavelle 2.0 abgeschlossen. Offen sind nur Schritte beim Auftraggeber (Supabase/Netlify einrichten, Rechtstexte, Tests auf echten Geräten, Freigabe für `main`) – siehe `PROJECT_STATUS.md`, „Was du selbst einrichten musst“. Das Projektformat `.scriptavelle` ist auf Wunsch zurückgestellt (Code vorhanden, nicht in der Oberfläche).
Diese Datei nach jedem größeren Schritt aktualisieren und committen/pushen (nur auf den V2-Branch).

## Qualitätsrunde: Einfügen aus ChatGPT, Tabellen, Schülerhandschrift (9. 12. 2026)

| Punkt | Stand |
| --- | --- |
| Fettschrift in Tabellen: Kopfzellen sind fett vorbelegt, `**Atom**` schaltete Fett bisher **aus** und ließ das schließende `**` als Text stehen (`styleRuns`, parse.ts). Jetzt wird Markdown-Fett mit dem Grundstil verknüpft statt umgeschaltet. Gilt für Fließtext und Zellen gleich, alte Dokumente werden beim Öffnen korrekt dargestellt (Text wird bei jedem Rendern neu gelesen) | erledigt, `tests/unit/paste-table.test.ts` |
| Echte Sternchen: `3 * 4`, `x**2`, maskierte `\*`, Inline-Code und Codeblöcke (```` ``` ````) bleiben wörtlich; HTML-Einfügen maskiert Sternchen/Unterstriche im Text, `<pre>` wird Codeblock, `|` in Zellen bleibt in der Zelle | erledigt, getestet |
| Tabellensatz neu: Schrift wie im Fließtext (nur notfalls ≥ 85 %), Spaltenbreiten aus Mindest-/Wunschbreite und Feinabstimmung auf möglichst wenige Zeilen, Umbruch je Zelle nach Innenbreite (inkl. Fettschrift, Neigung, Innenabstand), Zeilenhöhe nach der längsten Zelle, Rahmen danach; Wort + Satzzeichen bleiben zusammen; Seitenumbruch nur zwischen Tabellenzeilen, Rahmen je Seite; Leerzeile vor dem Folgeabsatz | erledigt, `tests/unit/table-layout.test.ts` (Mynerve und Gloria Hallelujah) |
| Schülerhandschrift: Buchstabenvarianten der Schrift (z. B. 4 Formen für „e“) reproduzierbar pro Wort, gleiche Buchstaben im Wort nie doppelt gleich; weniger Zittern einzelner Zeichen; Wortabstand pro Absatz statt pro Wort zufällig; Fett = mehr Druck (dunkler, kräftiger, etwas mehr Buchstabenabstand); Wörter rücken mit ihrer tatsächlichen Breite weiter, Größenschwankung beim Umbruch eingerechnet | erledigt, Stabilität getestet |
| Fehler unterwegs gefunden und behoben: angehängtes Satzzeichen am Zeilenende wurde als „überlanges Wort“ mit Bindestrich getrennt | behoben |
| Visuell geprüft (WebKit, iPad Pro 11 quer und hochkant): Einfügen als Markdown und als HTML-Tabelle, PDF- und PNG-Export, breitere Schrift nach dem Einfügen, Tabelle über 3 Seiten. Bilder: `docs/screenshots/tabelle-vorher-nachher.png`, `docs/screenshots/handschrift-absatz-vorher-nachher.png` | erledigt |
