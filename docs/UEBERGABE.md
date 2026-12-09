# Scriptavelle – Übergabe-Dokument für Entwickler oder eine andere KI

Stand: 9. Dezember 2026 · Version 2.0.0

Mit diesem Dokument kann ein anderer Entwickler oder eine andere KI ohne Vorwissen an Scriptavelle weiterarbeiten. Es erklärt, wo der Code liegt, welche Server und Dienste es gibt, wo welche Daten gespeichert sind, wie getestet und veröffentlicht wird, was offen ist und welche Regeln der Eigentümer festgelegt hat.

> **Geheimnisse stehen hier absichtlich nicht drin.** Passwörter, Access-Tokens, der `service_role`-Schlüssel und das SMTP-Passwort gehören nie in den Code, in dieses Dokument oder in einen Chat. Der Eigentümer trägt sie selbst in die Oberflächen der Dienste ein.

---

## 1. Was ist Scriptavelle?

Scriptavelle ist eine Web-App (PWA): Getippter Text wird als realistische Handschrift auf Papier gesetzt. Dazu gehören Editor, eigene Handschriften (Vorlage scannen), Schriftenbrowser, Mathe und Figuren sowie Export als PDF, PNG, JPG, ZIP und für Goodnotes. Schwerpunkt ist das iPad, die App läuft aber auch auf Desktop und Smartphone.

- **Local-first:** Alles funktioniert ohne Konto. Die Daten liegen dann nur im Browser des Geräts.
- **Optional mit Konto:** Ein Konto braucht nur Benutzername und Passwort, eine E-Mail ist freiwillig. Damit werden die Daten über Supabase zwischen Geräten synchronisiert.
- **Sprache der Oberfläche und Doku:** Deutsch.

## 2. Alle Orte und Dienste auf einen Blick

| Was | Wo | Kosten | Wofür |
| --- | --- | --- | --- |
| **Quellcode** | GitHub: `https://github.com/maxih1712-dev/scriptavelle` | kostenlos | Repository. `main` ist live, entwickelt wird auf `claude/scriptavelle-v2`. |
| **Hosting (Website)** | Netlify, Site `scriptavelle` → `https://scriptavelle.netlify.app/` | kostenloser Tarif | Baut bei jedem Push auf `main` automatisch (`npm run build`, Ordner `dist`). |
| **Backend (Konten, Sync, Datenbank)** | Supabase-Projekt `jifmpqiiingqrxvkpqvt`, `https://jifmpqiiingqrxvkpqvt.supabase.co`, Region **eu-west-1 (Irland)**, Postgres 17 | kostenloser Tarif | Auth (GoTrue), Datenbank mit Row Level Security, Storage für Profilbilder |
| **E-Mail-Versand** | Gmail-SMTP (`smtp.gmail.com`, Port 587) mit einem eigenen Gmail-Konto für Scriptavelle und einem Google-App-Passwort | kostenlos | Bestätigungs-, Passwort- und E-Mail-Änderungs-Mails. Absendername „Scriptavelle“. Die Absenderadresse steht in Supabase → Authentication → SMTP. |
| **CAPTCHA (optional)** | Cloudflare Turnstile | kostenlos | Im Code vorbereitet, **live derzeit aus** (`security_captcha_enabled = false`). |
| **KI** | – | – | Nur Architektur und Vorschau (`docs/AI_ARCHITECTURE.md`). **Keine produktiven KI-Anfragen** aktivieren. |

Kostenpflichtige Dienste kommen nur mit ausdrücklicher Zustimmung des Eigentümers dazu. Er möchte alles kostenlos halten.

### Netlify-Umgebungsvariablen

Eintragen unter Site configuration → Environment variables. Danach muss die Seite neu gebaut werden.

| Name | Wert |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://jifmpqiiingqrxvkpqvt.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Öffentlicher anon-Schlüssel (Supabase → Project Settings → API Keys → „anon / public“). Er darf ins Frontend, weil RLS die Daten schützt. |
| `VITE_SITE_URL` | `https://scriptavelle.netlify.app/` |
| optional `VITE_TURNSTILE_SITE_KEY` | Turnstile-Site-Key, falls das CAPTCHA eingeschaltet wird |

Fehlen die Supabase-Variablen, läuft die App automatisch im reinen Gastmodus (lokal), ohne Fehler. Der `service_role`-Schlüssel darf **niemals** ins Frontend oder in Netlify-Variablen mit dem Präfix `VITE_`.

## 3. Wo welche Daten gespeichert sind

### 3.1 Im Browser des Nutzers (immer, auch ohne Konto)

| Speicher | Name | Inhalt |
| --- | --- | --- |
| IndexedDB | Datenbank `schreibblatt` (Version 3) | Stores `docs` (Dokumente), `folders` (Ordner), `fonts` (hochgeladene Schriften), `handwriting` (eigene Handschriften), `meta` (Verwaltungsdaten) |
| localStorage | `schreibblatt.v1` | Einstellungen und Voreinstellungen |
| localStorage | weitere Schlüssel | Kontozwischenspeicher, Avatar-Cache, Remote-Config-Cache, Sync-Basisstand der Einstellungen (`src/backend/auth.ts`, `sync.ts`, `remoteConfig.ts`) |
| Service Worker | `src/pwa/sw-template.js` | Offline-Cache der App-Dateien |

Der historische Name „schreibblatt“ darf **nicht** umbenannt werden, sonst gehen die vorhandenen Daten der Nutzer verloren. Migrationen der lokalen Daten stehen in `src/data/migrate.ts`.

### 3.2 In Supabase (nur bei angemeldeten Konten)

Das Schema steht vollständig in `supabase/migrations/`, in dieser Reihenfolge einzuspielen:

1. `20261206000001_init.sql`: Profile, Ordner, Dokumente, Dokumentversionen, Einstellungen, Handschriften, Feedback, Fehlerberichte, Feature-Flags, App-Config, Datenexport, Kontolöschung, Admin-Funktionen
2. `20261207000002_platform.sql`: Ordnerhierarchie, `save_document` v2, Storage-Bucket `avatars` mit Regeln
3. `20261208000003_accounts.sql`: Konten ohne E-Mail, Rollen, Audit-Log, Support-Freigaben, Ratenbegrenzung

Alle drei sind im Live-Projekt eingespielt.

Wichtige Tabellen:

| Tabelle | Inhalt |
| --- | --- |
| `public.accounts` | Konto: `id`, `username`, `auth_user_id` (E-Mail-Identität), `role` (`user`/`support`/`admin`/`owner`), Sperre, Zeitstempel |
| `public.documents`, `public.document_versions` | Dokumente mit Versionsverlauf, Kontingente per Trigger |
| `public.folders`, `public.user_settings`, `public.handwritings` | Ordner, synchronisierte Einstellungen, Handschriften |
| `public.feedback`, `public.error_reports` | Rückmeldungen und anonymisierte Fehlerberichte (nur mit Einwilligung) |
| `public.feature_flags`, `public.app_config` | Schalter und Betriebseinstellungen (Wartung, Ankündigung, Weihnachtsmodus, Intro) |
| `public.support_shares` | Zeitlich begrenzte Dokumentfreigaben für den Support |
| `private.credentials` | bcrypt-Passworthashes für Konten ohne E-Mail, Hash des Wiederherstellungscodes |
| `private.auth_links` | Verknüpfung Supabase-Auth-Nutzer → Konto (Art `email` oder `device`) |
| `private.audit_log`, `private.limits` | Protokoll und Ratenbegrenzung |
| `auth.*` | von Supabase verwaltet (Nutzer, Sitzungen, MFA) |

Jede Tabelle ist mit Row Level Security über `public.uid()` geschützt, also über die Konto-ID der aktuellen Sitzung. Auf das Schema `private` haben `anon` und `authenticated` keinen Zugriff. Ein pg_cron-Job zum Aufräumen ist eingerichtet.

### 3.3 Wie Konten ohne E-Mail funktionieren

Ausführlich in `docs/ACCOUNTS.md`.

- **Konto ohne E-Mail:** Das Gerät meldet sich anonym bei Supabase an (`signInAnonymously`). Die Funktionen `register_username` bzw. `login_username` prüfen dann serverseitig Benutzername und Passwort und verknüpfen die Sitzung mit dem Konto. In Supabase muss dafür „Allow anonymous sign-ins“ **an** sein; live ist das der Fall.
- **Konto mit E-Mail:** normales Supabase-`signUp` mit Bestätigungsmail.
- **Wiederherstellungscode:** wird einmal angezeigt, gespeichert ist nur der Hash.
- **Verwaltungsrollen:** wirken nur mit bestätigter E-Mail, Anmeldung per E-Mail und Zwei-Faktor (TOTP, `aal2`).

### 3.4 Supabase-Auth-Einstellungen (live)

| Einstellung | Wert |
| --- | --- |
| Site URL | `https://scriptavelle.netlify.app/` |
| E-Mail-Bestätigung | nötig (`mailer_autoconfirm = false`) |
| Anonyme Anmeldungen | an |
| TOTP-MFA | an |
| SMTP | Gmail; Versandlimit 60 Mails pro Stunde (Gmail erlaubt etwa 500 pro Tag) |
| Mailvorlagen | deutsch, mit Scriptavelle-Design: Bestätigung, Passwort zurücksetzen, E-Mail ändern, Anmeldelink, Bestätigungscode. Sie verwenden `{{ .ConfirmationURL }}` bzw. `{{ .Token }}`. |

## 4. Code-Aufbau

Technik: React 19, TypeScript, Vite 8, eigener Hash-Router (`src/router.ts`), GSAP für das Intro, `pdf-lib`, `fflate`, `harfbuzzjs`, `perfect-freehand`, `@supabase/supabase-js`.

| Ordner/Datei | Inhalt |
| --- | --- |
| `src/pages/` | Seiten: `Landing`, `Dashboard`, `Editor`, `AccountPage`, `AdminPage`, `SettingsPage`, `AuthCallback`, `LegalPage` (Impressum, Datenschutz), `InfoPages` |
| `src/components/` | UI-Bausteine; `account/` für Sicherheit, CAPTCHA und Formularfelder |
| `src/engine/` | Handschrift-Satz: Layout, Papier, Parser, Handmodell, HarfBuzz |
| `src/handwriting/` | Vorlage erzeugen und scannen (eigene Handschrift) |
| `src/fonts/`, `src/figures/`, `src/math/` | Schriften, Figuren, Mathe |
| `src/export/` | PDF, PNG, JPG, ZIP, Goodnotes; Projektdatei-Grundlage (noch nicht in der Oberfläche) |
| `src/data/` | lokale Daten: Dokumente, Ordner, Einstellungen, Migrationen, saisonale Inhalte |
| `src/backend/` | Supabase: `config.ts` (lädt die Variablen, lazy), `client.ts`, `auth.ts`, `session.ts`, `sync.ts` (Drei-Wege-Abgleich), `remoteConfig.ts` |
| `src/intro/CineIntro.tsx` | Start-Intro (voll ca. 7,9 s, kurz ca. 3,5 s, überspringbar, auch mit reduzierter Bewegung) |
| `src/styles/` | CSS. Wichtig: `body` scrollt **nicht** (`overflow: hidden`), jede Seite hat einen eigenen Scrollbereich (`.landing`, `.simple-page`, `.dash-main`, `.auth-page`). |
| `src/pwa/` | Service Worker und Installationshinweise |
| `supabase/` | Migrationen und SQL-Tests |
| `tests/` | Unit-Tests (Vitest), E2E (Playwright, `tests/e2e/run.mjs` Gast, `account.mjs` Konten), Sync-Test gegen echtes Postgres |
| `scripts/` | `local-backend.sh` (lokaler Supabase-Emulator auf Postgres), `test-db.sh` |
| `netlify.toml` | Build und Sicherheits-Header (CSP erlaubt **keine** Inline-Skripte) |

Weitere Doku im Repo:

- `README.md`, `PROJECT_STATUS.md`, `PROGRESS.md` (Verlauf)
- `DEPLOYMENT.md` (Einrichtung und Betrieb)
- `docs/ACCOUNTS.md` (Kontosystem), `docs/OWNER.md` (Verwaltung), `docs/TESTBERICHT.md`, `docs/AI_ARCHITECTURE.md`

## 5. Entwickeln, testen, veröffentlichen

### Lokal

```bash
npm install
npm run dev          # Entwicklungsserver
npm run build        # Typprüfung und Build nach dist/
npx vitest run       # Unit-Tests (145 bestanden, 10 übersprungen)
npm run test:e2e     # Gast-E2E (nach Build); E2E_BROWSERS=desktop,phone,ipad
npm run test:db      # SQL-/RLS-Tests (braucht lokales Postgres)
npm run backend:local  # lokaler Supabase-Emulator, Port 54321 (braucht Postgres, siehe DEPLOYMENT.md)
npm run test:e2e:account  # Konto-E2E gegen den lokalen Emulator (31 Prüfungen)
```

Die E2E-Tests nutzen Playwright mit Chromium und WebKit (iPad-Emulation).

### Veröffentlichen

1. Auf dem Branch `claude/scriptavelle-v2` arbeiten, committen und pushen.
2. **Nur mit ausdrücklicher Freigabe des Eigentümers** nach `main` mergen (Fast-Forward) und pushen. Vorher mit `git ls-remote origin main` den echten Stand von `main` prüfen.
3. Netlify baut automatisch. Danach live prüfen: Seite laden, Registrierung und Anmeldung testen.
4. Neue Datenbank-Migrationen **vor** dem Deploy im Supabase-SQL-Editor ausführen.

## 6. Aktueller Stand (9. Dezember 2026)

Live und geprüft:

- Version 2.0 mit Konten ohne E-Mail, Sync, Verwaltung und Export
- neues, ruhigeres Intro
- Scroll-Fix für Anmelde- und Registrierungsseite auf dem iPad
- echter Live-Test erfolgreich: Registrierung nur mit Benutzername, Dokument synchronisiert, Anmeldung auf zweitem Gerät, Konto gelöscht. Die Datenbank war danach leer, 0 Konten.

Gerade eingerichtet, **Testversand steht noch aus:** Gmail-SMTP und deutsche Mailvorlagen.

## 7. Offene Aufgaben

1. **Owner-Konto anlegen.** Der Eigentümer registriert sich auf der Live-Seite mit E-Mail und bestätigt die Mail; das ist zugleich der Mailtest. Danach im Supabase-SQL-Editor:
   ```sql
   update public.accounts set role = 'owner' where username = '<benutzername>';
   ```
   Dann mit der E-Mail anmelden → Mein Konto → Anmeldung und Sicherheit → Zwei-Faktor einrichten → `#/admin` öffnen. Details in `docs/OWNER.md`.
2. **Datenschutzerklärung** (`src/pages/LegalPage.tsx`) ergänzen: Mails gehen über Google (Gmail), Daten liegen bei Supabase in Irland (EU). **Keine** persönlichen oder rechtlichen Angaben erfinden; Name, Anschrift usw. muss der Eigentümer selbst liefern.
3. **Qualitätsüberarbeitung fortsetzen.** Der Eigentümer hatte einen langen Auftrag geschickt, der nach Punkt 1 (Intro) abgeschnitten war. Seine übrigen Punkte, vor allem Bugs auf dem iPad, stehen noch aus und müssen bei ihm erfragt werden.
4. **Supabase-Access-Token löschen,** sobald niemand mehr per Management-API arbeiten muss: supabase.com → Account → Access Tokens.
5. Optional: Cloudflare Turnstile einschalten (kostenlos), Datensicherung regelmäßig selbst machen (`DEPLOYMENT.md`, Abschnitt 5).

## 8. Regeln des Eigentümers (bitte unbedingt einhalten)

- Kein Force-Push, besonders nicht auf `main`.
- Nichts auf `main` veröffentlichen ohne ausdrückliche Freigabe. Jede Veröffentlichung neu fragen.
- Keine kostenpflichtigen Dienste ohne Zustimmung; Ziel ist „100 % kostenlos“.
- Keine geheimen Schlüssel im Frontend, im Code oder im Chat.
- Keine simulierten Konten, keine Fake-Anmeldung, keine vorgetäuschte Synchronisierung, keine erfundenen Statistiken.
- Keine erfundenen persönlichen oder rechtlichen Angaben; keine erfundenen E-Mail-Adressen als technische Umgehung.
- Keine produktiven KI-Anfragen aktivieren.
- Das bestehende Corporate Design und die visuelle Identität beibehalten (Logo, Farben, „MHL Interactive“, Claim „Your words. Your style.“).
- Unfertige Funktionen nicht sichtbar machen.
- Auf Deutsch antworten, kurz und ehrlich.

## 9. Bekannte Stolperfallen

- **Seiten scrollen nicht:** Jede neue Seite braucht einen eigenen Scroll-Container mit `height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch`, weil `body` nicht scrollt. Auf dem iPad immer hochkant und quer testen.
- **CSP:** Keine Inline-Skripte und keine fremden Domains, ohne `netlify.toml` anzupassen. Eine CSP-Warnung zu `/.netlify/scripts/hud` kommt von Netlify selbst, nicht von der App.
- **Supabase-Werte im Build:** Sie stehen im nachgeladenen Chunk `assets/config-*.js`, nicht im Hauptbundle.
- **Anon-Schlüssel kopieren:** Den echten Schlüssel kopieren, nicht die maskierte Anzeige mit Punkten, sonst erscheint der Fehler „String contains non ISO-8859-1 code point“.
- **Netlify-Variablen:** Name und Wert in getrennte Felder eintragen, nicht `KEY=value` in ein Feld.
- **Vite-Preview im Hintergrund** kann nach Tests weiterlaufen und alte Builds ausliefern. Prozesse prüfen.
- **Supabase Management API** (`https://api.supabase.com/v1/projects/jifmpqiiingqrxvkpqvt/...`) braucht einen persönlichen Access-Token. `.../database/query` führt SQL aus; `.../config/auth` liest und ändert Auth-Einstellungen.
