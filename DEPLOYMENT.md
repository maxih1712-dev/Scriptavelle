# Scriptavelle – Betrieb und Veröffentlichung

Diese Anleitung macht MHL Interactive unabhängig: Entwicklung, Datenbank, Hosting, Updates und Überwachung laufen mit eigenen Konten, ohne Claude oder andere KI-Dienste.

Scriptavelle besteht aus zwei Teilen:

1. **Web-App** (`dist/` nach `npm run build`): rein statische Dateien. Sie laufen auf jedem Static-Hosting und funktionieren allein im **Gastmodus**: alles lokal, offline-fähig.
2. **Supabase-Projekt** (optional): Konten, Cloud-Sync, Versionsverlauf, Admin-Bereich. Ohne Supabase zeigt die App Konto-Funktionen ehrlich als „nicht eingerichtet“ an. Nichts wird vorgetäuscht.

---

## 0. Schnellstart: Konten auf der bestehenden Netlify-Seite einschalten

Die Seite läuft bereits auf Netlify (Auto-Deploy bei jedem Push auf `main`) – ohne Supabase im Gastmodus. Für Konten und Sync sind diese Schritte nötig. Alle genannten Tarife sind **kostenlos**; nichts davon muss bezahlt werden. Bitte die Tarifbedingungen trotzdem selbst auf den Seiten der Anbieter nachlesen, sie ändern sich gelegentlich.

1. **Supabase-Projekt anlegen** (supabase.com → *New project*, Tarif *Free*). Region **Frankfurt (eu-central-1)**. Das Datenbank-Passwort im Passwortmanager speichern.
   - Hinweis: Kostenlose Projekte werden nach einer längeren Zeit ohne Aktivität pausiert und müssen dann im Dashboard wieder gestartet werden. Automatische tägliche Backups gibt es erst in bezahlten Tarifen – deshalb die Zeile „Backups“ in Abschnitt 5 beachten.
2. **Schema einspielen**: Dashboard → *SQL Editor* → *New query*. Nacheinander den **vollständigen** Inhalt dieser drei Dateien einfügen und jeweils *Run* drücken – genau in dieser Reihenfolge:
   1. `supabase/migrations/20261206000001_init.sql`
   2. `supabase/migrations/20261207000002_platform.sql` (Unterordner, Ordnerfarben, Anheften, Profilbilder inkl. privatem Speicher-Bucket `avatars`)
   3. `supabase/migrations/20261208000003_accounts.sql` (Konten mit Benutzername ohne E-Mail-Pflicht, Wiederherstellungscode, Sitzungen, Rollen Owner/Admin/Support/User, Sperren, Audit-Protokoll, Support-Freigaben, Admin-Funktionen)

   Danach unter *Table Editor* prüfen, dass u. a. `documents`, `folders`, `profiles` existieren, und unter *Storage*, dass der Bucket `avatars` (privat) existiert.
3. **Authentication → URL Configuration**:
   - *Site URL*: `https://scriptavelle.netlify.app/` (bzw. die eigene Domain)
   - *Redirect URLs*: `https://scriptavelle.netlify.app/**` und für die Entwicklung `http://localhost:5173/**`
4. **Authentication → Sign In / Providers**: bei *Email* „Confirm email“ **an**, minimale Passwortlänge **8**; außerdem **„Allow anonymous sign-ins“ an** – das ist die technische Grundlage für Konten mit Benutzername ohne E-Mail (Details: `docs/ACCOUNTS.md`). *Multi-Factor → TOTP* muss aktiv sein (Standard).
5. **E-Mail-Versand (SMTP)**: Der eingebaute Versand von Supabase ist nur zum Ausprobieren gedacht (sehr wenige Mails pro Stunde und – nach aktuellem Stand – nur an Adressen des eigenen Supabase-Teams). Damit sich echte Nutzer registrieren können, unter *Authentication → Emails → SMTP Settings* einen eigenen SMTP-Zugang eintragen. Anbieter mit kostenlosem Kontingent sind z. B. Brevo oder Resend (Absenderdomain bzw. -adresse muss dort bestätigt werden). Ohne eigenen SMTP funktionieren Registrierung und „Passwort vergessen“ für fremde Adressen nicht.
6. **E-Mail-Vorlagen** (*Authentication → Emails → Templates*): Betreff und Text auf Deutsch anpassen; `{{ .ConfirmationURL }}` muss erhalten bleiben.
7. **Schlüssel holen**: *Project Settings → API* (bzw. *Data API*/*API Keys*): die **Project URL** und den **anon/publishable** Schlüssel kopieren. **Nicht** den `service_role`/`secret`-Schlüssel!
8. **Netlify → Site configuration → Environment variables** anlegen:

   | Variable | Wert |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL, z. B. `https://abcd1234.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | anon/publishable Schlüssel |
   | `VITE_SITE_URL` | `https://scriptavelle.netlify.app/` |
   | `VITE_CONTACT_EMAIL` | öffentliche Kontaktadresse für Impressum/Datenschutz (optional, sonst bleibt der Platzhalter sichtbar) |
   | `VITE_ENABLE_OAUTH_GOOGLE` / `VITE_ENABLE_OAUTH_APPLE` | nur `true`, wenn Schritt 11 erledigt ist |
   | `VITE_TURNSTILE_SITE_KEY` | optional, empfohlen: Cloudflare-Turnstile *Site Key* (Bot-Schutz). Den *Secret Key* nur in Supabase → Authentication → Attack Protection eintragen |

   Danach *Deploys → Trigger deploy → Deploy site*. Die Variablen werden beim Bauen eingesetzt; ohne neuen Deploy ändert sich nichts.
9. **Testen** auf der Live-Seite: registrieren → Bestätigungs-Mail → anmelden → Dokument anlegen → auf einem zweiten Gerät anmelden → Dokument erscheint. Außerdem „Passwort vergessen“ und *Konto → Konto löschen* mit einem Testkonto.
10. **Ersten Owner festlegen** (Abschnitt 3, Punkt 5) und nächtliches Aufräumen per `pg_cron` einrichten (`docs/ACCOUNTS.md`, „Einrichtung“, Punkt 5).
11. **Optional Google/Apple**: siehe Abschnitt 3, Punkt 4. Google braucht ein (kostenloses) Google-Cloud-Projekt mit OAuth-Zustimmungsbildschirm; „Mit Apple anmelden“ setzt eine **kostenpflichtige** Apple-Developer-Mitgliedschaft voraus – also nur, wenn diese ohnehin vorhanden ist.
12. **Rechtstexte ausfüllen** (Abschnitt 6) – vor jeder öffentlichen Bewerbung.

Die `netlify.toml` erlaubt in der Content-Security-Policy bereits Verbindungen zu `https://*.supabase.co`; dort muss nichts geändert werden.

---

## 1. Benötigte Konten und Zugangsdaten

| Was | Wofür | Wo eintragen | Geheim? |
| --- | --- | --- | --- |
| Supabase-Projekt-URL | Verbindung der App | `VITE_SUPABASE_URL` (Build-Umgebung) | nein (öffentlich im JS) |
| Supabase `anon`-/`publishable`-Schlüssel | Verbindung der App, durch RLS abgesichert | `VITE_SUPABASE_ANON_KEY` | nein (öffentlich im JS) |
| Supabase `service_role`-Schlüssel | **nur** für Admin-Arbeiten im Supabase-Dashboard bzw. lokale Skripte | nirgends in der App! Passwortmanager | **ja – niemals ins Repo oder in `VITE_*`** |
| Datenbank-Passwort | `supabase db push` / `psql` | Passwortmanager | **ja** |
| SMTP-Zugang (z. B. Postmark, Brevo, Mailjet, eigener Server) | Bestätigungs- und Passwort-Mails | Supabase → Authentication → Emails → SMTP | **ja** |
| Google OAuth Client-ID/Secret (optional) | „Mit Google anmelden“ | Supabase → Authentication → Providers | Secret: **ja** |
| Apple Services-ID, Key, Team-ID (optional) | „Mit Apple anmelden“ | Supabase → Authentication → Providers | Key: **ja** |
| Hosting-Konto (Netlify, Cloudflare Pages, Vercel, eigener Server …) | Auslieferung von `dist/` | – | Zugang: **ja** |
| Domain + DNS | öffentliche Adresse | Hosting / Registrar | – |
| Kontaktadresse | Landingpage, Impressum | `VITE_CONTACT_EMAIL` | nein |

> Alle Variablen mit `VITE_` landen im ausgelieferten JavaScript. Dort gehören nur öffentliche Werte hin. Die Sicherheit kommt aus den Row-Level-Security-Regeln der Datenbank, nicht aus geheimen Schlüsseln im Browser.

---

## 2. Lokale Entwicklung

```bash
npm install
cp .env.example .env.local    # leer lassen = Gastmodus
npm run dev
```

Mit eigenem Supabase-Projekt die Werte in `.env.local` eintragen und `npm run dev` neu starten.

Ohne Docker gibt es einen eingebauten lokalen Ersatz für Supabase (Auth, Datenbank, Speicher, Mail-Postfach) – er braucht nur ein lokales Postgres 15+:

```bash
PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./scripts/local-backend.sh   # Port 54321
set -a; . ./.env.local.example; set +a; npm run dev                   # App gegen den Ersatz
```

Mails (Bestätigung, Passwort) stehen dann unter `http://localhost:54321/__dev/mail?to=<adresse>`. Die Konto-Ende-zu-Ende-Tests laufen damit: `npm run test:e2e:account` (erwartet einen Build in `dist-local/` auf Port 4331, siehe Kopf der Testdatei).

Alternativ mit dem offiziellen lokalen Supabase (Docker + Supabase CLI):

```bash
npx supabase init            # einmalig, legt supabase/config.toml an (Migrationen bleiben erhalten)
npx supabase start           # startet Postgres, Auth, Mail-Testpostfach (Inbucket)
npx supabase db reset        # spielt supabase/migrations/*.sql ein
```

`supabase start` gibt die lokale URL und den anon-Schlüssel aus. Diese kommen in `.env.local`. Die Bestätigungs-Mails landen im lokalen Testpostfach (Inbucket, URL steht in der Ausgabe).

---

## 3. Supabase-Projekt einrichten (Produktion)

1. **Projekt anlegen** auf supabase.com. Region nahe den Nutzern (z. B. Frankfurt `eu-central-1`) wählen. Das ist für die DSGVO wichtig.

2. **Schema einspielen** (eine Variante wählen):
   ```bash
   npx supabase login
   npx supabase link --project-ref <PROJEKT-ID>
   npx supabase db push
   ```
   Alternativ alle drei Dateien in `supabase/migrations/` nacheinander im SQL-Editor des Dashboards ausführen (`…0001_init.sql`, `…0002_platform.sql`, `…0003_accounts.sql`).

   Das Schema legt an:
   - die Tabellen `profiles`, `folders`, `documents`, `document_versions`, `user_settings`, `handwritings`, `feedback`, `error_reports`, `feature_flags`, `app_config`, `rate_limits`, `accounts` (Benutzername, Rolle, Sperre) und `support_shares` sowie private Tabellen für Zugangsdaten, Grenzwerte und das Audit-Protokoll;
   - den privaten Speicher-Bucket `avatars` (Profilbilder, max. 1 MB, nur eigener Ordner lesbar);
   - RLS für alle Tabellen;
   - Kontingente (5000 Dokumente, 500 Ordner, 30 Handschriften pro Konto), Größenlimits und Ratenbegrenzungen;
   - alle RPC-Funktionen.

3. **Authentifizierung** (Dashboard → Authentication):
   - *Sign In / Providers → Email*: „Confirm email“ **an**, minimale Passwortlänge **8**.
   - *URL Configuration*: **Site URL** = öffentliche Adresse, z. B. `https://scriptavelle.example/`. Unter **Redirect URLs** dieselbe Adresse und ggf. `http://localhost:5173/` für die Entwicklung eintragen.
   - *Emails → SMTP Settings*: eigenen SMTP-Server eintragen. Der eingebaute Supabase-Versand ist stark begrenzt und nur zum Testen gedacht.
   - *Emails → Templates*: Texte auf Deutsch anpassen (Bestätigung, Passwort zurücksetzen, E-Mail ändern). Der Link `{{ .ConfirmationURL }}` muss erhalten bleiben.
   - *Rate Limits*: Standardwerte belassen oder verschärfen.
   - *Attack Protection*: CAPTCHA (hCaptcha/Turnstile) empfohlen, sobald die App öffentlich ist.

4. **Optional Google/Apple**: unter *Providers* aktivieren, dann `VITE_ENABLE_OAUTH_GOOGLE=true` bzw. `VITE_ENABLE_OAUTH_APPLE=true` setzen. Ohne diese Variablen erscheinen die Knöpfe nicht.

5. **Ersten Owner festlegen** (SQL-Editor, nachdem sich das Konto mit E-Mail-Adresse registriert und bestätigt hat; Adresse einsetzen):
   ```sql
   update public.accounts set role = 'owner'
    where auth_user_id = (select id from auth.users where email = '<eigene-adresse>');
   ```
   Owner ist bewusst nur per SQL vergebbar. Danach in der App anmelden → *Mein Konto → Anmeldung und Sicherheit* → Zwei-Faktor-Bestätigung (TOTP) einrichten; erst dann öffnet sich `#/admin`. Weitere Rollen (Admin, Support) vergibt der Owner in der Verwaltung; jede Änderung landet im Audit-Protokoll. Die Verwaltung zeigt **keine privaten Dokumente** – Support sieht nur Dokumente, die ein Nutzer ausdrücklich, zeitlich begrenzt und widerrufbar freigibt (jedes Öffnen wird protokolliert). Wichtig für die Datenschutzerklärung: Wer Zugang zum Supabase-Dashboard hat, kann die Datenbank technisch trotzdem einsehen – die Inhalte sind nicht Ende-zu-Ende-verschlüsselt. Den Dashboard-Zugang daher klein halten und mit Zwei-Faktor-Anmeldung schützen. Ausführliche Bedienung: `docs/OWNER.md`.

6. **Kontolöschung prüfen**: Die App entfernt zuerst das Profilbild aus dem Speicher, dann löscht `delete_my_account()` den Eintrag in `auth.users` (alle Daten hängen per `on delete cascade` daran). Das funktioniert in Supabase-Projekten mit Standardrechten. Ein Testkonto anlegen, in der App unter *Konto → Konto löschen* löschen und kontrollieren, dass es unter *Authentication → Users* verschwunden ist. Falls ein Projekt das verweigert, muss eine Edge Function mit `service_role` die Löschung übernehmen (`supabase.auth.admin.deleteUser`).

---

## 4. Build und Hosting

```bash
VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… VITE_SITE_URL=https://scriptavelle.example/ \
VITE_CONTACT_EMAIL=kontakt@… npm run build
```

`dist/` auf das Hosting laden. Es werden keine Server-Rewrites gebraucht (Hash-Routing).

- **Netlify / Cloudflare Pages**: Build-Befehl `npm run build`, Ausgabeordner `dist`, Umgebungsvariablen im Dashboard. `deploy/_headers.example` als `public/_headers` übernehmen und dort die Supabase-Projekt-ID eintragen.
- **Vercel**: Framework „Vite“, Header analog in `vercel.json`.
- **Eigener Server (nginx/Apache/Caddy)**: Header aus `deploy/_headers.example` übertragen.
- **HTTPS ist Pflicht**. Service Worker, Installation, Web Share und Zwischenablage funktionieren nur über HTTPS.

### Sicherheits-Header

`deploy/_headers.example` enthält eine geprüfte Content-Security-Policy. Landingpage, Editor, PDF-/Bild-Export und Service Worker laufen damit ohne Verstöße. `'wasm-unsafe-eval'` wird für HarfBuzz (WebAssembly) gebraucht, `'unsafe-inline'` nur für Stil-Attribute.

### Updates ausliefern

- `sw.js`, `index.html` und `manifest.webmanifest` mit `Cache-Control: no-cache` ausliefern. Alles unter `assets/` hat Hashes im Namen und darf dauerhaft gecacht werden.
- Nach einem neuen Deploy zeigt die App beim nächsten Öffnen „Neue Version verfügbar – Aktualisieren“.
- Neue **Datenbank-Migrationen** immer als neue Datei `supabase/migrations/<zeitstempel>_<name>.sql` anlegen, nie alte ändern. Vorher lokal testen (`npm run test:db`), dann `npx supabase db push`. **Migration vor dem App-Deploy** einspielen.

---

## 5. Betrieb und Überwachung

| Was | Wo |
| --- | --- |
| Fehler aus der App (nur bei Zustimmung der Nutzer, ohne Inhalte) | Admin-Bereich → „Fehlerberichte“ (`error_reports`) |
| Rückmeldungen | Admin-Bereich → „Rückmeldungen“ |
| Nutzerzahlen, Dokumente, Speicher | Admin-Bereich → Statistik (`admin_stats()`) |
| Wartungsmodus / Ankündigung | Admin-Bereich. Die App pausiert die Sync und zeigt einen Hinweis; lokales Arbeiten geht weiter |
| Funktionen abschalten (Registrierung, Vorlagen-Scan, Schriftimport …) | Admin-Bereich → Feature-Flags |
| Datenbank- und Auth-Logs, Auslastung | Supabase-Dashboard → Logs / Reports |
| Backups | Supabase: tägliche Backups erst ab dem (kostenpflichtigen) Pro-Plan. Im Free-Tarif regelmäßig selbst sichern: `npx supabase db dump -f backup.sql` (bzw. `pg_dump` mit der Verbindungszeichenfolge aus *Project Settings → Database*) |
| Verfügbarkeit | externer Uptime-Monitor auf die öffentliche Adresse (z. B. UptimeRobot, Better Stack) |

Fehlerberichte werden nach Bedarf im Admin-Bereich gelöscht („Älter als 30 Tage löschen“). Eine regelmäßige automatische Löschung (z. B. nach 90 Tagen) lässt sich mit `pg_cron` einrichten:

```sql
select cron.schedule('fehlerberichte-aufraeumen', '0 3 * * *',
  $$delete from public.error_reports where created_at < now() - interval '90 days'$$);
```

---

## 6. Datenschutz und Recht (vor dem Start erledigen)

- **Impressum, Datenschutzerklärung, Nutzungsbedingungen** (`src/pages/LegalPage.tsx`) sind **Mustertexte** mit gelb markierten Platzhaltern. Anbieter, Anschrift, Kontakt, Hosting-Anbieter und Supabase-Region eintragen. Danach **rechtlich prüfen lassen**, besonders weil Minderjährige die App nutzen können.
- **Auftragsverarbeitungsverträge** (AVV/DPA) mit Supabase, dem Hosting-Anbieter und dem SMTP-Anbieter abschließen.
- Die Registrierung fragt „mindestens 16 Jahre oder Einverständnis der Eltern“ und die Kenntnisnahme der Datenschutzerklärung ab.
- Datenminimierung:
  - Fehlerberichte sind standardmäßig **aus**.
  - Es gibt keine Tracker und keine externen Schriften oder CDNs.
  - Im Profil gespeichert werden nur E-Mail, optionaler Anzeigename und optionales Profilbild.
  - Aussagen zur Verschlüsselung in den Texten sind bewusst zurückhaltend: Übertragung per HTTPS ja, Ende-zu-Ende-Verschlüsselung nein. Die Angabe zur Verschlüsselung der gespeicherten Daten beim Anbieter vor dem Start selbst bei Supabase nachlesen und in der Datenschutzerklärung eintragen.
- Nutzer können ihre Daten exportieren (*Konto → Daten exportieren*) und ihr Konto vollständig löschen.

---

## 7. Tests vor jedem Release

```bash
npm run lint
npm test                                  # Unit/Integration
PGHOST=… PGUSER=… npm run test:db         # Schema, RLS, RPCs gegen echtes Postgres
PGHOST=… PGUSER=… SCRIPTAVELLE_TEST_PG=1 npm test   # Zwei-Geräte-Sync
npm run build && npm run test:e2e         # Chromium Desktop/Smartphone + WebKit iPad
npm run test:e2e:account                  # Konten, Sync, Konflikte, Export, Löschen (lokaler Ersatz-Backend)
```

Die GitHub-Actions-Konfiguration (`.github/workflows/ci.yml`) führt alles außer den E2E-WebKit-Tests automatisch aus.

Manuell vor dem Start prüfen (braucht echte Konten bzw. Geräte):

- Registrierung → Bestätigungs-Mail → Login
- Passwort vergessen
- E-Mail ändern
- Konto löschen (wird auch automatisch in `npm run test:e2e:account` geprüft)
- Zwei Geräte gleichzeitig: Konflikt erzeugen und auflösen
- iPad Safari: PDF → „In Goodnotes öffnen“ über das Teilen-Menü
- App zum Home-Bildschirm hinzufügen und offline öffnen
