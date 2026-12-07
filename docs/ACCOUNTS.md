# Kontosystem (Scriptavelle 2.0)

Stand: Migration `supabase/migrations/20261208000003_accounts.sql`. Getestet mit
`supabase/tests/30_accounts_test.sql` (Datenbank) und `tests/e2e/account.mjs`
(Browser, gegen den lokalen Supabase-Ersatz). **Noch nicht gegen ein echtes
Supabase-Projekt getestet** – das ist nach der Einrichtung der erste Schritt.

## Anforderungen

- Registrierung nur mit **Benutzername + Passwort** möglich; E-Mail, Anzeigename,
  Profilbild optional. Keine erfundenen Ersatz-E-Mail-Adressen.
- Anmeldung mit Benutzername **oder** E-Mail-Adresse.
- Konten ohne E-Mail haben den vollen Funktionsumfang (Cloud, Sync, Support).
- Passwort vergessen: per E-Mail-Link oder mit Benutzername + Wiederherstellungscode.
- E-Mail-Adresse kann später hinzugefügt werden.
- Owner/Admin/Support nur mit bestätigter E-Mail und Zwei-Faktor (TOTP).
- Keine Geheimnisse im Frontend; alles serverseitig geprüft.

## Architektur (Entscheidung)

Supabase Auth kennt keine Passwortanmeldung ohne E-Mail/Telefon. Statt eines
eigenen Auth-Dienstes (eigene JWTs, zusätzlicher Server, `service_role`) nutzt
Scriptavelle **anonyme Supabase-Sitzungen als Geräteschlüssel**:

1. Gerät ohne E-Mail-Anmeldung: `supabase.auth.signInAnonymously()` (mit
   CAPTCHA-Token, falls Turnstile aktiv). Das ergibt einen anonymen Auth-Nutzer
   und eine echte, von Supabase signierte Sitzung.
2. RPC `register_username` / `login_username` / `recover_with_code`
   (`security definer`) prüft Benutzername und Passwort serverseitig und
   **verknüpft** den anonymen Auth-Nutzer mit dem Konto
   (`private.auth_links`, Art `device`).
3. Alle Tabellen gehören einem **Konto** (`public.accounts.id`), nicht einem
   Auth-Nutzer. `public.uid()` liefert die Konto-ID der aktuellen Sitzung – nur,
   wenn das Konto nicht gesperrt ist, die Sitzung in `auth.sessions` noch
   existiert (Abmelden/Widerruf wirkt sofort) und bei aktivem 2FA `aal2`
   vorliegt. Alle RLS-Regeln und Standardwerte verwenden `public.uid()`.

E-Mail-Konten sind normale Supabase-Nutzer (`signUp`, Bestätigungsmail,
Passwort-Reset per Link). Der Trigger `handle_new_user` legt dafür das Konto an
(Benutzername aus den Metadaten).

### Tabellen

| Tabelle | Inhalt | Zugriff |
| --- | --- | --- |
| `public.accounts` | id, username (eindeutig, klein), auth_user_id (E-Mail-Identität), role, banned_until, ban_reason, created_at, last_seen_at | eigenes Konto lesen; Änderungen nur über RPCs |
| `private.credentials` | password_hash (bcrypt, nur Konten ohne E-Mail-Identität), recovery_hash, Freigabe zum E-Mail-Hinzufügen | nur security-definer-Funktionen |
| `private.auth_links` | Auth-Nutzer → Konto, Art `email`/`device`, Gerätebezeichnung, zuletzt aktiv | nur Funktionen |
| `private.limits` | Ratenbegrenzung (Schlüssel, Fenster, Zähler) | nur Funktionen |
| `private.audit_log` | Verwaltungs- und Sicherheitsaktionen | Admin+ über `admin_list_audit` |
| `public.support_shares` | Dokumentfreigaben für den Support (1–168 h, widerrufbar) | eigene Freigaben; Support über RPCs |

Das Schema `private` ist für `anon`/`authenticated` nicht erreichbar.

### Passwörter und Codes

- Konten ohne E-Mail: bcrypt-Hash (`pgcrypto`, Kostenfaktor 10) in `private.credentials`.
- Konten mit E-Mail: das Passwort liegt ausschließlich in `auth.users.encrypted_password`
  (von Supabase verwaltet); `credentials.password_hash` ist dann leer. Beim
  Hinzufügen einer E-Mail wird der vorhandene bcrypt-Hash übernommen.
- Wiederherstellungscode: 20 Zeichen Crockford-Base32 (`XXXXX-XXXXX-XXXXX-XXXXX`,
  100 Bit), nur als bcrypt-Hash gespeichert, einmal verwendbar, wird genau einmal
  angezeigt (Kopieren / als Datei sichern / Bestätigungshäkchen).
- Passwortregeln (Server und Client gleich): ≥ 8 Zeichen, ≤ 72 Byte, nicht gleich
  dem Benutzernamen, keine Wiederholung eines Zeichens, keine sehr verbreiteten Passwörter.

### Schutz vor Missbrauch

- Cloudflare Turnstile (kostenlos) über Supabase Auth: schützt `signUp`,
  `signInAnonymously`, `signInWithPassword` und den Passwort-Reset.
- Ratenbegrenzung in der Datenbank pro Auth-Nutzer, Konto und IP (Header
  `cf-connecting-ip` / `x-real-ip` / `x-forwarded-for`), z. B. Anmeldeversuche pro
  Benutzername und IP, Registrierungen pro IP, Codeversuche pro Konto.
- Honigtopf-Feld im Registrierungsformular.
- Fehlgeschlagene Anmeldungen geben keinen Hinweis, ob der Benutzername existiert
  (gleiche Meldung, Dummy-Hash-Vergleich gegen Zeitmessung).

### Sitzungen

- „Angemeldete Geräte“ listet E-Mail- und Gerätesitzungen; einzelne oder alle
  anderen lassen sich beenden (`revoke_my_session`, `revoke_other_sessions`).
- Passwortänderung und Code-Wiederherstellung melden alle anderen Geräte ab.
- Ein beendetes Gerät erkennt das beim nächsten Laden (`me()` → `revoked`),
  verwirft die Sitzung und zeigt „Diese Sitzung wurde beendet“.

### Rollen

`owner` > `admin` > `support` > `user` (Gast = keine Anmeldung). Die Rolle steht
in `public.accounts.role`. Wirksam wird eine Verwaltungsrolle nur über
`staff_role()`: E-Mail-Sitzung, bestätigte E-Mail, `aal2`, nicht gesperrt. Ohne
diese Bedingungen verhält sich das Konto wie ein normales Benutzerkonto.

| Funktion | Support | Admin | Owner |
| --- | --- | --- | --- |
| Kennzahlen, Benutzerliste (E-Mail maskiert für Support) | ✓ | ✓ | ✓ |
| Freigegebene Dokumente öffnen (protokolliert), Rückmeldungen, Fehlerberichte | ✓ | ✓ | ✓ |
| Sperren/Entsperren, Sitzungen beenden (nur niedrigere Rollen) | – | ✓ | ✓ |
| Betrieb: Wartung, Ankündigung, Weihnachtsmodus, Intro-Vorgabe, Funktionen, Schriften | – | ✓ | ✓ |
| Audit-Protokoll, Systemstatus | – | ✓ | ✓ |
| Rollen vergeben | – | – | ✓ |

Der letzte Owner kann weder herabgestuft noch gelöscht werden. Es gibt keine
Hintertür: der erste Owner wird einmalig per SQL gesetzt (siehe unten).

## Einrichtung (manuelle Schritte)

1. **Migration einspielen** (nach `..._init.sql` und `..._platform.sql`):
   Supabase → SQL Editor → Inhalt von `20261208000003_accounts.sql` ausführen.
2. **Anonyme Anmeldungen aktivieren:** Authentication → Sign In / Providers →
   „Allow anonymous sign-ins“ einschalten. (Ohne diese Einstellung funktioniert nur
   die Registrierung mit E-Mail.)
3. **Turnstile (empfohlen, kostenlos):** Cloudflare-Konto → Turnstile → Widget für
   die Domain anlegen. *Site Key* als `VITE_TURNSTILE_SITE_KEY` in Netlify
   eintragen; *Secret Key* in Supabase → Authentication → Attack Protection →
   „Enable Captcha protection“ (Anbieter Turnstile) eintragen.
4. **Zwei-Faktor:** Authentication → Multi-Factor → TOTP muss aktiv sein (bei
   Supabase standardmäßig an).
5. **Aufräumen:** Database → Extensions → `pg_cron` aktivieren, dann im SQL Editor:
   `select cron.schedule('scriptavelle-purge', '17 3 * * *', 'select private.purge_stale()');`
   (entfernt nicht verknüpfte anonyme Gerätesitzungen nach 1 Tag, nie bestätigte
   E-Mail-Registrierungen nach 7 Tagen, alte Ratenbegrenzungen, seit 90 Tagen
   abgelaufene Support-Freigaben und Protokolleinträge älter als 400 Tage).
6. **Ersten Owner festlegen:** Mit der eigenen E-Mail-Adresse registrieren und
   bestätigen, dann im SQL Editor (Adresse einsetzen):
   ```sql
   update public.accounts set role = 'owner'
    where auth_user_id = (select id from auth.users where email = '<deine-adresse>');
   ```
   Danach in der App mit der E-Mail-Adresse anmelden → Mein Konto → Anmeldung und
   Sicherheit → Zwei-Faktor-Bestätigung einrichten. Erst dann ist `/admin` nutzbar.

## Tests

- `npm run test:db` – u. a. Registrierung ohne E-Mail (keine Ersatzadresse, nur
  bcrypt), Login, Ratenbegrenzung, Code-Wiederherstellung, E-Mail nachtragen
  (mit und ohne Freigabe), Rollen nur mit aal2, Sperren, Support-Freigaben,
  Signup-Schalter, Rechte auf das Schema `private`, 2FA-Pflicht in `uid()`.
- `npm run test:e2e:account` – 34 Prüfungen mit WebKit (iPad quer/hoch) und
  Chromium: Gast → Konto, Sync zwischen Geräten, Konflikte, Offline,
  Benutzername-Konto ohne E-Mail, Code-Reset, Geräte abmelden, E-Mail nachtragen,
  Owner mit TOTP, Sperren/Entsperren, Audit-Protokoll.
