# Frankfurt-Lacrimosa (Fassung 2): Quellen, Lizenzen, Credits

Alle Bilder sind echte Filmaufnahmen. Es gibt keine KI-Bilder, keine Fotos und keine Zoomfahrten.

## Bildmaterial

| # | Einstellung | Quelle | Urheber / Rechte | Lizenz / Bedingungen | Ausschnitt in der Quelle |
|---|---|---|---|---|---|
| 1 | Main am Mainkai | [Commons: Mainkai, Frankfurt 135518.webm](https://commons.wikimedia.org/wiki/File:Mainkai,_Frankfurt_135518.webm) | Quahadi | CC BY-SA 4.0 | 9,20–11,88 s |
| 2 | Frankfurt aus der Ferne | [Commons: Main Tower, Frankfurt 125859.webm](https://commons.wikimedia.org/wiki/File:Main_Tower,_Frankfurt_125859.webm) | Quahadi | CC BY-SA 3.0 | 2,00–4,72 s |
| 3 | Glas, Innenraum EZB | EZB: „ECB main building aerial footage“ (22.08.2017), Seite [Footage for TV stations](https://www.ecb.europa.eu/press/tvservices/ondemand/html/index.en.html) | © Europäische Zentralbank | siehe unten | 27,20–29,96 s |
| 4 | Hochhauskante | [Commons: Main Tower, Frankfurt 125745.webm](https://commons.wikimedia.org/wiki/File:Main_Tower,_Frankfurt_125745.webm) | Quahadi | CC BY-SA 3.0 | 15,75–17,11 s |
| 5 | EZB-Kante im Gegenlicht | EZB, wie 3 | © EZB | siehe unten | 22,00–23,56 s, fester Ausschnitt 1200×675 ab (283,0) |
| 6 | EZB, Drohnenflug (Chor) | EZB, wie 3 | © EZB | siehe unten | 13,45–19,09 s |
| 7 | EZB mit Main und Skyline | EZB, wie 3 | © EZB | siehe unten | 75,00–80,44 s, Reserve 80,44–85,44 s |

**Bearbeitungen:** gekürzt, Farbkorrektur (dunkler, kühler, entsättigt), Vignette, Filmkorn, Titel; Einstellung 5 mit festem Bildausschnitt.

### EZB-Material: Bedingungen
- Die EZB stellt das Video auf ihrer Website in der Rubrik „Footage for TV stations“ bereit. Für die einzelnen Videos ist dort
  keine eigene Lizenz genannt.
- Die allgemeinen Nutzungsbedingungen der Website ([Disclaimer](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html)) erlauben die freie
  Nutzung von Informationen, die direkt von der Website stammen. Dabei muss die EZB als Quelle genannt und jede Veränderung ausdrücklich angegeben werden.
- Auf diese Bedingungen stützt sich die Nutzung hier. Sie richten sich allerdings an Medien. **Für eine Veröffentlichung (z. B. YouTube) empfehle ich eine kurze
  Anfrage an die Pressestelle der EZB** (media@ecb.europa.eu). Für die Vorführung im Unterricht ist das Risiko gering.
- Das eingeblendete EZB-Logo oben rechts ist absichtlich nicht entfernt. `"logo_crop": true` in `edl.json` würde es per festem Bildausschnitt
  herausschneiden. Das bitte nur nach Rücksprache und mit Quellenangabe im Abspann.

### Motivprüfung
- Die Einstellungen 5–7 zeigen den EZB-Hauptsitz im Ostend (Doppelturm mit Großmarkthalle). Das ist offizielles Material der EZB.
  Es ist nicht der Eurotower und nicht die Euro-Skulptur.
- Vor dem Chor ist die EZB nur als Innenraum (3) und als Teilansicht der oberen Turmkante im Gegenlicht (5) zu sehen. Ganz sichtbar
  ist sie erst ab Frame 283.

## Credit-Zeilen für den Abspann (Vorschlag)
> Luftaufnahmen EZB: © Europäische Zentralbank, Frankfurt am Main („ECB main building aerial footage“, 2017), bearbeitet.
> Weitere Aufnahmen Frankfurt: Quahadi, Wikimedia Commons, CC BY-SA 3.0 / 4.0, bearbeitet.

**CC BY-SA (Share-Alike):** Wird der Film veröffentlicht, muss diese Sequenz unter CC BY-SA weitergegeben werden.

## Musik: bitte klären
- Die Datei ist eine **Handy-Bildschirmaufnahme eines YouTube-Videos** („Mozart - Lacrimosa“, Kanal @DarkBloodAndDead666).
  Interpret und Label sind nicht genannt.
- Mozarts Komposition ist gemeinfrei, **die Einspielung in der Regel nicht.** Für den Unterricht ist das unproblematisch, für eine Veröffentlichung
  bitte eine freie Aufnahme verwenden, z. B. von Musopen oder Wikimedia Commons. Danach `music.offset` in `edl.json` neu setzen, sodass der Chor
  wieder auf Frame 283 fällt: `offset = Choreinsatz_in_Datei − 11,32 s`.
- Die Musikdatei liegt nicht im Git-Repository.

## Schriften
Playfair Display und DM Mono, SIL Open Font License (Google Fonts).
