# Intro

Austauschbare Eröffnung „Kante – Ballon – Punkt“. Schnittstelle in `types.ts`, Ablauf in `intro.ts`.
Ob das Intro läuft, entscheidet das Inline-Skript aus `renderHead()` in `src/site/render.ts` vor dem ersten Bild
(erste Sitzung, keine reduzierte Bewegung, kein Direktlink; `?intro=1` erzwingt, `?intro=0` unterdrückt).

Vollständige Beschreibung, Storyboard, Tests und bekannte Schwachstellen: [`CLAUDE_INTRO_PROMPT.md`](../../CLAUDE_INTRO_PROMPT.md).
