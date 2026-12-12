# Scriptavelle AI – Architekturentwurf

Stand: Version 2.1.0 (Plan ergänzt, §14B). **Scriptavelle AI ist nicht aktiv.** Die App enthält nur die
Ankündigung „Scriptavelle AI – Think it. Write it. – Demnächst verfügbar“ (`#/ai`) mit
einer **gekennzeichneten Demo aus vorbereiteten, von Hand geschriebenen Beispieltexten**
(`src/pages/InfoPages.tsx`). Es gibt keinen KI-Aufruf, keinen API-Schlüssel und keine
Übertragung von Dokumenten. Die Ankündigung lässt sich in der Verwaltung über den
Funktionsschalter `ai_teaser` ausblenden.

Dieses Dokument beschreibt, wie die Funktion später sicher gebaut werden sollte. Bevor
sie aktiviert wird, braucht es eine Entscheidung des Owners über Anbieter, Kosten,
Datenschutz-Folgenabschätzung und Anpassung der Datenschutzerklärung.

## Ziele

- Aus einer kurzen Beschreibung („Erkläre die Mitternachtsformel“) einen Text erzeugen,
  der direkt im Editor landet und in Handschrift gerendert wird (Markdown + TeX wie heute).
- Bestehenden Text umformulieren, kürzen, gliedern oder auf Fehler prüfen.
- Ausdrücklich **opt-in**, jederzeit abschaltbar, mit klarer Kennzeichnung.

## Grundsätze

1. **Kein Schlüssel im Frontend.** Der Anbieter-Schlüssel liegt ausschließlich als Secret
   in einer serverseitigen Funktion (Supabase Edge Function), nie in `VITE_*`-Variablen.
2. **Nur was die Person abschickt:** Übertragen wird nur der Text der Anfrage
   (Prompt + ggf. ausdrücklich markierter Ausschnitt), nie die Bibliothek, nie Dokumente
   im Hintergrund.
3. **Einwilligung vor der ersten Anfrage** (Dialog mit Anbieter, Zweck, Speicherdauer);
   Widerruf in den Einstellungen.
4. **Keine Speicherung der Inhalte** auf dem eigenen Server; protokolliert werden nur
   Metadaten (Konto-ID, Zeitpunkt, Token-Anzahl, Ergebniscode) für Kosten und Missbrauch.
5. **Anbieter mit Auftragsverarbeitungsvertrag**, ohne Training mit Kundendaten, möglichst
   mit Verarbeitung in der EU.
6. **Kosten unter Kontrolle:** Kontingente pro Konto und Tag, globales Monatsbudget,
   Not-Aus über Funktionsschalter.

## Komponenten

```
Browser (Editor)                         Supabase
┌─────────────────────┐   HTTPS + JWT   ┌──────────────────────────────┐
│ AI-Panel             │ ─────────────▶ │ Edge Function `ai-write`      │
│  - Prompt            │                │  1. JWT prüfen → public.uid() │
│  - „Einfügen“        │ ◀───────────── │  2. Flag `ai` + Einwilligung  │
└─────────────────────┘   Stream (SSE)  │  3. Kontingent (private.limits)│
                                         │  4. Eingabe prüfen/kürzen     │
                                         │  5. Anbieter-API (Secret)     │
                                         │  6. Metadaten → ai_usage      │
                                         └──────────────────────────────┘
```

### Datenbank (neue Migration, noch nicht angelegt)

- `public.feature_flags`: Schalter `ai` (Standard **aus**), getrennt von `ai_teaser`.
- `public.ai_consent (account_id, accepted_at, version)` – RLS: nur eigene Zeile.
- `private.ai_usage (id, account_id, at, input_tokens, output_tokens, status)` – nur
  Funktionen; Admin sieht Summen über eine RPC, nie Inhalte.
- Kontingente über die vorhandene Ratenbegrenzung `private.limits`
  (Schlüssel `ai:<konto>`, z. B. 30 Anfragen pro Tag).

### Edge Function `ai-write`

- Prüft Sitzung, Sperre und Einwilligung serverseitig; ohne gültiges Konto keine Anfrage
  (keine Gast-Nutzung, damit Missbrauch begrenzt bleibt).
- Begrenzt Eingabe (z. B. 4 000 Zeichen) und Ausgabe (z. B. 1 500 Token).
- Systemanweisung: Antwort als Markdown mit TeX in `\( \)` / `\[ \]`, deutsch,
  ohne Links und ohne Bilder – passend zur Handschrift-Engine.
- Streamt die Antwort an den Client; bei Fehlern klare deutsche Meldung.
- Schreibt nur Metadaten in `private.ai_usage`.

### Client

- AI-Panel im Editor (nur sichtbar, wenn Flag `ai` an und Konto angemeldet).
- Erste Nutzung → Einwilligungsdialog; danach Prompt-Feld, Vorschläge, „Einfügen“ /
  „Ersetzen“ / „Verwerfen“. Eingefügter Text ist normaler Dokumenttext.
- Status „Wird geschrieben …“, Abbrechen jederzeit (AbortController).
- Offline oder ohne Konto: Hinweis statt Fehler.

## Sicherheit und Missbrauch

- Prompt-Injection: Die Funktion gibt nur Text zurück und führt keine Aktionen aus; der
  Client fügt Text ausschließlich auf Klick ein.
- Inhaltsfilter des Anbieters aktiv lassen; Sperre von Konten über die vorhandene Verwaltung.
- Kein Logging von Prompts oder Antworten (auch nicht in Fehlerberichten).

## Aktivierung (später, manuelle Schritte des Owners)

1. Anbieter auswählen, Vertrag (AVV) abschließen, Kosten- und Datenschutzprüfung.
2. Datenschutzerklärung um den Abschnitt „Scriptavelle AI“ ergänzen.
3. Migration für Einwilligung/Nutzung einspielen, Edge Function deployen,
   Secret setzen (`supabase secrets set …`).
4. Schalter `ai` zunächst nur für Owner/Admin testen, dann freigeben.

Bis dahin bleibt es bei der Ankündigung; produktive KI-Anfragen sind nicht eingebaut.

---

## Ergänzung 2.1: Ablauf „Frage → Antwort bearbeiten → In Handschrift übernehmen“

Nur Planung. In 2.1 gibt es **keinen** KI-Aufruf, **kein** Anbieter-SDK im Bundle, keinen
Schlüssel im Client, kein Gratis-Kontingent und keine erfundenen Antworten. Die vorhandene
Seite `#/ai` bleibt als „Demnächst verfügbar“ mit der Kennzeichnung
„Demo · vorbereitete Beispiele, keine echte KI“ und lässt sich über `ai_teaser` ausblenden.

### Schritte für Nutzerinnen und Nutzer

1. **Frage stellen** – im Editor-Panel „Scriptavelle AI“ (nur mit Flag `ai` und Konto).
   Optional: **„Markierten Text mitsenden“**. Ohne Markierung geht nur die Frage raus.
2. **Antwort ansehen und bearbeiten** – die Antwort erscheint in einem eigenen, editierbaren
   Feld (nicht im Dokument). Anzeige: Anbieter, Zeichenzahl, „Von einer KI erstellt – bitte prüfen“.
3. **In Handschrift übernehmen** – „Einfügen an der Cursorposition“, „Markierung ersetzen“
   oder „Verwerfen“. Erst dieser Tipp verändert das Dokument; „Rückgängig“ wie beim
   Formatieren (15 s). Danach ist es normaler Dokumenttext und wird wie jeder Text gerendert.

### Nur ausdrücklich ausgewählten Text übergeben

- Der Client liest ausschließlich `textarea.value.slice(selectionStart, selectionEnd)` im Moment
  des Absendens. Kein Zugriff auf `allDocs()`, Titel, Ordner, andere Dokumente oder den Verlauf.
- Vor dem Senden zeigt das Panel genau den Ausschnitt, der übertragen wird
  („Wird gesendet: 312 Zeichen“, aufklappbar). Grenze z. B. 4 000 Zeichen; mehr → Hinweis statt Kürzen.
- Anfrage-Objekt (Vorschlag): `{ question: string, selection?: string, locale: 'de' }` – sonst nichts.
  Keine Dokument-ID, keine Gerätedaten. Serverseitig wird es nicht gespeichert (nur Metadaten, s. o.).
- Die lokale Funktion **„Formatierung optimieren“** (`src/engine/tidy.ts`) bleibt vollständig
  unabhängig und funktioniert offline ohne Konto.

### Technische Leitplanken für die spätere Umsetzung

- Panel als eigener dynamischer Import (`lazyPage`), der nur bei aktivem Flag geladen wird –
  das initiale Bundle wächst nicht.
- Aufruf nur über die Edge Function `ai-write` (siehe oben); der Client kennt keinen Anbieter.
- Abbrechen per `AbortController`; offline: „Scriptavelle AI braucht eine Internetverbindung.
  Dein Dokument ist auf diesem Gerät gespeichert.“
- Keine unfertige KI-Funktion im öffentlichen Dashboard; bis zur Freigabe nur die Ankündigung.

### Offene Entscheidungen (Owner)

| Punkt | Stand |
|---|---|
| Anbieter (EU-Verarbeitung, AVV, kein Training mit Kundendaten) | **offen** |
| Kosten und Betriebsgrenzen (Tages-Kontingent pro Konto, Monatsbudget, Not-Aus) | **offen** |
| Datenschutz: Folgenabschätzung, Datenschutzerklärung, Einwilligungstext, Mindestalter | **offen** |
| Gastnutzung (vorgeschlagen: nein, nur mit Konto) | **offen** |
| Kennzeichnung KI-erstellter Inhalte im Dokument (z. B. Randnotiz) | **offen** |

Bis diese Punkte entschieden sind, wird nichts davon gebaut oder aktiviert.
