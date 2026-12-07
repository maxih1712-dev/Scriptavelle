# Scriptavelle – Projektstatus

**Produkt:** Scriptavelle („Make it yours.“ · „Your words. Your style.“) · **Studio:** MHL Interactive
**Version:** 1.1.0 (Plattform-Update) · **Stand:** 07.12.2026 · Hervorgegangen aus „Schreibblatt“ (Git-Tag `schreibblatt-v1`)

## Kurzfassung

Scriptavelle ist als Web-App/PWA veröffentlichungsreif **für den Gastmodus**. Alles läuft lokal und offline, ohne Konto.

Konten, Cloud-Sync und Admin sind vollständig implementiert und gegen echtes Postgres getestet. Sie werden aktiv, sobald MHL Interactive ein eigenes Supabase-Projekt anlegt und die Zugangsdaten einträgt (siehe [DEPLOYMENT.md](DEPLOYMENT.md)). Vorher zeigt die App Konto-Funktionen ehrlich als „nicht eingerichtet“. Nichts wird simuliert.

Vor der Veröffentlichung sind noch drei Dinge nötig:

- Rechtstexte ausfüllen und rechtlich prüfen lassen.
- Supabase einrichten.
- Echte Auth-Mails und Geräte manuell testen (siehe „Nächste Schritte“).

---

## Erledigt

| Bereich | Umsetzung | Wichtige Dateien |
| --- | --- | --- |
| **1 Branding** | Zentrale Marken-Konfiguration; Logo (Tinten-Quadrat mit kursivem S, Zeile, roter Punkt), Favicon, App-Icons, maskable Icon, Apple-Touch-Icon; Display-Schrift Instrument Serif; Design-Tokens hell/dunkel; Theme-Color je Modus | `src/branding/*`, `src/components/Brand.tsx`, `public/icons/*`, `src/index.css` |
| **2 Handschrift-Engine** | Hierarchisches Variationsmodell (Dokument → Zeile → Wort → Buchstabe); Stiftmodelle (Kuli, Füller mit Federbreite, Bleistift mit Körnung, Fineliner, Apple Pencil); HarfBuzz-Shaping mit Ligaturen, Stilsets und Gewichtsachse; mehrere Glyphvarianten; reproduzierbar per Seed | `src/engine/*` |
| **3 Bibliothek** | 42 Schriften (OFL/Apache) mit Kategorien, Lizenzen und Vorschau; Suche, Filter, „Zuletzt verwendet“, Favoriten (mit Konto synchronisiert), Schriftinfos, Feinabstimmung je Schrift; Import TTF/OTF; Admin kann Schriften ausblenden | `src/fonts/*`, `src/components/FontPicker.tsx` |
| **4 Editor** | Stil-Presets, eigene Presets; Text/Vorschau; Mathe-Leiste; Formel-Editor; automatische Formelerkennung mit Korrekturliste | `src/pages/Editor.tsx`, `src/components/SettingsPanel.tsx` |
| **5 Eigene Handschrift** | Zwei Wege: (a) Buchstaben mit Apple Pencil, Finger oder Maus zeichnen; (b) druckbare Vorlage mit Eckmarken → Foto → Entzerrung (Homographie) → Umrisse → Prüfansicht. Einwilligungsbestätigung („nur eigene oder genehmigte Handschrift, keine Unterschriften“) Pflicht und mit Zeitstempel gespeichert | `src/components/HandwritingCreator.tsx`, `src/components/TemplateWizard.tsx`, `src/handwriting/*` |
| **6 Papier** | Liniert, kariert, gepunktet, blanko, Millimeter, Cornell, Collegeblock, Korrekturrand, Farben; **A3, A4, A5, A6, US Letter**, hoch/quer; Seitenzahlen; eigene Papiervorlagen; automatischer Seitenumbruch ohne getrennte Formeln | `src/engine/paper.ts`, `src/engine/layout.ts` |
| **7 Mathe** | LaTeX-Teilmenge (Brüche, Wurzeln, Matrizen, Fallunterscheidungen, Integrale, Summen, Vektoren …); Chemie (`H2O`, `\ce{}`); handschriftlicher Formelsatz; Funktionsgraphen (```` ```graph ````) und Geometrie (```` ```geo ````) handgezeichnet; Einfügen aus ChatGPT (HTML/KaTeX/MathML) | `src/math/*`, `src/figures/*`, `src/engine/paste.ts` |
| **8 Export iPad/Goodnotes** | Vektor-PDF (druckoptimiert wählbar), PNG/JPG (150–600 dpi, transparent, Zuschnitt, Bereich), SVG, ZIP für mehrere Seiten, Web-Share-Menü (iPad: „In Goodnotes öffnen“), Zwischenablage. Ehrlich dokumentiert: Goodnotes übernimmt PDF/Bild, **keine bearbeitbaren Goodnotes-Striche** | `src/render/*`, `src/export/*`, `src/components/ExportDialogs.tsx` |
| **9 Konten** | Supabase Auth: Registrierung mit E-Mail-Bestätigung (Altersabfrage 16+/Eltern, Datenschutz-Kenntnisnahme), Login/Logout, Passwort vergessen/ändern, E-Mail ändern, Profil, Datenexport, Kontolöschung (Bestätigung durch Eintippen von „LÖSCHEN“); optional Google/Apple; Gastmodus; Gast-Dokumente werden erst nach Zustimmung übernommen | `src/backend/auth.ts`, `src/pages/AccountPage.tsx`, `src/components/Banners.tsx` |
| **10 Dashboard** | Ordner, Favoriten, Papierkorb (30 Tage), Suche, Raster/Liste, Zuletzt bearbeitet, Vorlagen-Start, Duplizieren/Verschieben; Autosave mit sichtbarem Status (Desktop Text, Smartphone Symbol), Notfallkopie in localStorage | `src/pages/Dashboard.tsx`, `src/data/docs.ts` |
| **11 Cloud-Sync** | Dokumente, Ordner, Favoriten, Presets, Papiervorlagen, Einstellungen, eigene Handschriften. Versionierung serverseitig; Konflikt → beide Fassungen bleiben erhalten („Konflikt – dieses Gerät“); Löschungen als Grabsteine; Versionsverlauf mit Wiederherstellen (bis 50 Versionen); offline weiterarbeiten, später synchronisieren; Konten auf geteilten Geräten getrennt | `src/backend/sync.ts`, `src/components/VersionsDialog.tsx` |
| **12 Eröffnungsanimation** | ca. 14 s beim ersten Besuch (Zeitleiste 13,9 s), danach Kurzfassung unter 2 s (Modus „Automatisch“). Eine GSAP-Zeitleiste: (1) das echte Logo des Martin-von-Cochem-Gymnasiums zeichnet sich grün auf Schwarz, mit geglätteten Linien, (2) Mauszeiger zögert natürlich, Fenster „Hausaufgaben.exe reagiert nicht mehr.“, Knöpfe reagieren auf Hover/Klick, (3) vorberechnete Physik: Turm kippt zuerst und reißt den Rest mit; Massen, Trägheit, gestaffeltes Umfallen, Kollisionen mit dem Schuttberg, Ausrollen, Bewegungsunschärfe, Staubpartikel, Zeitlupe, (4) grüne Teile verwandeln sich in das metallische MHL-Monogramm mit silbernen Linien und Lichtkante, (5) Stift schreibt „Scriptavelle“ exakt entlang der Mittellinien jedes Buchstabens (aus der Schrift erzeugt: `scripts/intro-pen-paths.mjs`), Claim „Your words. Your style.“, (6) Schriftzug fliegt passgenau in die Navigation. `public/boot.js` deckt die Seite vor dem ersten Bild ab; „Überspringen“/Esc; Einstellungen: Automatisch / Vollständig / Kurz / Aus, „Intro erneut abspielen“; `prefers-reduced-motion` = nur Überblendungen | `src/intro/*`, `public/boot.js` |
| **13 Landingpage** | Hero mit echtem Live-Blatt, interaktive Vorschau (eigener Text, Schrift, Stil), Stilvergleich, Funktionen, iPad/Goodnotes, Beispiele (Mathe-Graph, Cornell, Vokabeln), Vorteile, FAQ, Konto/Anmelden, Kontakt, Rechtliches. CTA „Jetzt losschreiben“. Keine erfundenen Bewertungen, Zahlen oder Logos | `src/pages/Landing.tsx`, `src/render/useHandRenderer.ts` |
| **14 PWA** | Manifest mit Shortcuts, Icons, Standalone; Service Worker (App-Hülle vorab, Schriften bei Bedarf oder alle auf Knopfdruck, Supabase nie gecacht); Offline-Editor; Update-Hinweis; Installationshinweise (iOS-Anleitung) | `public/manifest.webmanifest`, `src/pwa/*`, `vite.config.ts` |
| **15 Admin** | Statistik (nur Zählwerte), Fehlerberichte (ohne Nutzer-ID), Rückmeldungen, Feature-Flags, Wartungsmodus, Ankündigung, ausgeblendete Schriften, Version/Build-Zeit. Rechte serverseitig (`is_admin()`); **kein Zugriff auf private Dokumente** | `src/pages/AdminPage.tsx`, Migration |
| **16 Datenschutz/Sicherheit** | Datenminimierung (Fehlerberichte standardmäßig aus, keine Tracker, keine externen Ressourcen); RLS auf allen Tabellen; Größen- und Kontingentgrenzen; Ratenbegrenzung für Rückmeldung/Fehlerbericht; Datenexport und Löschung; Rechtsseiten als Mustertext mit markierten Platzhaltern; geprüfte CSP | `supabase/migrations/*`, `src/pages/LegalPage.tsx`, `deploy/_headers.example` |
| **17 Architektur** | Zentrale Konfiguration (`src/branding/brand.ts`, `src/backend/config.ts`), `.env.example`, keine Geheimnisse im Code; Supabase wird nur geladen, wenn konfiguriert | – |
| **18 Unabhängigkeit** | Kein Laufzeitbezug zu Claude; README, DEPLOYMENT (Zugangsdaten-Liste, Migrationen, Hosting, Monitoring, Backups), CI-Workflow | `README.md`, `DEPLOYMENT.md`, `.github/workflows/ci.yml` |
| **19 QA** | Unit-, Integrations-, Datenbank- und E2E-Tests (siehe unten) | `tests/*`, `supabase/tests/*` |

## Architekturentscheidungen

- **Kein Framework-Wechsel**: React 19 + TypeScript + Vite bleiben. Next.js brächte für eine Canvas-/WASM-lastige Client-App keinen Vorteil.
- **Hash-Routing**: funktioniert ohne Server-Rewrites auf jedem statischen Hosting, offline im Service Worker und eingebettet.
- **Local-first**: Dokumente liegen in IndexedDB (ohne IndexedDB: Arbeitsspeicher und Hinweis „Nur in dieser Sitzung gespeichert“). Mit Konto werden sie zusätzlich synchronisiert.
- **Supabase** (Auth + Postgres + RLS) über `@supabase/supabase-js`, dynamisch geladen. Keine eigene Passwortspeicherung.
- **Kein Supabase-Storage**: eigene Handschriften werden als begrenzte Datenzeilen gespeichert. Das ist einfacher selbst zu hosten und zu testen.
- **Konflikte**: optimistische Versionierung über die RPC `save_document(p_base_version …)`. Bei Abweichung entscheidet niemand automatisch: Die lokale Fassung wird als Kopie gesichert, damit nie Text verloren geht.
- **Sync per Abfrage statt Realtime**: nach jeder Änderung (2,5 s verzögert), beim Fokus bzw. bei Netzrückkehr und alle 60 s. Das ist robust und braucht keine dauerhafte Verbindung.
- **Geteilte Geräte (Schul-iPads)**: Dokumente sind lokal nach Konto getrennt. Beim Abmelden werden lokale Kopien des Kontos entfernt; vorher wird vor ungesicherten Änderungen gewarnt.
- **Admin-Rechte nur serverseitig**: Tabelle `admins`, nur per SQL bzw. `service_role` beschreibbar; Admin-Daten nur über `security definer`-Funktionen mit `is_admin()`-Prüfung.
- **Schullogo in der Eröffnung:** echtes Logo des Martin-von-Cochem-Gymnasiums, aus der bereitgestellten Grafik vektorisiert (Mittellinien + exakte Potrace-Umrisse). Die Rechte liegen bei der Schule – vor öffentlicher Bewerbung Zustimmung einholen.
- **Ehrliche Grenzen**: Goodnotes erhält PDF/Bilder. Eine „eigene Handschrift“ entsteht nur aus selbst geschriebenen Buchstaben, nicht automatisch aus beliebigen Fotos. Funktionen ohne Backend werden als „nicht eingerichtet“ gezeigt.

## Testergebnisse (07.12.2026)

| Suite | Befehl | Ergebnis |
| --- | --- | --- |
| Lint | `npm run lint` | 0 Fehler, 44 Hinweise (React-Compiler-Regeln, ungenutzte catch-Parameter; kein Funktionsfehler) |
| Typen + Build | `npm run build` | bestanden |
| Unit/Integration | `npm test` | **40 bestanden** (10 weitere nur mit Postgres, s. u.): Engine mit echtem HarfBuzz, Zufall, Funktionsterme, Grafiken, Formel-Parser, Homographie, Seitenauswahl, Einstellungen inkl. Intro-Modus-Migration, Intro-Geometrie und deterministische Einsturz-Physik |
| Zwei-Geräte-Sync | `SCRIPTAVELLE_TEST_PG=1 npm test` | **10 bestanden**, gegen echtes Postgres 16 mit RLS als Rolle `authenticated`: Hochladen/Herunterladen, Änderungen übernehmen, Konflikt mit Kopie, Ordner/Favoriten/Papierkorb, endgültige Löschung, Einstellungen zusammenführen, offline arbeiten → später hochladen, Gast-Übernahme nach Zustimmung, Handschriften, Kontentrennung |
| Datenbank | `npm run test:db` | **64 Prüfungen bestanden**: Unterordner/Ordnerkreise, Ordnerfarben, Anheften, Profilbild-Speicher nur für das eigene Konto, RLS (fremde Daten unsichtbar/unveränderbar), Admin-Schranken, Kontingente, Größenlimits, Versionen, Konflikte, Ratenbegrenzung, Export, Kontolöschung |
| End-to-End | `npm run build && npm run test:e2e` | **30 bestanden** (je 10 in Chromium Desktop, Chromium Smartphone, WebKit iPad): Eröffnung + Überspringen + einmal pro Sitzung, Landingpage mit echter Engine, „Jetzt losschreiben“, Autosave über Neuladen, echter PDF-Download, Bibliothek + Suche, ehrlicher Gastmodus, Rechtsseiten, Dunkelmodus, keine Seitenfehler |
| Konten End-to-End | `npm run test:e2e:account` | **15 bestanden**, iPad (WebKit) + Mac (Chromium) gegen den lokalen Supabase-Ersatz: Gastdokument → Registrierung mit Bestätigungsmail (Login vorher gesperrt) → Übernahme der Gastdaten, Begrüßung + Avatar-Menü, Dokument erscheint auf dem zweiten Gerät, Bearbeiten in beide Richtungen, Favoriten/Schreibprofil, Offline-Bearbeitung mit späterem Upload, gleichzeitige Änderung → Konfliktkopie, fremdes Konto sieht nichts, Passwort vergessen/neu, Profilbild, Datenexport, Kontolöschung, Abmelden entfernt Kontodaten vom Gerät |
| Intro-Aufnahme | Playwright-Video + Einzelbilder | in Echtzeit aufgenommen und Bild für Bild geprüft (Desktop, 810 × 1080, 1080 × 810): Zeichnen, Dialog, Einsturz, MHL, Schreiben, Flug in die Navigation; Bildzeiten p50 16,7 ms / p95 33 ms (Headless). Live auf Netlify gemessen (frischer Besuch, Chromium und WebKit): voll – Seite nach 14,2 s sichtbar, Intro nach 14,9–15,0 s beendet; kurz – Seite nach 1,4 s sichtbar, Intro nach 1,9–2,0 s beendet. Schlussflug landet deckungsgleich auf dem Navi-Schriftzug (Textbreite/Grundlinie, auch 810 × 1080) |
| iPad-Größen | Playwright-Screenshots | 810 × 1080 und 1080 × 810: Startseite, Bibliothek, Editor (Seitenleisten einklappbar, Fokusmodus), Konto, Einstellungen |
| Offline/PWA | manuell mit Playwright | Service Worker aktiv; Editor startet offline (auch ohne vorherigen Editor-Besuch); 42/42 Schriften offline speicherbar |
| CSP | manuell mit Playwright | empfohlene Policy ohne Verstöße (Landing, Editor, PDF, Export-Dialog) |

## Bekannte Probleme und Grenzen

- **Auth gegen echten Supabase-Auth-Server nicht automatisch getestet**: Getestet wird gegen einen selbst geschriebenen lokalen Ersatz (`dev/local-supabase/`), der die von der App genutzten Auth-/Storage-Aufrufe nachbildet – nicht gegen GoTrue selbst. Datenbank, RLS und Sync sind gegen echtes Postgres getestet; die Auth-Aufrufe sind Standard-`supabase-js`. Registrierung, Mails, Passwort-Reset und OAuth **vor dem Start manuell prüfen**.
- **Kontolöschung** löscht direkt aus `auth.users` (security definer). Das klappt bei Standard-Supabase. Falls nicht, ist eine Edge Function nötig (siehe DEPLOYMENT.md, Abschnitt 3.6).
- **Eigene Handschrift**: Grundversion. Buchstaben werden gezeichnet oder aus einer Vorlage gescannt; kein Lernen aus Fließtext, keine Verbindungsstriche zwischen eigenen Buchstaben. Fehlende Zeichen kommen aus der Standardschrift.
- **Goodnotes**: Import als PDF/Bild; die Schrift ist dort nicht als Stiftstrich bearbeitbar (Goodnotes bietet dafür keine Schnittstelle).
- **Konflikte** werden nicht automatisch zusammengeführt: Es bleiben zwei Fassungen, die man selbst vergleicht.
- **WebKit-E2E** nur lokal, in CI nur Chromium (WebKit braucht zusätzliche Systempakete).
- **Hauptbundle** ca. 790 kB (pdf-lib, HarfBuzz-Anbindung); später weiter aufteilbar. Wird vom Service Worker nach dem ersten Besuch lokal geliefert.
- **Griechische Buchstaben/Sonderzeichen** gibt es nur in wenigen Schriften; Ersatz aus der Schülerhandschrift.
- **Rechtstexte** sind Muster mit Platzhaltern und keine Rechtsberatung.

## Benötigte Zugangsdaten (von MHL Interactive bereitzustellen)

Vollständige Liste mit Ablageort: [DEPLOYMENT.md → Abschnitt 1](DEPLOYMENT.md#1-benötigte-konten-und-zugangsdaten). Kurz:

- Supabase-Projekt: URL, anon-Schlüssel, DB-Passwort; `service_role` nur im Passwortmanager.
- SMTP-Zugang.
- Optional Google- bzw. Apple-OAuth.
- Hosting-Konto, Domain.
- Kontaktadresse und Impressumsangaben.

## Nächste Schritte

1. Supabase-Projekt (Free, EU-Region) anlegen, **beide** Migrationen einspielen, SMTP und Redirect-URLs setzen, Umgebungsvariablen in Netlify eintragen – Schritt für Schritt in DEPLOYMENT.md, Abschnitt 0.
2. Platzhalter in Impressum, Datenschutz und Nutzungsbedingungen ausfüllen und juristisch prüfen lassen; AV-Verträge abschließen.
3. Optional eigene Domain bei Netlify (HTTPS kommt automatisch); `netlify.toml` enthält bereits die Sicherheits-Header.
4. Manueller Abnahmetest mit echten Konten und Geräten (Liste in DEPLOYMENT.md, Abschnitt 7), besonders auf iPad: Goodnotes-Import, Installation, Offline.
5. Optional später:
   - Realtime-Sync;
   - Konflikt-Vergleichsansicht;
   - weitere Glyphvarianten für eigene Handschriften;
   - Aufteilung des Hauptbundles;
   - WebKit-E2E in CI.

## Verlauf

| Commit | Inhalt |
| --- | --- |
| `0cc5159` | Stand vor dem Scriptavelle-Update (Schreibblatt) |
| `d44c970` | S1 Handschrift-Engine: hierarchisches Schreibmodell, Stiftmodelle |
| `b394366` | S2 Schriftbibliothek, Favoriten, Presets |
| `6834e96` | S3 Papier, Mathe-Grafiken, SVG-Export, druckoptimierte PDF |
| `206e59a` | S3 Handschrift aus Vorlage (Scan, Entzerrung, Einwilligung) |
| `e7ba555` | S4 Dokumentenbibliothek, Dashboard, Router, Autosave, Design-Tokens |
| `a8bd204` | S5 Supabase-Backend, Konten, Cloud-Sync, Versionsverlauf, Admin |
| `bdea5ae` | S6 Branding, PWA, Landingpage, Rechtsseiten, Eröffnungsanimation |
| S7 | Tests (Unit/E2E), Formate A3/A6/Letter, Smartphone-Kopfzeile, Doku, CI |
| `c2513f9` | Plattform: Unterordner, Ordnerfarben, Anheften, Profilbilder, lokaler Supabase-Ersatz |
| `8e7891b` | Konto-UI, Speicherstatus, neue Bibliothek (Ordnerbaum, Drag-and-drop, Mehrfachauswahl) |
| `0d4b193` | Konto-Tests, Passwort-Reset, Fokusmodus, größere Schriftproben |
| `d616ab4` | Intro neu: Einsturz-Physik, metallisches MHL, echter Schreibpfad, Kurzfassung |
| `61ba6e9` | Datenschutz präzisiert, Einrichtungsanleitung Supabase Free + Netlify, Version 1.1.0 |
| `7f09694`, `5e50ba7` | Intro: schnellerer Start, deckungsgleiche Landung in der Navigation, 13,9-s-Zeitleiste, Schrift-Preload |
