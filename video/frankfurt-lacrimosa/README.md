# Frankfurt-Lacrimosa – Fassung 2 (Sozialkunde-Video „Der Euro“)

22,4 Sekunden (560 Frames, 25 fps, 1920 × 1080). Beginnt nach dem Kofferdeckel im Schwarz und endet auf der EZB,
über die Jon weiterspricht. **Im Gesamtfilm: 02:38,00–03:00,40** (vorher 02:56; Jons Satz rückt um 4,4 s nach hinten).

## Musikalische Timeline und Schnitte

Zeiten in der Musikdatei gemessen mit librosa (Onset-Stärke, RMS, Stimmband 200–1100 Hz, Chroma).
Startversatz der Musik: 0,25 s → Clipzeit = Dateizeit − 0,25 s.

| Musikdatei | Clip | Frame | Musik | Bild |
|---|---|---|---|---|
| 0,29 s | 0,04 s | 1 | Streicher beginnen (vorher digitale Stille) | Schwarz |
| – | 0,24 s | 6 | Seufzerfiguren, pp | 1 Main am Mainkai: Silhouetten, Lichtreflexe auf dem Wasser, Aufblende über 1,8 s |
| 3,17 s | 2,92 s | 73 | Harmoniewechsel (Onset) | 2 Frankfurt aus der Ferne (Bankenviertel vom Main Tower) |
| 5,89 s | 5,64 s | 141 | Harmoniewechsel (F/d) | 3 Glas und Schatten im Inneren der EZB |
| 8,67 s | 8,42 s | 210 | Harmoniewechsel, Spannung steigt | 4 Hochhauskante (Commerzbank-Tower schiebt sich ins Bild), kurz |
| 10,01 s | 9,76 s | 244 | stärkster Harmoniewechsel des Vorspiels (B/A, Dominante) | 5 EZB-Turmkante im Gegenlicht, nur Teilansicht, kurz |
| **11,57 s** | **11,32 s** | **283** | **erster Choreinsatz „La-“** | **6 EZB, Drohnenflug um den ganzen Turm (harter Schnitt, Match Cut auf die Turmkante)** |
| 14,91 s | 14,66 s | 367 | erster Höhepunkt des Crescendos | (keine Störung, Bild wirkt) |
| 16,8 s | 16,55 s | – | Atempause des Chors | |
| 17,21 s | 16,96 s | 424 | zweiter Choreinsatz | 7 EZB mit Main und Skyline des Bankenviertels |
| 18,1–19,1 s | 17,84–18,85 s | 451–471 | Aufbau zum Haupthöhepunkt | Titel blendet ein und steht voll zum Höhepunkt |
| 19,10 s | 18,85 s | 471 | Haupthöhepunkt (lauteste Stelle) | Titel steht, Buchstaben laufen langsam auseinander |
| 21,0–22,4 s | 20,7–22,2 s | – | Phrase klingt aus | Bild bleibt, leichte Tonausblende ab 21,7 s, keine Abblende ins Schwarz |

Die Länge der Einstellungen vor dem Chor nimmt ab (2,7 / 2,7 / 2,8 / 1,4 / 1,6 s), damit sich die Spannung bis zum Choreinsatz verdichtet.

## Look
Einheitliche Farbkorrektur aller Einstellungen: Gradationskurve mit tiefem Schwarz, kühles Blau in Schatten und
Mitten, warm-goldene Lichter, Sättigung ca. 0,8, Vignette, feines Luma-Filmkorn. Die Einstellungen vor dem Chor sind
dunkler belichtet (Tag-zu-Dämmerung), die EZB wird heller („Offenbarung“).

## Titel
Playfair Display in Versalien, weit gesperrt. „FRANKFURT AM MAIN“ klein in blassem Gold, darunter eine feine Goldlinie, die
sich aufzieht, darunter „EUROPÄISCHE / ZENTRALBANK“ in Elfenbein. Einblendung 0,9 s, sanftes Aufsteigen, der Buchstabenabstand
wächst langsam weiter. Gerendert mit Pillow (`title_frames/`).

## Neu rendern
```bash
./fetch_clips.sh                          # Commons- und EZB-Clips nach clips/
# Musik nach music/lacrimosa.m4a legen
python3 render.py edl.json --fresh        # alle drei Fassungen nach out/
python3 render.py edl.json main           # nur Hauptfassung (Einstellungen aus dem Cache)
```
Clips tauschen: In `edl.json` unter `shots` Datei, In-Punkt `in` und Länge `frames` ändern (Summe + 6 Schwarzframes = 560).
`"logo_crop": true` schneidet das EZB-Logo in den EZB-Aufnahmen heraus (fester Ausschnitt 1,12×), nur nach Rücksprache, siehe Credits.

Benötigt: ffmpeg (libx264, libfreetype, vid.stab), Python 3 mit Pillow; für die Analyse librosa.
Quellen und Lizenzen: `QUELLEN-UND-CREDITS.md`.
