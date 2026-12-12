# Scriptavelle 2.1.0 – Abschlussbericht Release-Kandidat

Stand: 12.12.2026 · Branch `claude/scriptavelle-v2` · Live (`main`) unverändert 2.0.0 (`a687324`)

> Nichts davon ist veröffentlicht. Kein Merge oder Push auf `main`, keine Live-Migration, kein
> manuelles Produktiv-Deployment und keine kostenpflichtige Buchung ohne ausdrückliche Freigabe.

---

## 1 · Was erledigt wurde (Blöcke A–F)

| Block | Inhalt | Commit |
|---|---|---|
| A | Startlogik (Wiederkehrer direkt in die Übersicht, Intro nicht in jeder Sitzung), Demo wird übernommen, Markenhinweis „MHL Interactive · Part of MINT-Cochem“ | `5046e22`, `8bee07c` |
| Design System 1.0 | `docs/DESIGN_SYSTEM.md`: Farben, Typografie, Komponenten, Bewegung, Corporate Language, geprüfte Kontraste | `11a4d92` |
| B | Übersicht mit Schnellstart, Scriptavelle Quick („Text einfügen“ → genau ein Dokument), Goodnotes-Schnellteilen, iPad-/Handy-Leiste | `2b40793` |
| C | Home-Bildschirm-Anleitung an den passenden Stellen, Sicherung und Wiederherstellung, Offline-Update ohne Datenverlust | `d5bc045` |
| D | Registrierung vereinfacht (nur Benutzername + Passwort Pflicht), Rücksprung nach Anmeldung, Gastdaten-Übernahme mit Auswahl, keine Duplikate, geteilte iPads, ehrlicher Sync-Status, Speicherfehler-Rettung | `bab34e4` |
| E | Tabellenkopf auf Folgeseiten, Wortzähler nur sichtbare Wörter, „Formatierung optimieren“, Werkzeugleiste ≤ 2 Zeilen, Touch-Ziele 44 px, Fokusmodus ohne Hover | `f3afef2` |
| F1 | Fachordner mit Standard-Schreibprofil (Priorität: bewusste Auswahl > Fachprofil > persönlicher Standard > Werkseinstellung, Fallback bei gelöschtem Profil) | `e3fd90f` |
| F2 | KI-Plan nur als Dokument (`docs/AI_ARCHITECTURE.md`), Version 2.1.0, `CHANGELOG.md` | `8d8a9b2` |
| F3 | Gesamttest, Touch-Ziele der Übersicht, Vorher/Nachher, dieser Bericht | siehe Log |

Bewusst **nicht** gebaut: eigene `.goodnotes`-Datei (§09), aktive KI-Funktion (§14B), neue Servermigration.

## 2 · Vorher/Nachher (iPad Pro 11, WebKit, quer und hoch)

Vorher = 2.0.0 (`a687324`), Nachher = 2.1.0-RC. Beide gegen dieselbe lokale Testumgebung gebaut.
Dateien: `docs/screenshots/v2.1/`.

| Ansicht | Vorher | Nachher | Unterschied |
|---|---|---|---|
| Übersicht | `vorher-uebersicht-quer.jpg` | `nachher-uebersicht-quer.jpg` | „Text einfügen“ und „Neues Blatt“ ganz oben; Hinweis auf den Home-Bildschirm statt großem Kontobanner |
| Home-Bildschirm-Anleitung | `vorher-homebildschirm-quer.jpg` (gab es nicht) | `nachher-homebildschirm-hoch.jpg` | Schritt-für-Schritt-Anleitung, Hinweis für schulverwaltete iPads |
| Registrierung | `vorher-registrierung-quer.jpg` | `nachher-registrierung-quer.jpg` | Optionale Felder eingeklappt; „Kostenlos registrieren“ ohne Scrollen sichtbar |
| Mehrseitige Tabelle, Seite 2 | `vorher-tabelle-seite2-hoch.jpg` | `nachher-tabelle-seite2-hoch.jpg` | Kopfzeile „Atom · Ion“ wird wiederholt; Wortzähler 246 statt 435 (keine `|`, `---`, `#`) |

## 3 · Testergebnisse (alle am 12.12.2026 mit dem aktuellen Stand ausgeführt)

| Prüfung | Ergebnis |
|---|---|
| `npm run build` | erfolgreich |
| `npx tsc -b` | ohne Fehler |
| `npm run lint` | 0 Fehler (nur Warnungen, unverändert aus 2.0) |
| `npx vitest run` | 209 bestanden, 11 übersprungen (DB-abhängige Tests, separat ausgeführt) |
| Sync-Tests gegen echtes Postgres 16 | 11/11 |
| `npm run test:db` (RLS, Konten, 2FA, Sperren) | alle „ok“ |
| `npm run test:e2e` – Chromium Desktop, Chromium Smartphone, WebKit iPad | alle bestanden (u. a. Testfall 2 Chemie-Tabelle, Testfall 3 Werkzeugleiste, Fachordner, alte Datenbankversion) |
| `npm run test:e2e:account` gegen lokale Testumgebung (frische Datenbank, frischer Build) | alle Konto-Prüfungen bestanden |
| iPad-Matrix WebKit + Chromium: 320, 375, 507, 592, 678, 694, 804, 834, 1024, 1180, 1366 px; Registrierung mit Bildschirmtastatur | 72/72 |
| Telefon-Matrix 320/375/390/430 (Leiste ≤ 2 Zeilen, Schriftknopf, Tippziele, letzte Zeile sichtbar) | 48/48 |
| Prüfskripte Block B/C/E (Einfügen, Start, Sicherung, Goodnotes, Formatierung) | 10 + 13 + 21 + 13 + 16, alle grün |

Unterwegs gefunden und behoben (Auswahl): Neuladen im Editor mit Konto zeigte „Dokument nicht gefunden“;
fehlgeschlagener Nachlade-Import führte zu leerem Bildschirm; Schriftknopf auf Telefonen ausgeblendet;
Touch-Ziele unter 44 px in Editor-Leiste und Übersicht; Fokusmodus-Leisten nur per Hover erreichbar.

**Nicht geprüft:** echtes iPad, echtes Goodnotes, Apple Pencil, Firefox. Das bleibt der Gerätetest (Abschnitt 5).

## 4 · Technik, Kosten, Rückweg

- **Branch:** `claude/scriptavelle-v2` (gepusht). **Version:** 2.1.0 (`package.json`, über `__APP_VERSION__` im Build).
- **Neue Module:** `src/data/authReturn.ts`, `src/data/prefsOwner.ts`, `src/data/folderProfiles.ts`, `src/lazyPage.tsx`,
  `src/engine/wordcount.ts`, `src/engine/tidy.ts`, `src/data/quick.ts`, `src/data/backupFormat.ts`, `src/data/backup.ts`,
  `src/components/InstallGuide.tsx`, `src/components/PasteSheet.tsx`, `src/components/BackupUi.tsx`, `src/export/goodnotes.ts`.
- **Server:** keine neue Migration. Fachordner-Profile liegen in den persönlichen Einstellungen (`user_settings`), die schon synchronisiert werden.
- **Kosten:** 0 €. Keine neuen Dienste, keine Buchung, keine KI-Anfragen.
- **Rückweg:** `main` bleibt bis zur Freigabe auf `a687324`. Nach einer Veröffentlichung: in Netlify den vorherigen
  Deploy wieder veröffentlichen oder den Merge-Commit per `git revert` rückgängig machen. Keine Datenbank-Rücknahme nötig.
- **Bekannte Grenze:** Ein Gerät, das noch die alte 2.0 im Cache hat, kennt `folderProfiles` nicht. Speichert es
  Einstellungen, kann ein Fachprofil verloren gehen. Dokumente sind davon nicht betroffen. Das Profil lässt sich neu zuweisen.

## 5 · Entscheidung

**Gerätetest offen.** Automatisch ist alles grün. Vor der Freigabe sollte einmal auf einem echten iPad geprüft werden:

- [ ] Safari hoch und quer: Übersicht, „Text einfügen“ aus der Zwischenablage (mit Tabelle aus ChatGPT/Word)
- [ ] „Zum Home-Bildschirm“ nach Anleitung, Start als Web-App, offline öffnen (Flugmodus)
- [ ] Split View neben Goodnotes (½ und ⅓), Slide Over
- [ ] „Für Goodnotes teilen“ als PDF und als PNG; in Goodnotes mit dem Lasso verschieben
- [ ] Registrierung mit Bildschirmtastatur, Abmelden, erneut Anmelden – keine Duplikate
- [ ] Zweites Gerät: Synchronisierung eines Dokuments und eines Fachordner-Profils
- [ ] Apple Pencil: eigene Handschrift erstellen
- [ ] Mehrseitige Tabelle als PDF exportieren: Kopfzeile auf Seite 2

## 6 · Ankündigung für Schülerinnen und Schüler (Vorschlag)

> **Scriptavelle 2.1 ist da.**
> Text einfügen, fertig: Mit „Text einfügen“ wird aus der Zwischenablage direkt ein Blatt – auch mit Tabellen und Formeln.
> Lange Tabellen bekommen auf jeder Seite wieder ihre Kopfzeile. Ordner können jetzt ein eigenes Schreibprofil haben,
> zum Beispiel Mathe kariert und Geschichte liniert. Leg Scriptavelle auf deinen Home-Bildschirm, dann startet es mit
> einem Tipp und funktioniert auch offline. Ein Konto brauchst du nicht. Wenn du eins willst, reichen Benutzername und Passwort.

## 7 · Design-Handbuch

[`docs/DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) – Corporate Design System 1.0 mit Corporate Language, Werkzeugleiste je Breite,
Touch-Größen und den automatisch geprüften Zuständen.
