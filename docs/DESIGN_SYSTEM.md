# Scriptavelle Design System 1.0

Verbindlich ab Version 2.1.0, für alle Änderungen durch Menschen, Claude und Codex.
Die Werte unten sind aus dem ausgecheckten Code abgelesen (`src/index.css`,
`src/styles/platform.css`, `src/styles/fonts.css`, `src/branding/brand.ts`).
Ändert sich der Code, wird dieses Handbuch im selben Commit nachgezogen.

---

## 1 · Marke und Hierarchie

Scriptavelle ist die Produktmarke. Wiedererkennung: blaues S, warme Flächen,
Serifentitel, echte Handschrift. Der Editor ist ein aufgeräumter Schreibtisch:
Das Papier ist die hellste große Fläche, die Werkzeuge liegen darum herum.

| Rolle | Schreibweise | Quelle im Code |
|---|---|---|
| Produkt | Scriptavelle | `BRAND.product` |
| Produktclaim | Your words. Your style. | `BRAND.claim` |
| Hersteller | MHL Interactive | `BRAND.studio` |
| Dachmarke | MINT-Cochem | `BRAND.umbrella` |
| Markenhinweis | MHL Interactive · Part of MINT-Cochem | `BRAND.attribution` |
| Kampagnenzeile 2.1 | Make it yours. | `BRAND.campaign` – **höchstens einmal** (Landing-CTA). |
| Version | aus `package.json` | `__APP_VERSION__` (Vite-define) |

Wo die Marke steht:

- Favicon, Home-Bildschirm-Icon, Kopfzeile: das Scriptavelle-S (`src/components/Brand.tsx`,
  `public/icons/`). Bei enger Breite reicht das S mit zugänglichem Namen.
- „Über Scriptavelle“ (`src/pages/InfoPages.tsx`) nennt Version, MHL Interactive und
  „Gehört zu: MINT-Cochem“ sowie den Markenhinweis.
- Öffentlicher Footer der Landing: Claim + `.brand-attribution` mit Version.
- **Keine** Werbung, Wasserzeichen oder Markenstreifen in Dokumenten, PDFs, Bildexporten
  oder Druckseiten.
- Intro bleibt kurz und überspringbar, keine eigene Sequenz für die Dachmarke.

### MINT-Cochem

Das Markenblatt (Logo-PDF) lag für 2.1 **nicht** vor. Deshalb wird die Zuordnung
ausschließlich als Text gesetzt (`.brand-attribution`). Es gibt kein nachgebautes
MINT-Logo. Die MINT-Farben (Tinte #15140F, Knochen #ECE7DE, Glut #B8452A,
Stein #D9D3C7, Nacht-Akzent #D0563A) sind auf den Absenderbereich beschränkt und werden
derzeit nicht verwendet. Hinweis: Glut auf Knochen erreicht nur 4,35:1. Für kleinen Text
ist das zu wenig, es eignet sich nur für Grafiken oder großen Text.

Wenn das Markenblatt nachgeliefert wird: Original-Grafik verwenden, Schutzraum zwei
Punktbreiten, Wortmarke ≥ 100 CSS-px (Druck ≥ 25 mm), darunter das Punktezeichen mit
zugänglichem Namen oder weiter der Text.

---

## 2 · Farben

Nur die semantischen Variablen benutzen. Es gibt keine zweite Palette und keine Hexcodes in
Einzelkomponenten (Ausnahmen siehe §8).

| Rolle | Variable | Hell | Dunkel |
|---|---|---|---|
| Seitenhintergrund | `--bg` | #F3F0E8 | #121318 |
| Navigation, Panels | `--panel` | #FFFEFB | #191B22 |
| Papier, helle Flächen | `--surface` | #FFFFFF | #20232B |
| Eingabefeld | `--field` | #FAF8F3 | #17191F |
| Neutrale Auswahl | `--chip` | #EFEBE2 | #272A33 |
| Trennlinie | `--line` | #E3DDD0 | #2F323C |
| Stärkere Trennlinie | `--line-strong` | #CDC6B6 | #434755 |
| Haupttext | `--text` | #1B1D26 | #ECEBE6 |
| Zweittext | `--text-2` | #454857 | #CBCAC4 |
| Zusatzinformation | `--muted` | **#63666F** (2.0: #6C6F7B) | #9A9CA6 |
| Marke, Hauptaktion | `--brand-ink` / `--primary` | #1F2D78 | #4C5FD0 |
| Interaktionsfarbe | `--accent` | #1F2D78 | #AAB6FF |
| Gedrückte Hauptaktion | `--primary-hover` | #172261 | #5B6EE0 |
| Text auf Hauptaktion | `--on-primary` | #FFFFFF | #FFFFFF |
| Ausgewählte Navigation | `--accent-soft` | #E8EBF7 | #272D4A |
| Dezente Hervorhebung | `--accent-tint` | #F4F6FD | #1F2338 |
| Fokus | `--focus` | **#5565B5** (2.0: #8F9BD0) | #6F7FD6 |
| Fehler | `--danger` | #B3261E | #FF8A80 |
| Kurze Statusmeldung | `--toast` | #1D2030 | #2C2F3B |

Weitere vorhandene Variablen: `--seal`, `--glass`, `--note-bg`, `--note-line`, `--shadow`.

**Bewusste Abweichungen in 2.1** (Kontrastprüfung, siehe §7):

- `--muted` #6C6F7B → #63666F. Vorher 4,39:1 auf `--bg` und 4,21:1 auf `--chip`,
  jetzt 5,04 bzw. 4,82.
- `--focus` #8F9BD0 → #5565B5. Vorher 2,37:1 auf `--bg`, für einen Fokusrand zu
  schwach. Jetzt 4,71:1 auf `--bg` und 5,36:1 auf `--surface`.

Regeln:

- Pro Arbeitsbereich **genau eine** dominante Aktion (Primärbutton), wenn es einen
  eindeutigen nächsten Schritt gibt. Beispiele: Übersicht „Text einfügen“, Editor
  „Für Goodnotes teilen“.
- Auswahl nie nur über Farbe zeigen, sondern zusätzlich über Text, Häkchen, Rahmen oder
  `aria-pressed`/`aria-selected`.
- Erfolg: vorhandenes Statusgrün (`.sync-badge.cloud`, #2F7A46 hell / #7FD29B dunkel)
  immer mit Symbol und Text.
- Die Schriftfarbe im Dokument bestimmt der Nutzer. Die UI-Farben gelten nicht fürs Papier.

---

## 3 · Typografie und Abstände

| Einsatz | Variable / Wert |
|---|---|
| Hauptüberschrift, Begrüßung, Markentitel | `--font-display`: Instrument Serif, Iowan Old Style, Palatino, Georgia |
| Navigation, Buttons, Formulare, Fließtext | `--font-ui`: -apple-system, SF Pro Text, Segoe UI, system-ui |
| Handschrift | nur in Dokumenten, Beispielen und der Schriftauswahl |

Richtwerte für neue Komponenten:

- Seitentitel 32–40 px auf dem iPad, kompakt 28–32 px (die Übersicht nutzt
  `.dash-hero.compact h1`).
- Abschnittstitel 17–20 px; Lesetext und Formulare 16–17 px; Bedienelemente 15–17 px;
  Hinweise 13–14 px.
- Zeilenhöhe für längere Texte etwa 1,45.
- Raster 8 px mit 4-px-Zwischenschritten:
  - Symbol–Text 8 px
  - innerhalb von Gruppen 12–16 px
  - zwischen Abschnitten 24–32 px
  - Außenabstand breit 24–32 px, schmal 16 px
- Radius `--radius` = 12 px. Kleine Elemente nutzen 8 px, Pillen 999 px.
- Höchstens eine subtile Schattenebene für schwebende Elemente. Keine verschachtelten
  Kartenstapel, keine großflächigen Verläufe, kein Glas, keine animierten Hintergründe.
- Icons: eigene SVG-Linienicons im Code (Strichstärke 2, `currentColor`), 18–24 px.
  „Teilen“ ist das iPad-Symbol: Quadrat mit Pfeil nach oben. Keine Emojis als
  Funktionssymbole.
- Touch-Ziele für zentrale Aktionen mindestens 44 × 44 px. Bei `pointer: coarse` gilt das
  auch für `.icon-btn`, `.nav-item` und `.nav-folder` (`platform.css`).

---

## 4 · Komponenten

| Komponente | Pfad / Klasse | Hinweise |
|---|---|---|
| Buttons | `.btn` + `.btn-primary` / `.btn-secondary` / `.btn-ghost` / `.btn-danger` (`src/index.css`) | Primär: Blau mit Weiß. Sekundär: `--accent-soft`. Ghost: Textaktion. Deaktiviert: 55 % Deckkraft, Grund per `title` oder `aria-describedby`, wenn er nicht offensichtlich ist. |
| Dialog / Sheet | `Dialog` in `src/components/ui.tsx` | Fokus beim Öffnen (`data-autofocus`), Escape schließt, Fokus kehrt zum Auslöser zurück. Schmal als Sheet mit eigenem Scrollbereich. Nie zwei Dialoge gleichzeitig. |
| Hinweis / Toast | `.toast`, `.toast-error`, `.toast.share-ready` | Kurz, mit Aktion („Jetzt teilen“) und ×. Fehler in `--danger`. |
| Speicherstatus | `SyncBadge` (`src/components/SyncBadge.tsx`) | Ehrliche Zustände. Unter 1240 px nur Symbol (Name bleibt zugänglich). |
| Schnellstart Übersicht | `.quick-row` / `.quick-action` (`src/pages/Dashboard.tsx`, `platform.css`) | Primär „Text einfügen“, dann „Neues Blatt“, dann Karte „Weiterarbeiten“ mit echter Miniatur (`DocThumb`). Höhe reserviert. |
| Text einfügen | `PasteSheet` (`src/components/PasteSheet.tsx`), Logik `src/data/quick.ts` | Zwischenablage erst nach Tippen lesen. Wird sie verweigert, erscheint das Feld mit Anleitung. Genau ein Dokument pro Einfügen. |
| Goodnotes-Teilen | `.gn-split` (`src/pages/Editor.tsx`), Logik `src/export/goodnotes.ts`, Formatwahl `GoodnotesSheet` (`src/components/ExportDialogs.tsx`) | Hauptknopf teilt im letzten Format, der Pfeil wählt das Format. Mehrseitige Dokumente immer als ganzes PDF. |
| Exportdialog | `ExportDialog` (`src/components/ExportDialogs.tsx`) | Alle Formate. Auf schmalen Breiten auch PDF (kein eigener Knopf). |
| Dokumentkarte | `DocThumb`, `.doc-card` (`src/components/LibraryParts.tsx`) | Echte Miniatur, voller Titel als zugänglicher Name, Zeitangabe. |
| Markenhinweis | `.brand-attribution` | Dezenter Text, keine Grafik. |
| Home-Bildschirm-Anleitung | `InstallGuideSheet`, `InstallPromoInline`, `useInstallGuide` (`src/components/InstallGuide.tsx`) | Eine Komponente für Landingpage, Übersicht und Einstellungen. Echtes App-Icon (`AppIcon`), lokale Symbole, Schritte 1–4, „Verstanden“. Gastdaten in Safari → zuerst „Deine Dokumente mitnehmen“. Web-App: „Als Web-App geöffnet“. |
| Empfehlung | `.dash-reco` (`DashRecommendation` in `Dashboard.tsx`), Logik `src/data/recommend.ts` | Höchstens eine pro Sitzung. „Später“ = 7 Tage, „Nicht mehr anzeigen“ = dauerhaft, × = diese Sitzung. Konto- und Installationshinweis stapeln sich nie. |
| Sicherung | `useBackup`, `BackupControls` (`src/components/BackupUi.tsx`), Logik `src/data/backup.ts` + `backupFormat.ts` | „Sicherung speichern“ / „Sicherung importieren“. Vor dem Import Bestätigung mit Inhalt. Nichts wird überschrieben. |

Für jede geänderte Komponente werden geprüft: normal, gedrückt, Tastaturfokus, ausgewählt,
deaktiviert, lädt, leer, offline, Fehler. Die Ergebnisse stehen in §7.

### Editor-Werkzeugleiste je Breite

| Breite | Modus | Verhalten |
|---|---|---|
| ≥ 1241 px | wide | alle Beschriftungen. Speicherstatus mit Text. |
| 1024–1240 px | wide/medium | Speicherstatus nur als Symbol. Goodnotes-Format nur am Pfeil. Leiste 60 px, kein Überlauf (geprüft bei 1366, 1280, 1180, 1024). |
| 900–1279 px | medium | Text und Vorschau nebeneinander, eine Zeile. |
| ≤ 899 px | narrow | zwei Zeilen: (1) Zurück, Titel, Goodnotes, Export; (2) Text/Vorschau, Schrift („Ab“, ab 641 px mit Namen), Stil („Aa“), Status. 115 px bei 430–320 px, nie eine dritte Zeile. PDF im Exportdialog. |

Tippziele in der Leiste: bei Touch (`pointer: coarse`) mindestens 44 × 44 px – auch Titel,
Speicherstatus und Goodnotes-Formatpfeil. Mit Maus mindestens 32 px.

---

## 5 · Bewegung

- Mikrointeraktionen 120–200 ms, Ansichtswechsel 200–350 ms.
- Feedback beginnt beim Tippen (`:active`). Eingaben werden nie bis zum Animationsende
  blockiert.
- `prefers-reduced-motion: reduce`: keine Bewegungen, keine Pflichtwartezeiten. Das Intro
  entfällt bzw. wird verkürzt (`public/boot.js`, `src/intro/`).
- Keine Schleifenanimation im Editor. Ausnahme: das Sync-Symbol dreht sich nur während einer
  echten Synchronisierung und ist bei reduzierter Bewegung abgeschaltet.

---

## 6 · Sprache (Corporate Language)

Natürliches Deutsch. Schüler werden mit „du“ angesprochen. Der Ton ist ruhig, kompetent
und freundlich, ohne Jugendsprache. Englisch nur für Eigennamen und den Claim. Interne
Namen („Quick Flow“, „Smart Engine“) gehören nicht in die Oberfläche.

**Feste Begriffe**

- Übersicht · Dokument · Seite · Handschrift · Schreibprofil
- Sicherung (wieder importierbar) ≠ Export (PDF, PNG …)
- Synchronisieren nur für echten Geräteabgleich
- Home-Bildschirm · Goodnotes · Anmelden · Kostenloses Konto erstellen

**Feste Texte**

| Ort | Text |
|---|---|
| Übersicht mit Namen / ohne | „Willkommen zurück, ‹Anzeigename›.“ / „Willkommen zurück.“ |
| Erster Besuch | „Was möchtest du schreiben?“ mit „Text einfügen“ und „Neues Blatt“ |
| Letzte Arbeit | „Weiter an ‚‹Titel›‘“, bei wenig Platz „Weiterarbeiten“ + Titel |
| Home-Bildschirm | „Scriptavelle mit einem Tipp öffnen“ · „So geht’s“ |
| Konto-Hinweis | „Deinen Stil auf allen Geräten nutzen?“ · „Kostenloses Konto erstellen“ · „Später“ |
| Speicherstatus | „Auf diesem Gerät gespeichert.“ / „Alle Änderungen synchronisiert.“ – Kurzform in der Leiste: „Auf diesem Gerät gespeichert“ · „Synchronisierung läuft“ · „Synchronisiert“ · „Offline“ · „Synchronisierung fehlgeschlagen“ (nie „Synchronisiert“, solange etwas aussteht) |
| Registrierung | Benutzername und Passwort zuerst; „E-Mail, Anzeigename, Profilbild (optional)“ aufklappbar; Erklärungen nie vorausgewählt |
| Rücksprung | „‹ Zurück zu ‚‹Titel›‘“ · „‚‹Titel›‘ ist auf diesem Gerät gespeichert. Danach geht es dort weiter.“ |
| Gastdaten übernehmen | „Inhalte von diesem Gerät in dein Konto übernehmen?“ · Auswahl je Dokument · „Nur auf diesem Gerät lassen“ |
| Offline | „Du bist offline. Deine Änderungen sind auf diesem Gerät gespeichert.“ |
| Speicherfehler | „Speichern fehlgeschlagen. Lass das Dokument geöffnet und versuche es erneut.“ · „Erneut versuchen“ · „Text sichern“ (Datei) |
| Zwischenablage verweigert | „Halte das Textfeld gedrückt und wähle ‚Einsetzen‘.“ |
| Teilen bereit | „Deine PDF ist fertig.“ · „Jetzt teilen“ |
| Leere Suche | „Keine Dokumente für diese Suche gefunden.“ · „Suche löschen“ |
| Goodnotes | „PDF als Seite · PNG als verschiebbares Bild“ · „Mit dem Lasso verschieben oder löschen.“ |
| Formatierung optimieren | Vorschau mit Liste der Änderungen, z. B. „3 Aufzählungspunkte vereinheitlicht“ · „Übernehmen“ · danach 15 s „Formatierung rückgängig“ |
| Wortzähler | zählt sichtbare Wörter: keine `#`, `|`, `**`, Trennzeilen; eine Formel = ein Wort |

Weitere Regeln:

- Abbrechen ist kein Fehler.
- Nie Erfolg in einer fremden App behaupten. Richtig ist „an das Teilen-Menü übergeben“,
  falsch wäre „in Goodnotes gespeichert“.
- Keine erfundenen Namen, Zahlen oder Statistiken.

---

## 7 · Geprüfte Zustände (Stand 2.1.0-Entwicklung)

Kontrast (WCAG-Formel, gerechnet):

| Kombination | Verhältnis |
|---|---|
| `--text` auf `--bg` | 14,75 |
| `--text-2` auf `--bg` | 7,96 |
| `--muted` auf `--bg` / `--panel` / `--chip` | 5,04 / 5,7 / 4,82 |
| `--on-primary` auf `--primary` | 12,32 |
| `--accent` auf `--accent-soft` | 10,36 |
| `--focus` auf `--bg` / `--surface` | 4,71 / 5,36 |
| `--danger` auf `--surface` | 6,54 |
| Dunkel: `--text` auf `--bg` | 15,54 |
| Dunkel: `--muted` auf `--panel` | 6,29 |
| Dunkel: `--on-primary` auf `--primary` | 5,45 |
| Dunkel: `--focus` auf `--bg` | 5,02 |

`--line-strong` auf `--surface` hat 1,7:1. Das reicht nur für Gliederung. Eingabefelder
zeigen ihren Fokus deshalb zusätzlich mit `--focus` und einem `--accent-soft`-Ring.

Tastaturfokus: Die globale Regel `:where(button, a[href], [role=tab] …):focus-visible`
setzt einen 2-px-Rand in `--focus`. Eigene Komponentenregeln haben Vorrang.

Automatisch geprüft (Playwright, WebKit + Chromium):

- Übersicht bei 1024×768, 1180×820, 768×1024 und 390×844: Hauptaktion und letztes
  Dokument sind ohne Scrollen sichtbar.
- Editor-Leiste bei 1366 bis 320 px ohne Überlauf. Zugängliche Namen, z. B.
  „Für Goodnotes teilen (PDF)“ und „Schrift wählen – aktuell …“. Testfall 3 (E2E):
  320/375/390/430/834/1024 px höchstens zwei Zeilen, Schriftknopf sichtbar, Touch-Ziele ≥ 40 px.
- iPad geteilt/frei skaliert (320, 375, 507, 592, 678, 694, 804, 834, 1024, 1180, 1366 px):
  kein Überlauf, schmal getrennte Ansichten „Text“/„Vorschau“, breit nebeneinander,
  Ende der Übersicht erreichbar. Registrierung mit Bildschirmtastatur (sichtbare Höhe 400–690 px):
  alle Felder und „Kostenlos registrieren“ erreichbar.
- Fokusmodus: Mathe-Leiste und Fußzeile werden beim Schreiben (Fokus im Text) voll sichtbar,
  nicht nur per Hover.
- Mehrseitige Tabellen: Kopfzeile wird auf jeder Folgeseite wiederholt.
- Einfügen:
  - Feld bekommt den Fokus.
  - „Übernehmen“ ist ohne Text deaktiviert.
  - Abbrechen legt nichts an.
  - Doppeltippen ergibt genau ein Dokument.
- Goodnotes-Teilen:
  - erstes Teilen als PDF
  - Wiederverwendung der vorbereiteten Datei
  - Abbrechen ohne Fehlermeldung
  - Neuaufbau nach einer Änderung
  - „Jetzt teilen“ als zweiter Tipp
  - mehrseitige Dokumente immer als ganzes PDF

---

## 8 · Bekannte Ausnahmen

- Feste Farben, die keine Variable haben:
  - Statusgrün und -gelb der `SyncBadge`
  - Hinweis- und Warnflächen (`.legal-note`, `.sys-banner.warn`)
  - Toast-Linkfarbe #C9D4FF

  Sie bleiben aus 2.0. Werden sie geändert, wandern sie in Variablen.
- Intro (`.cine-*`): eigene dunkle Bühne mit Weiß-Transparenzen.
- Weihnachtsmodus (`src/components/Festive.tsx`): optional, an die vorhandene Steuerung
  gebunden, verdeckt keine Bedienflächen.
