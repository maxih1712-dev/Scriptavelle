# Scriptavelle AI – Architekturentwurf

Stand: Version 2.0. **Scriptavelle AI ist nicht aktiv.** Die App enthält nur die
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
