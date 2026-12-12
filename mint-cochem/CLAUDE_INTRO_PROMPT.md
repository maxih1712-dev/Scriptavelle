# Übergabe: Intro der MINT-Cochem-Website

Den Block unten vollständig in eine neue Claude-Sitzung kopieren, die im Repository arbeitet.

![Finale Titelansicht](docs/screenshots/titelansicht-desktop.jpg)

![Intro-Ablauf, Desktop](docs/screenshots/intro-ablauf-desktop.jpg)

---

```text
Du arbeitest am Intro der Website der MINT-Cochem Gruppe (Ordner mint-cochem/ im Repository, Vite + TypeScript, ohne Framework).
Das Intro ist eine austauschbare Komponente. Die Startseite steht ohne Intro für sich: Ihre Titelansicht (Ballonfoto links, offizielles
MINT-Logo „Auf Dunkel“ rechts) ist der Endzustand, in den das Intro übergeht. Sieh dir zuerst docs/screenshots/titelansicht-desktop.jpg
und docs/screenshots/intro-ablauf-desktop.jpg an.

STARTEN
  cd mint-cochem && npm install && npm run dev       → http://localhost:5300/?intro=1  (erzwingt das Intro)
  ?intro=0 unterdrückt es. Ohne Parameter läuft es nur beim ersten Besuch einer Sitzung (sessionStorage „mint-intro“),
  nie bei prefers-reduced-motion und nie bei Direktlinks mit #anker.

DATEIEN
  src/intro/types.ts     Schnittstelle: PlayIntro(ctx) → { finished: Promise<IntroEndReason>, skip() }
                          IntroEndReason = 'complete' | 'skip' | 'timeout' | 'interrupted' | 'error'
  src/intro/intro.ts     Ablauf (TIMELINE), Laden, Überspringen, Match-Cut. Nur Web Animations API, nur transform/opacity.
  src/main.ts            ruft playIntro({ root, heroLogo }) auf, setzt danach html.intro-done, sendet das Ereignis
                          „mint:intro-end“ und window.__mintIntro.state
  src/site/render.ts     renderHead(): Inline-Skript entscheidet vor dem ersten Bild (Klasse html.intro-pending) und lädt
                          das erste Intro-Bild vor; renderIntroTemplate(): Markup (drei Einstellungen, Körnung, Logo-Ebene,
                          Knopf „Intro überspringen“) als <template>, wird nur bei intro-pending eingesetzt
  src/styles/main.css    Abschnitt „Intro“ (.intro, .intro__shot--1..3, .intro__mark, .intro__skip)
  src/data/photos.json   Bilder: intro-kante (Einstellung 1), intro-sonde (2), titel-ballon (3 und Titelbild).
                          titel-ballon.balloon = Mittelpunkt cx/cy und Radius r des Ballons als Bildanteile – Grundlage des Match-Cuts.
  public/brand/mint-logo-nacht.svg   offizielles Logo; Gruppen punkt-1, punkt-2, punkt-3 (Glut), ring, wortmarke, zusatz.
                          Das Intro klont das Titel-Logo aus dem DOM, das Logo selbst wird nie verändert.

STORYBOARD (TIMELINE in intro.ts, ms)
  0–2000      Einstellung 1: helle, gekrümmte Ballonkante vor fast schwarzem Himmel; langsame Fahrt (scale 1.10→1.17, leichte Verschiebung).
              Das erste Bild ist sofort ein Bild (kein Schwarz).
  2000–3500   Einstellung 2: harter Schnitt auf Ballon mit Leine und Sonde, Silhouetten; ruhiges Zurückziehen (scale 1.09→1.0).
              Auch auf schmalen Bildschirmen erkennbar (object-position 50.3% 38%).
  3500–4650   Einstellung 3: heller Ballon (ESO-Foto) in weicher Vignette, genau auf Position von Punkt 1 des Logos gelegt;
              das Bild wird nur verkleinert (bleibt scharf), bis der Ballonradius 2,4 × Punktradius ist.
  4650        Match-Cut: Ballon → Punkt 1; Punkt 1 schrumpft auf seine Größe, Punkt 2/3/Ring folgen (+150/240/330 ms),
              MINT (+300 ms), COCHEM (+560 ms).
  5550–5800   Logo steht.
  5800–6500   die schwarze Bühne blendet aus; darunter liegt die fertige Titelansicht mit demselben Logo an derselben Stelle
              (kein Sprung zu Schwarz, kein doppeltes Logo). Danach wird die Intro-Ebene entfernt.

ÜBERSPRINGEN UND ABBRUCH
  Knopf, Tippen/Klicken auf die Bühne, Mausrad, Wischen, jede Taste außer Tab → 220 ms Ausblendung, Ebene sofort durchlässig für Zeiger.
  Größenänderung oder verdeckter Tab → 'interrupted'. Erstes Bild nicht innerhalb von max(350, 2400 − performance.now()) ms dekodiert
  → 'timeout' (Titelansicht ohne Intro). Einstellung 2/3 nicht 120 ms vor ihrem Schnitt geladen → 'timeout'.

TESTS
  npm test                                   e2e (Intro startet, Überspringen, kompletter Durchlauf < 8,5 s ohne Sprung, Mausrad,
                                             reduzierte Bewegung, Direktlink #mhl-foundation, langsames Bild, Navigation, Mobilmenü)
  BASE=http://localhost:5300 OUT=/tmp/f node tests/intro-frames.mjs desktop,smartphone
                                             Einzelbilder (alle Animationen angehalten und auf denselben Zeitpunkt gesetzt) und
                                             Bildraten-Messung bei echter Wiedergabe. Immer ansehen, nicht nur laufen lassen.

BEKANNTE SCHWACHSTELLEN
  1. Alle drei Einstellungen sind Fremdfotos (Indiana University South Bend, ESO). Mit eigenen Aufnahmen der MHL-Foundation
     wäre das Intro wirklich eigenes Material. Beim Tausch von titel-ballon balloon.cx/cy/r neu messen.
  2. Schnitt 2→3: von der hellen Silhouetten-Einstellung auf einen fast schwarzen Rahmen mit Ballon in der Vignette.
     Gewollt als „Blende“, wirkt aber hart; Kandidat für Verbesserung (z. B. Einstellung 2 abdunkeln, kurze Überblendung).
  3. Smartphone hochkant: Punkt 1 liegt weit links, daher ist der Ballon zu Beginn von Einstellung 3 links angeschnitten.
  4. Geprüft in Chromium (Desktop, iPad-Formate mit Touch, Smartphone). WebKit/Safari und ein echtes iPad sind noch nicht geprüft.
  5. Frühere Falle: Ausblend-Animationen müssen fill:'forwards' haben, sonst überdecken sie in ihrer Wartezeit die Einblendung
     (dann liegt Einstellung 3 von Anfang an oben). Globales img { max-width: 100% } staucht überbreite Bilder – Einstellung 3 hat max-width: none.

REGELN
  Lautlos, ca. 6–6,5 s, ab der ersten Sekunde überspringbar. Kein Text, keine erfundenen Messwerte, keine blinkenden Elemente.
  Endbild = unverändertes offizielles Logo an seiner Position in der Titelansicht. Fotos schwarz-weiß; Farbe nur im Logo (Glut-Punkt).
  Wenn eine Änderung ruckelt, künstlich wirkt oder das iPad stört: Intro abschalten statt verschlimmbessern – die Startseite
  funktioniert ohne (in main.ts den Aufruf entfernen bzw. im Kopf-Skript play = false).
```
