# Scriptavelle – Projektstatus

Entwicklungsname: **Scriptavelle** (MHL Interactive). Hervorgegangen aus „Schreibblatt“.
Git-Tag `schreibblatt-v1` = letzter Stand vor dem Scriptavelle-Update.

## Bestandsaufnahme (Ausgangsstand)

| Bereich | Dateien | Stand |
| --- | --- | --- |
| UI-Shell | `src/App.tsx`, `src/components/*` | Editor mit Text, Vorschau, Einstellungen; Layouts für Desktop/iPad quer/iPad hoch |
| Handschrift-Engine | `src/engine/layout.ts`, `warp.ts`, `rng.ts`, `hb.ts` | HarfBuzz-Shaping, Glyphen-Warps (4 Varianten), Wort-Jitter, Seed |
| Schriften | `src/fonts/*`, `public/fonts` | 29 OFL/Apache-Schriften, Import TTF/OTF, gezeichnete Handschrift (IndexedDB) |
| Mathe | `src/math/tex.ts`, `src/math/layout.ts`, `src/engine/parse.ts`, `paste.ts` | TeX-Teilmenge, handschriftlicher Formelsatz, Erkennung, ChatGPT-Einfügen |
| Papier | `src/engine/paper.ts` | kariert, liniert, blanko, gepunktet, College, Korrektur, Farben |
| Export | `src/render/pdf.ts`, `src/export/*` | Vektor-PDF, PNG/JPG/ZIP, transparent, Zuschnitt, Web Share, Zwischenablage |
| Speicherung | `src/storage.ts` | localStorage (Text/Einstellungen), IndexedDB (Schriften) |

## Architekturentscheidungen

- **Kein Framework-Wechsel**: React 19 + TypeScript + Vite bleiben. Next.js brächte für eine Canvas-/WASM-lastige Client-App keinen Vorteil.
- **Hash-Routing** (`#/app`, `#/dashboard` …): funktioniert ohne Server-Rewrites auf jedem statischen Hosting, offline im Service Worker und eingebettet.
- **Local-first**: Alle Dokumente liegen in IndexedDB. Mit Konto werden sie zusätzlich mit Supabase synchronisiert. Ohne Backend-Konfiguration läuft die App vollständig lokal (Gastmodus) und zeigt Konto-Funktionen ehrlich als „nicht eingerichtet“.
- **Supabase** (Auth + Postgres + RLS) über `@supabase/supabase-js`. Keine eigene Passwortspeicherung. Zugangsdaten nur über `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
- **Keine Supabase-Storage-Abhängigkeit**: eigene Schriften/Handschriften werden als begrenzte Datenzeilen gespeichert (einfacher selbst zu hosten und zu testen).
- **Admin-Rechte serverseitig**: Tabelle `admins`, nur per SQL/Service-Role beschreibbar; Admin-Daten nur über `security definer`-Funktionen, die `is_admin()` prüfen. Keine Policy gibt Admins Zugriff auf Dokumente.

## Plan / Fortschritt

- [ ] S1 Handschrift-Engine: hierarchisches Variationsmodell, Stiftmodelle
- [ ] S2 Schriftbibliothek, Favoriten, Presets
- [ ] S3 Papier, Mathe-Grafiken, SVG-Export, Vorlagen-Assistent
- [ ] S4 Dokumentenmodell, Dashboard, Router
- [ ] S5 Supabase-Backend, Auth, Sync, Admin
- [ ] S6 Branding, Dark Mode, Intro, Landingpage, Rechtsseiten, PWA
- [ ] S7 Tests, Doku, Deployment

## Benötigte Zugangsdaten (später von MHL Interactive bereitzustellen)

Siehe `.env.example` und `DEPLOYMENT.md` (folgt).

## Bekannte Probleme

(wird fortlaufend ergänzt)

## Testergebnisse

(wird fortlaufend ergänzt)
