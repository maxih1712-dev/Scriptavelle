# Frankfurt-Lacrimosa (Sozialkunde-Video „Der Euro“, 02:38–02:56)

18-Sekunden-Sequenz nach dem Kofferdeckel: aus Schwarz zum Main, Skyline, Hochhauskante,
und auf dem ersten Choreinsatz die Totale der EZB.

## Schnittplan (25 fps, 450 Frames)

| Frames | Zeit im Clip | Gesamtfilm | Bild |
|---|---|---|---|
| 0–5 | 0,00–0,24 s | 02:38,00 | Schwarz (Musik läuft ab Frame 0) |
| 6–74 | 0,24–3,00 s | 02:38,24 | Main am Mainkai, taucht über 1 s aus Schwarz auf |
| 75–175 | 3,00–7,04 s | 02:41,00 | Skyline vom Main Tower (Messeturm, Westend) |
| 176–282 | 7,04–11,32 s | 02:45,04 | Bankenviertel, Commerzbank-Tower schiebt sich ins Bild |
| **283–449** | **11,32–18,00 s** | **02:49,32** | **EZB-Totale, harter Schnitt auf „La-“** |
| 385–396 | 15,40–15,88 s | 02:53,40 | Titel blendet über 12 Frames ein |

- **Choreinsatz in der Musikdatei:** 11,60 s (Pegelanstieg ab 11,44 s, deutlicher Onset 11,60 s).
- **Choreinsatz im fertigen Clip:** 11,32 s = Frame 283 = 02:49,32 im Gesamtfilm.
  Die ersten 0,28 s der Musikdatei sind digitale Stille und werden abgeschnitten, damit die Streicher sofort einsetzen.
- Musik in Originaltempo und -tonhöhe, ab 15,6 s sanft ausgeblendet bis 18,0 s.
- EZB-Totale: 4,08 s ohne Schrift, danach Titel, kein Schnitt bis zum Ende, keine Abblende.

## Neu rendern

```bash
./fetch_clips.sh                 # Commons-Clips nach clips/
# Musik nach music/lacrimosa.m4a legen
python3 render.py edl.json       # -> out/
```

Clips tauschen: in `edl.json` bei `shots.<name>` die Datei und den Startpunkt `in` ändern.
Für eine andere Musikaufnahme `music.offset` so wählen: `offset = Choreinsatz_in_Datei − 11,32`.

Benötigt: ffmpeg mit libx264, libfreetype, vid.stab; Python 3.
Schriften: Playfair Display, DM Mono (SIL Open Font License, Google Fonts) liegen in `fonts/`.

Quellen und Lizenzen: siehe `QUELLEN-UND-CREDITS.md`.
