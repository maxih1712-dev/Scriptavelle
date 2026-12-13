# Scriptavelle – Projektstatus

**Produkt:** Scriptavelle („Your words. Your style.“) · **Studio:** MHL Interactive
**Version:** 2.2.2 (vorbereitet) · **Stand:** 13.12.2026 · **Branch:** `claude/scriptavelle-v2` · Live auf `main`: 2.2.1 (vom Owner freigegeben)

> **2.2.0:** Radierbare Handschrift für Goodnotes (`docs/goodnotes/README.md`). Änderungen siehe [CHANGELOG.md](CHANGELOG.md),
> Arbeitsstand und Übergabe in [PROGRESS.md](PROGRESS.md). Jede Veröffentlichung auf `main` nur nach ausdrücklicher Freigabe des Owners.

## Kurzfassung

Scriptavelle 2.0 ist fertig entwickelt und automatisch getestet (Testbericht: [docs/TESTBERICHT.md](docs/TESTBERICHT.md)).

- **Gastmodus:** sofort einsatzbereit. Alles läuft lokal und offline, ohne Konto.
- **Konten, Cloud-Sync und Verwaltung:** vollständig gebaut und gegen echtes Postgres getestet. Aktiv werden sie erst, wenn ein eigenes Supabase-Projekt eingerichtet ist ([DEPLOYMENT.md](DEPLOYMENT.md), Abschnitt 0). Bis dahin zeigt die App sie ehrlich als „nicht eingerichtet“. Nichts wird simuliert.
- **Nicht geprüft:** echte Geräte (iPad, Goodnotes, Pencil) und Firefox.

## Funktionsübersicht (funktioniert, automatisch geprüft)

**Schreiben und Handschrift**
- Editor mit Markdown (Überschriften, fett, Listen, Tabellen) und automatischer Formelerkennung (TeX, Unicode, ChatGPT-Antworten).
- Handschriftlicher Formelsatz: Brüche, Wurzeln, Indizes, `\pm`, Gleichungssysteme, Fallunterscheidungen, Summen, Integrale, Vektoren, Logarithmen. Keine Überlappung auf liniertem oder kariertem Papier.
- 42 Schriften mit echter Vorschau, 15+ Kategorien, Favoriten (sortierbar), zuletzt verwendet, Vorschautext wählbar.
- iPad: Schriftauswahl als Bottom Sheet (hoch, 3 Stufen) bzw. als vergrößerbare Seitenleiste (quer).
- Handschrift-Regler: Natürlichkeit, Schreibtempo, Neigung, Druck, Strichstärke, Wort- und Buchstabenabstand, Grundlinienschwankung.
- 8 Voreinstellungen und eine reproduzierbare Variante (Seed) je Dokument.
- Eigene Handschrift mit Apple Pencil oder aus einer gescannten Vorlage.
- Papier: Formate A3–A6/Letter, liniert/kariert/blanko u. a., Farben, Ränder, eigene Papiervorlagen.

**Export**
- PDF (auch 29+ Seiten), PNG, JPG, mehrere Seiten als ZIP, transparenter Hintergrund, Zuschnitt, SVG.
- Goodnotes über das Teilen-Menü, mit Download als Fallback.

**Bibliothek**
- Bereiche Übersicht, Zuletzt (gruppiert), Alle, Favoriten, Ordner mit Unterordnern/Farben, Vorlagen, Papierkorb.
- Sortierung, Raster/Liste, Miniaturen, Meta-Zeile, Kontextmenü per langem Drücken, Drag-and-drop, Mehrfachauswahl.

**Konten** (benötigen Supabase)
- Registrierung mit Benutzername **ohne E-Mail** und Wiederherstellungscode, oder mit E-Mail.
- Anmeldung per Name oder E-Mail; E-Mail nachträglich hinzufügen.
- Passwort zurücksetzen per Mail oder Code.
- Geräte und Sitzungen verwalten, Zwei-Faktor (TOTP), Profilbild, Datenexport, Kontolöschung.
- Bot-Schutz: Turnstile (optional) und ein Honigtopf-Feld.

**Cloud-Sync**
- Synchronisiert Dokumente, Ordner, Favoriten, Einstellungen, eigene Handschriften und Vorlagen.
- Offline-Arbeit mit späterem Hochladen; bei Konflikten entsteht eine Kopie.
- Drei-Wege-Abgleich der Einstellungen.
- Statusanzeige inkl. „Synchronisierung fehlgeschlagen“.

**Verwaltung `#/admin`**
- Rollen Owner/Admin/Support, Benutzerliste, Sperren/Entsperren, Sitzungen beenden.
- Wartungsmodus, Ankündigung, Funktionsschalter, Weihnachtsmodus, Intro-Vorgabe.
- Supportanfragen und zeitlich begrenzte Dokument-Freigaben durch Nutzer.
- Fehlerberichte, Audit-Protokoll, Systemstatus. Nur echte Zahlen.

**Weiteres**
- Intro (vollständig, kurz oder aus; „Erneut abspielen“; reduzierte Bewegung).
- Weihnachtsmodus (automatisch 1.12.–6.1., persönlich abschaltbar, nie im Editor/Export).
- Scriptavelle-AI-Vorschau als gekennzeichnete Demo ohne KI-Aufrufe.
- Seite „Über Scriptavelle“, Dunkelmodus, PWA/offline, Rechtsseiten mit Platzhaltern.

**Bewusst ausgeblendet:** Das eigene Projektformat `.scriptavelle` (Code in `src/export/project*.ts`) ist vorerst zurückgestellt und in der Oberfläche nicht sichtbar.

## Architekturentscheidungen

- **Kein Framework-Wechsel**: React 19 + TypeScript + Vite bleiben. Next.js brächte für eine Canvas-/WASM-lastige Client-App keinen Vorteil.
- **Hash-Routing**: funktioniert ohne Server-Rewrites auf jedem statischen Hosting, offline im Service Worker und eingebettet.
- **Local-first**: Dokumente liegen in IndexedDB (ohne IndexedDB: Arbeitsspeicher und Hinweis „Nur in dieser Sitzung gespeichert“). Mit Konto werden sie zusätzlich synchronisiert.
- **Supabase** (Auth + Postgres + RLS) über `@supabase/supabase-js`, dynamisch geladen. Keine eigene Passwortspeicherung.
- **Kein Supabase-Storage**: eigene Handschriften werden als begrenzte Datenzeilen gespeichert. Das ist einfacher selbst zu hosten und zu testen.
- **Konflikte**: optimistische Versionierung über die RPC `save_document(p_base_version …)`. Bei Abweichung entscheidet niemand automatisch: Die lokale Fassung wird als Kopie gesichert, damit nie Text verloren geht.
- **Sync per Abfrage statt Realtime**: nach jeder Änderung (2,5 s verzögert), beim Fokus bzw. bei Netzrückkehr und alle 60 s. Das ist robust und braucht keine dauerhafte Verbindung.
- **Geteilte Geräte (Schul-iPads)**: Dokumente sind lokal nach Konto getrennt. Beim Abmelden werden lokale Kopien des Kontos entfernt; vorher wird vor ungesicherten Änderungen gewarnt.
- **Rollen nur serverseitig**: Owner/Admin/Support/Nutzer in `public.accounts`; Owner nur per SQL. Verwaltungsfunktionen sind `security definer`-RPCs mit Rangprüfung, verlangen bestätigte E-Mail + Zwei-Faktor und schreiben ins Audit-Protokoll.
- **Konten ohne E-Mail**: Benutzername + Passwort über eine anonyme Supabase-Sitzung, die mit dem Konto verknüpft wird; Passwort-Hash (bcrypt) und Wiederherstellungscode liegen im gesperrten Schema `private`. Details: `docs/ACCOUNTS.md`.
- **Einstellungs-Sync**: Drei-Wege-Abgleich mit gemeinsamer Basis, damit entfernte Favoriten nicht zurückkehren.
- **Intro ohne Schulbezug**: MHL-Monogramm → Stift schreibt „Scriptavelle“ → „Your words. / Your style.“ → Flug in die Navigation (voll 7,9 s, kurz 3,5 s). Das frühere Schullogo ist vollständig entfernt.
- **Bundle-Aufteilung**: Export (pdf-lib, fflate), Vorlagen-Scan und Handschrift-Editor werden erst bei Bedarf geladen; der Service Worker hält alle Teile für offline vor.
- **Ehrliche Grenzen**: Goodnotes erhält PDF/Bilder. Eine „eigene Handschrift“ entsteht nur aus selbst geschriebenen Buchstaben, nicht automatisch aus beliebigen Fotos. Funktionen ohne Backend werden als „nicht eingerichtet“ gezeigt.

## Testergebnisse (08.12.2026)

Kurz: Lint 0 Fehler · Build bestanden · 154 Unit-/Sync-Tests · 3 Datenbank-Suiten · 45 Gast-E2E · 30 Konto-E2E · alle grün. Details, Einschränkungen und manuelle Prüfliste: [docs/TESTBERICHT.md](docs/TESTBERICHT.md). Screenshots: `docs/screenshots/v2/` (WebKit, simuliert).

## Bekannte Probleme und Grenzen

- **Echtes Supabase-Projekt** (08.12.2026 eingerichtet): Registrierung ohne E-Mail, Sync, Anmeldung auf zweitem Gerät und Kontolöschung live geprüft. Noch nicht live geprüft: E-Mail-Registrierung und Mails (brauchen SMTP), Zwei-Faktor, Turnstile.
- **Keine echten Geräte, kein Firefox** (siehe Testbericht).
- **Kontolöschung** löscht direkt aus `auth.users` (security definer). Das klappt bei Standard-Supabase; falls nicht, ist eine Edge Function nötig (`DEPLOYMENT.md`, Abschnitt 3, Punkt 6).
- **Eigene Handschrift**: Grundversion. Kein Lernen aus Fließtext, keine Verbindungsstriche zwischen eigenen Buchstaben; fehlende Zeichen kommen aus der Standardschrift.
- **Goodnotes** erhält PDF/Bilder; die Schrift ist dort nicht als Stiftstrich bearbeitbar (Goodnotes bietet keine Schnittstelle).
- **Konflikte** werden nicht automatisch zusammengeführt: Es bleiben zwei Fassungen.
- **Griechische Buchstaben/Sonderzeichen** gibt es nur in wenigen Schriften; Ersatz aus der Schülerhandschrift.
- **Sync per Abfrage** (alle 60 s, bei Fokus und nach Änderungen), kein Echtzeit-Sync.
- **Rechtstexte** sind Muster mit Platzhaltern und keine Rechtsberatung.
- **Zwei alte Commits** (`aaf2770`, `6585575`) erscheinen auf GitHub als „Unverified“. Beheben ginge nur per Force-Push auf `main` – Entscheidung des Auftraggebers.

## Was du selbst einrichten musst

1. **Supabase-Projekt** (Free, Region Frankfurt) anlegen, die drei Migrationen einspielen, „Allow anonymous sign-ins“ einschalten, Redirect-URLs und eigenen SMTP-Versand eintragen (`DEPLOYMENT.md`, Abschnitt 0).
2. **Netlify-Umgebungsvariablen** setzen: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL`, optional `VITE_CONTACT_EMAIL`, `VITE_TURNSTILE_SITE_KEY`.
3. **Ersten Owner** per SQL festlegen und Zwei-Faktor einrichten ([docs/OWNER.md](docs/OWNER.md)); `pg_cron`-Aufräumen aktivieren.
4. **Rechtstexte** ausfüllen und prüfen lassen, AV-Verträge abschließen.
5. **Abnahme auf echten Geräten** (Liste im Testbericht, Abschnitt 3).
6. **Freigabe**: Branch `claude/scriptavelle-v2` nach `main` übernehmen. Netlify veröffentlicht dann automatisch.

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
| V2 (`claude/scriptavelle-v2`) | Scriptavelle 2.0: Konten ohne E-Mail, Verwaltung mit Rollen/2FA/Audit, Schriftauswahl für iPad, neues Intro, Bibliothek, Handschrift-Regler und Voreinstellungen, Mathe-Abstände, Export-Prüfung, Drei-Wege-Sync, Weihnachtsmodus, Scriptavelle-AI-Vorschau, „Über“, Performance |
