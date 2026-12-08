# Owner-Anleitung: Verwaltung von Scriptavelle

Die Verwaltung erreichst du unter `#/admin` (z. B. `https://scriptavelle.netlify.app/#/admin`). Sie funktioniert nur, wenn ein Supabase-Projekt verbunden ist (siehe `DEPLOYMENT.md`, Abschnitt 0).

## 1. Zugang einrichten (einmalig)

1. In der App mit **E-Mail-Adresse** registrieren und die Bestätigungs-Mail öffnen.
2. Im Supabase-Dashboard → *SQL Editor* die eigene Rolle auf `owner` setzen. Den Befehl findest du in `DEPLOYMENT.md`, Abschnitt 3, Punkt 5. Den Owner kann man **nur** so festlegen, nicht aus der App.
3. In der App **mit der E-Mail-Adresse** (nicht mit dem Benutzernamen) anmelden → *Mein Konto → Anmeldung und Sicherheit* → **Zwei-Faktor-Bestätigung** einrichten. Das geht mit einer Authenticator-App, z. B. der Passwörter-App auf dem iPhone oder iPad, Google Authenticator oder 1Password.
4. `#/admin` öffnen. Fehlt noch eine Voraussetzung, zeigt die Seite an, welche (✓/•).

Alle Berechtigungen prüft der **Server**: Wer die Oberfläche manipuliert, bekommt trotzdem keine Daten.

## 2. Rollen

| Rolle | Darf |
| --- | --- |
| **Owner** | alles; vergibt Rollen (Support, Admin, Owner nur an bestätigte E-Mail-Konten) |
| **Admin** | Benutzer sperren und entsperren, Sitzungen abmelden, *Betrieb* (Wartung, Ankündigung, Funktionen, Weihnachtsmodus, Intro), *Protokoll* |
| **Support** | *Überblick*, Benutzerliste lesen, *Support* (Anfragen, freigegebene Dokumente), *Fehler* |
| **Nutzer / Gast** | kein Zugang |

Alle Rollen mit Verwaltungszugang brauchen eine bestätigte E-Mail-Adresse und die Zwei-Faktor-Bestätigung. Niemand kann sich selbst oder eine gleich- oder höherrangige Rolle sperren.

## 3. Bereiche

- **Überblick:** echte Kennzahlen aus der Datenbank: Nutzer, Dokumente, aktive Sitzungen (24 h), Fehler (1 h), Datenbankgröße. Es gibt keine geschätzten oder erfundenen Werte.
- **Benutzer:** Suche nach Benutzername, Anzeigename oder E-Mail. Je Konto siehst du Rolle, Registrierungsdatum, letzte Aktivität, Anzahl der Dokumente und Geräte. Aktionen:
  - **Sperren**, befristet oder unbefristet. Den Grund bekommt der Nutzer angezeigt; seine Sitzungen werden beendet.
  - **Entsperren.**
  - **Alle Sitzungen abmelden.**
  - **Rolle ändern** (nur Owner).

  Dokumentinhalte sind hier **nicht** sichtbar.
- **Support:**
  - *Supportanfragen und Rückmeldungen* aus der App, die du als erledigt markieren kannst.
  - *Freigegebene Dokumente*: Ein Nutzer kann im Editor ein einzelnes Dokument für den Support freigeben. Die Freigabe ist zeitlich begrenzt und vom Nutzer jederzeit widerrufbar; jedes Öffnen wird protokolliert. Andere Dokumente sind nicht einsehbar.
- **Betrieb** (Admin/Owner):
  - *Wartungshinweis*: Die App pausiert die Synchronisierung; lokales Arbeiten geht weiter.
  - *Ankündigung für alle.*
  - *Funktionen* (Feature-Schalter, z. B. Registrierung, Vorlagen-Scan, Scriptavelle-AI-Vorschau).
  - *Weihnachtsmodus*: Automatisch 1. Dezember – 6. Januar / Immer an / Aus. Nutzer können ihn für sich selbst abschalten.
  - *Intro für Erstbesucher*: Standard / Immer vollständig / Immer kurz.
  - *Systemstatus*: Schema-Version, Postgres, Datenbankzeit, gedrosselte Schlüssel, unverknüpfte Gerätesitzungen.
- **Fehler:** anonymisierte Fehlerberichte. Sie kommen nur von Nutzern, die das in den Einstellungen erlaubt haben, und enthalten keine Dokumentinhalte.
- **Protokoll** (Admin/Owner): Audit-Log aller Verwaltungsaktionen (Rollen, Sperren, Schalter, Einstellungen), sicherheitsrelevanter Kontoereignisse (Passwort, Benutzername, Wiederherstellungscode, Sitzungen) und jedes Support-Zugriffs, mit Zeit, Ausführendem, Betroffenem und Details.

## 4. Regelmäßige Aufgaben

- **Aufräumen** per `pg_cron` einmalig einrichten (`docs/ACCOUNTS.md`, „Einrichtung“, Punkt 5). Das entfernt unter anderem verwaiste Gerätesitzungen und nie bestätigte Registrierungen.
- **Datensicherung** im kostenlosen Supabase-Tarif selbst erledigen (`DEPLOYMENT.md`, Abschnitt 5).
- **Supabase-Dashboard-Zugang** klein halten und mit Zwei-Faktor schützen: Wer ihn hat, kann die Datenbank technisch einsehen.
- **Updates veröffentlichen:** Änderungen auf `main` werden von Netlify automatisch ausgeliefert. Neue Migrationen in `supabase/migrations/` vorher im SQL Editor ausführen.

## 5. Wenn etwas nicht geht

| Problem | Lösung |
| --- | --- |
| `#/admin` zeigt „Kein Zugang“ | Rolle in `public.accounts` prüfen (SQL) |
| „Zusätzliche Bestätigung nötig“ | mit E-Mail anmelden, E-Mail bestätigen, Zwei-Faktor einrichten und in dieser Sitzung bestätigen |
| Registrierung mit Benutzername schlägt fehl | in Supabase *Allow anonymous sign-ins* einschalten; Migration 3 eingespielt? |
| Bestätigungs-Mails kommen nicht an | eigenen SMTP-Zugang eintragen (`DEPLOYMENT.md`, Abschnitt 0, Punkt 5) |
| Zwei-Faktor-Gerät verloren | im Supabase-Dashboard → *Authentication → Users* → Konto → MFA-Faktor entfernen, danach neu einrichten |
