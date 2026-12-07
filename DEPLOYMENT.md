# Scriptavelle – Betrieb und Veröffentlichung

Diese Anleitung macht MHL Interactive unabhängig: Entwicklung, Datenbank, Hosting, Updates und Überwachung laufen mit eigenen Konten, ohne Claude oder andere KI-Dienste.

Scriptavelle besteht aus zwei Teilen:

1. **Web-App** (`dist/` nach `npm run build`): rein statische Dateien. Sie laufen auf jedem Static-Hosting und funktionieren allein im **Gastmodus**: alles lokal, offline-fähig.
2. **Supabase-Projekt** (optional): Konten, Cloud-Sync, Versionsverlauf, Admin-Bereich. Ohne Supabase zeigt die App Konto-Funktionen ehrlich als „nicht eingerichtet“ an. Nichts wird vorgetäuscht.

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

Optional mit lokalem Supabase (Docker + Supabase CLI):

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
   Alternativ den Inhalt von `supabase/migrations/20261206000001_init.sql` im SQL-Editor des Dashboards ausführen.

   Das Schema legt an:
   - die Tabellen `profiles`, `folders`, `documents`, `document_versions`, `user_settings`, `handwritings`, `feedback`, `error_reports`, `feature_flags`, `app_config`, `admins` und `rate_limits`;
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

5. **Ersten Admin festlegen** (SQL-Editor, nachdem sich das Konto registriert und bestätigt hat):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'admin@beispiel.de';
   ```
   Die Tabelle `admins` ist aus der App heraus nicht beschreibbar. Admins sehen im Admin-Bereich Zählwerte, Fehlerberichte (anonymisiert), Rückmeldungen, Feature-Flags, Wartungsmodus und Ankündigungen. **Private Dokumente sehen sie nie**: Dafür gibt es keine Policy und keine Funktion.

6. **Kontolöschung prüfen**: `delete_my_account()` löscht den Eintrag in `auth.users` (alle Daten hängen per `on delete cascade` daran). Das funktioniert in Supabase-Projekten mit Standardrechten. Ein Testkonto anlegen, in der App unter *Konto → Konto löschen* löschen und kontrollieren, dass es unter *Authentication → Users* verschwunden ist. Falls ein Projekt das verweigert, muss eine Edge Function mit `service_role` die Löschung übernehmen (`supabase.auth.admin.deleteUser`).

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
| Backups | Supabase: tägliche Backups ab dem Pro-Plan; zusätzlich regelmäßig `npx supabase db dump` |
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
  - Gespeichert werden nur E-Mail und optionaler Anzeigename.
- Nutzer können ihre Daten exportieren (*Konto → Daten exportieren*) und ihr Konto vollständig löschen.

---

## 7. Tests vor jedem Release

```bash
npm run lint
npm test                                  # Unit/Integration
PGHOST=… PGUSER=… npm run test:db         # Schema, RLS, RPCs gegen echtes Postgres
PGHOST=… PGUSER=… SCRIPTAVELLE_TEST_PG=1 npm test   # Zwei-Geräte-Sync
npm run build && npm run test:e2e         # Chromium Desktop/Smartphone + WebKit iPad
```

Die GitHub-Actions-Konfiguration (`.github/workflows/ci.yml`) führt alles außer den E2E-WebKit-Tests automatisch aus.

Manuell vor dem Start prüfen (braucht echte Konten bzw. Geräte):

- Registrierung → Bestätigungs-Mail → Login
- Passwort vergessen
- E-Mail ändern
- Konto löschen
- Zwei Geräte gleichzeitig: Konflikt erzeugen und auflösen
- iPad Safari: PDF → „In Goodnotes öffnen“ über das Teilen-Menü
- App zum Home-Bildschirm hinzufügen und offline öffnen
