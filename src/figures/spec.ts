// Beschreibung von Grafiken im Text (Codeblöcke ```graph … ``` und ```geo … ```).
//
// Funktionsgraph:                    Geometrie:
//   ```graph                           ```geo
//   x: -3 bis 3                        A(0|0) B(6|0) C(2|4)
//   y: -2 bis 6                        Dreieck ABC
//   f(x) = x^2 - 2                     Kreis M(3|1) r=1,5
//   g(x) = 0,5x + 1                    Winkel BAC α
//   P(1|3)                             rechter Winkel ACB
//   ```                                Strecke AB c
//                                      ```

import { parseNumber, parseTerm, type Fn } from './expr';

export interface FnSpec {
  name: string;
  term: string;
  fn: Fn;
}

export interface PointSpec {
  name: string;
  x: number;
  y: number;
  /** Koordinaten mit beschriften */
  showCoords?: boolean;
}

export interface GraphSpec {
  kind: 'graph';
  x: [number, number];
  y: [number, number] | null;
  fns: FnSpec[];
  points: PointSpec[];
  /** Einheit in cm (optional) */
  unit: number | null;
  grid: boolean;
}

export type GeoItem =
  | { t: 'poly'; pts: string[]; closed: boolean; labels?: (string | null)[] }
  | { t: 'circle'; center: string; r: number }
  | { t: 'angle'; a: string; v: string; b: string; label: string | null; right: boolean };

export interface GeoSpec {
  kind: 'geo';
  points: Map<string, PointSpec>;
  items: GeoItem[];
  unit: number | null;
}

export type FigureSpec = GraphSpec | GeoSpec;

export const FIGURE_LANGS: Record<string, FigureSpec['kind']> = {
  graph: 'graph',
  plot: 'graph',
  funktion: 'graph',
  funktionen: 'graph',
  koordinatensystem: 'graph',
  geo: 'geo',
  geometrie: 'geo',
  zeichnung: 'geo',
};

const POINT_RE = /([A-ZÄÖÜ][A-Za-z0-9'′]*|[a-z]'?)\s*\(\s*([^|;()]+?)\s*[|;]\s*([^|;()]+?)\s*\)/g;
const NUM = '(-?[0-9.,]+(?:\\s*π|pi)?|-?π|-?pi)';
const RANGE_RE = new RegExp(`^([xy])\\s*[:=∈]\\s*\\[?\\s*${NUM}\\s*(?:bis|\\.\\.|…|,|;)\\s*${NUM}\\s*\\]?$`, 'i');

function splitPoints(s: string): string[] {
  // „ABC“ → A, B, C; „A B C“ oder „A,B,C“ ebenso; „A'B'C'“ mit Strichen
  const t = s.replace(/[\s,;]+/g, '');
  return t.match(/[A-ZÄÖÜ][0-9'′]*/g) ?? [];
}

export function parseFigure(kind: FigureSpec['kind'], body: string): { spec: FigureSpec; errors: string[] } {
  const errors: string[] = [];
  const lines = body
    .split('\n')
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean);
  if (kind === 'graph') {
    const spec: GraphSpec = { kind: 'graph', x: [-5, 5], y: null, fns: [], points: [], unit: null, grid: false };
    for (const l of lines) {
      const r = RANGE_RE.exec(l);
      if (r) {
        const a = parseNumber(r[2]);
        const b = parseNumber(r[3]);
        if (a === null || b === null || !(b > a)) errors.push(`Bereich nicht lesbar: ${l}`);
        else if (r[1].toLowerCase() === 'x') spec.x = [a, b];
        else spec.y = [a, b];
        continue;
      }
      const u = /^(einheit|unit)\s*[:=]\s*([0-9.,]+)\s*(cm)?$/i.exec(l);
      if (u) {
        spec.unit = parseNumber(u[2]);
        continue;
      }
      if (/^(raster|gitter|grid)$/i.test(l)) {
        spec.grid = true;
        continue;
      }
      const f = /^(?:\\?\(?\s*)?([a-zA-Z][a-zA-Z0-9_']{0,3})\s*\(\s*x\s*\)\s*=\s*(.+?)\s*\\?\)?$/.exec(l) ?? /^(y)\s*=\s*(.+)$/.exec(l);
      if (f) {
        try {
          spec.fns.push({ name: f[1], term: f[2], fn: parseTerm(f[2]) });
        } catch (e) {
          errors.push(`${f[1]}(x): ${(e as Error).message}`);
        }
        continue;
      }
      const pts = [...l.matchAll(POINT_RE)];
      if (pts.length) {
        for (const m of pts) {
          const x = parseNumber(m[2]);
          const y = parseNumber(m[3]);
          if (x === null || y === null) errors.push(`Punkt nicht lesbar: ${m[0]}`);
          else spec.points.push({ name: m[1], x, y, showCoords: true });
        }
        continue;
      }
      errors.push(`Nicht verstanden: ${l}`);
    }
    if (spec.fns.length > 6) spec.fns = spec.fns.slice(0, 6);
    if (spec.x[1] - spec.x[0] > 60) spec.x = [spec.x[0], spec.x[0] + 60];
    if (spec.y && spec.y[1] - spec.y[0] > 60) spec.y = [spec.y[0], spec.y[0] + 60];
    return { spec, errors };
  }

  const spec: GeoSpec = { kind: 'geo', points: new Map(), items: [], unit: null };
  const need = (names: string[], line: string) => {
    const missing = names.filter((n) => !spec.points.has(n));
    if (missing.length) errors.push(`Punkt ${missing.join(', ')} fehlt (${line})`);
    return missing.length === 0;
  };
  for (const raw of lines) {
    let l = raw;
    // Punkte definieren (dürfen auch in anderen Zeilen stehen)
    const pts = [...l.matchAll(POINT_RE)];
    for (const m of pts) {
      const x = parseNumber(m[2]);
      const y = parseNumber(m[3]);
      if (x === null || y === null) errors.push(`Punkt nicht lesbar: ${m[0]}`);
      else spec.points.set(m[1], { name: m[1], x, y });
    }
    l = l.replace(POINT_RE, (_, n) => n).trim();
    const u = /^(einheit|unit)\s*[:=]\s*([0-9.,]+)\s*(cm)?$/i.exec(l);
    if (u) {
      spec.unit = parseNumber(u[2]);
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = /^(dreieck|viereck|fünfeck|sechseck|vieleck|polygon|rechteck|quadrat|trapez|parallelogramm|raute)\s+(.+)$/i.exec(l))) {
      const names = splitPoints(m[2]);
      if (names.length >= 2 && need(names, raw)) spec.items.push({ t: 'poly', pts: names, closed: names.length > 2 });
      continue;
    }
    if ((m = /^(strecke|linie|seite)\s+([A-ZÄÖÜ][0-9'′]*)\s*([A-ZÄÖÜ][0-9'′]*)\s*(?:[:=]\s*)?(.*)$/i.exec(l))) {
      const names = [m[2], m[3]];
      if (need(names, raw)) spec.items.push({ t: 'poly', pts: names, closed: false, labels: [m[4]?.trim() || null] });
      continue;
    }
    if ((m = /^(kreis|k)\s*(?:um\s+)?([A-ZÄÖÜ][0-9'′]*)\s*(?:mit\s+)?r\s*[=:]?\s*([0-9.,]+)\s*(cm)?$/i.exec(l))) {
      const r = parseNumber(m[3]);
      if (r && r > 0 && need([m[2]], raw)) spec.items.push({ t: 'circle', center: m[2], r });
      else if (!r) errors.push(`Radius nicht lesbar: ${raw}`);
      continue;
    }
    if ((m = /^(rechter\s+winkel|winkel)\s+([A-ZÄÖÜ][0-9'′]*)\s*([A-ZÄÖÜ][0-9'′]*)\s*([A-ZÄÖÜ][0-9'′]*)\s*(?:[:=]\s*)?(.*)$/i.exec(l))) {
      const names = [m[2], m[3], m[4]];
      if (need(names, raw)) spec.items.push({ t: 'angle', a: names[0], v: names[1], b: names[2], label: m[5]?.trim() || null, right: /rechter/i.test(m[1]) });
      continue;
    }
    if (!l || /^[A-ZÄÖÜ][0-9'′]*(\s+[A-ZÄÖÜ][0-9'′]*)*$/.test(l)) continue; // nur Punkte
    errors.push(`Nicht verstanden: ${raw}`);
  }
  if (spec.points.size > 40) errors.push('Zu viele Punkte (höchstens 40)');
  return { spec, errors };
}
