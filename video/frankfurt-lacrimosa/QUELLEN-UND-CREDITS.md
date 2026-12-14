# Frankfurt-Lacrimosa: Quellen, Lizenzen, Credits

## Bildmaterial (alle Aufnahmen echt, keine KI-Bilder, keine Fotos)

| Einstellung im Clip | Commons-Datei | Urheber | Lizenz | Aufnahmedatum | verwendeter Ausschnitt |
|---|---|---|---|---|---|
| 1 Main aus der Dunkelheit (0,24–3,00 s) | [File:Mainkai, Frankfurt 135518.webm](https://commons.wikimedia.org/wiki/File:Mainkai,_Frankfurt_135518.webm) | Quahadi | CC BY-SA 4.0 | 08.08.2022 | 8,00–10,76 s |
| 2 Skyline/Bankenviertel (3,00–7,04 s) | [File:Main Tower, Frankfurt 125859.webm](https://commons.wikimedia.org/wiki/File:Main_Tower,_Frankfurt_125859.webm) | Quahadi | CC BY-SA 3.0 Unported | 08.08.2022 | 1,95–5,99 s |
| 3 Commerzbank-Tower, Kante (7,04–11,32 s) | [File:Main Tower, Frankfurt 125745.webm](https://commons.wikimedia.org/wiki/File:Main_Tower,_Frankfurt_125745.webm) | Quahadi | CC BY-SA 3.0 Unported | 08.08.2022 | 13,22–17,50 s |
| 4 EZB-Totale (11,32–18,00 s) + Reserve | dieselbe Datei wie 3 | Quahadi | CC BY-SA 3.0 Unported | 08.08.2022 | 24,50–31,18 s, Reserve 31,18–36,18 s (stabilisiert) |

Verwendet wurden die 1080p-Fassungen der 4K-Originale (Download: `fetch_clips.sh`).

**Bearbeitungen** (für die Lizenzangabe „bearbeitet“): gekürzt, auf 25 fps umgerechnet,
EZB-Einstellung digital stabilisiert (fester, leicht vergrößerter Bildausschnitt, keine Zoomfahrt),
Abblende aus Schwarz am Anfang, Titel und dunkler Verlauf im oberen Bildbereich.

### Motivprüfung
- **EZB:** Der Turm in Einstellung 4 ist der Neubau der Europäischen Zentralbank im Ostend
  (Doppelturm an der Großmarkthalle, Sonnemannstraße), vom Main Tower aus nach Osten gesehen, mit Main,
  Dom und Mainbrücken davor. Es ist *nicht* der Eurotower am Willy-Brandt-Platz und nicht die Euro-Skulptur.
- **Vor dem Chor ist die EZB nicht im Bild.** Kontrolliert wurden alle drei Einstellungen. Eine zuerst gewählte
  Wasseraufnahme vom Eisernen Steg wurde verworfen, weil am rechten Rand schon der EZB-Turm stand.

### Credit-Zeile für den Abspann (Vorschlag)
> Filmaufnahmen Frankfurt: Quahadi, Wikimedia Commons, CC BY-SA 3.0 / CC BY-SA 4.0 (bearbeitet).
> „Main Tower, Frankfurt 125745/125859“, „Mainkai, Frankfurt 135518“.

**Hinweis zu CC BY-SA (Share-Alike):** Wird der fertige Film veröffentlicht, muss diese Sequenz
(bzw. der Film als Bearbeitung) ebenfalls unter CC BY-SA weitergegeben werden. Für eine schulinterne
Vorführung genügt die Namensnennung. Für eine Veröffentlichung, etwa auf YouTube, die Lehrkraft fragen.

## Musik: bitte klären
- Die mitgelieferte Datei ist eine **Handy-Bildschirmaufnahme eines YouTube-Videos**
  („Mozart - Lacrimosa“, hochgeladen von @DarkBloodAndDead666). Sie ist keine eigene Aufnahme.
- Mozarts Komposition ist gemeinfrei, **die Einspielung (Orchester/Chor/Label) aber in der Regel nicht.**
  Interpret und Label sind im Mitschnitt nicht genannt.
- Für die Vorführung im Unterricht ist das meist unproblematisch, für eine Veröffentlichung nicht.
  Gemeinfreie oder CC-lizenzierte Lacrimosa-Aufnahmen gibt es z. B. bei Musopen oder Wikimedia Commons.
  Bei einer anderen Aufnahme liegt der Choreinsatz woanders: `music.offset` in `edl.json` so setzen,
  dass der Chor wieder auf Frame 283 fällt.
- Die Musikdatei liegt deshalb nicht im Git-Repository (siehe `.gitignore`).
