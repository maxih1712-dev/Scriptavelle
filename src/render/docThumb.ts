// Vorschaubilder für die Bibliothek: erste Seite in echter Handschrift.
// Dokumente, die auf diesem Gerät noch nie geöffnet wurden (z. B. per Sync vom
// iPad), bekommen so trotzdem eine echte Vorschau statt Rohtext. Es wird immer
// nur ein Bild gleichzeitig berechnet, damit die Oberfläche flüssig bleibt.

import type { DocRecord } from '../data/docs';
import { updateDoc } from '../data/docs';
import { layoutDocument } from '../engine/layout';
import { DEFAULT_SETTINGS, migrateSettings } from '../engine/settings';
import { builtinEntries, listCustomFonts, loadFont } from '../fonts/manager';
import { FALLBACK_FONT_ID } from '../fonts/registry';
import { drawPage } from './canvas';

const WIDTH = 260;
const memo = new Map<string, Promise<string | null>>();
let chain: Promise<unknown> = Promise.resolve();

async function render(d: DocRecord): Promise<string | null> {
  const s = { ...DEFAULT_SETTINGS, ...migrateSettings(d.settings as unknown as Record<string, unknown>) };
  const fallback = await loadFont(FALLBACK_FONT_ID);
  let main = fallback;
  let profile = builtinEntries().find((e) => e.id === s.fontId)?.profile;
  try {
    main = await loadFont(s.fontId);
    if (!profile) profile = (await listCustomFonts()).find((e) => e.id === s.fontId)?.profile;
  } catch {
    main = fallback;
  }
  profile ??= builtinEntries()[0].profile;
  const layout = layoutDocument(d.text, s, { main, profile, fallback });
  const c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = Math.round((WIDTH * layout.paper.height) / layout.paper.width);
  drawPage(c.getContext('2d')!, layout, 0, WIDTH / layout.paper.width, { background: 'paper' });
  const url = c.toDataURL('image/jpeg', 0.78);
  // Nur lokal: das Vorschaubild wird nicht synchronisiert
  await updateDoc(d.id, { thumb: url, pageCount: layout.pages.length }, { touch: false });
  return url;
}

/** Vorschau für ein Dokument ohne gespeichertes Vorschaubild (null bei Fehlern). */
export function docThumb(d: DocRecord): Promise<string | null> {
  const key = `${d.id}:${d.updatedAt}:${d.text.length}`;
  let p = memo.get(key);
  if (!p) {
    p = chain.then(
      () => new Promise<string | null>((res) => requestAnimationFrame(() => render(d).then(res, () => res(null)))),
      () => null,
    );
    chain = p;
    memo.set(key, p);
  }
  return p;
}
