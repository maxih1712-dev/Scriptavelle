// Projektdatei erzeugen und importieren (Browser: Bibliothek, Schriftspeicher).

import { createDoc, getDoc, type DocRecord } from '../data/docs';
import type { HandwritingSet } from '../fonts/drawn';
import { DRAWN_PREFIX, getCustomFontRecord, importFontFile, loadHandwriting, saveHandwriting } from '../fonts/manager';
import { safeFileName } from './deliver';
import { describeProject, LIMITS, parseProject, PROJECT_MIME, ProjectError, referencedFontIds, serializeProject, type Project, type ProjectFont, type ProjectHand } from './project';

/** Erzeugt die Projektdatei für ein oder mehrere Dokumente. */
export async function buildProjectFile(docs: DocRecord[], baseName?: string): Promise<{ file: File; warnings: string[] }> {
  if (!docs.length) throw new ProjectError('Keine Dokumente ausgewählt.');
  const warnings: string[] = [];
  const fonts: ProjectFont[] = [];
  const hands: ProjectHand[] = [];
  for (const id of referencedFontIds(docs)) {
    if (id.startsWith(DRAWN_PREFIX)) {
      const h = await loadHandwriting(id);
      if (h) hands.push({ id: h.id, name: h.name, glyphs: h.glyphs, thickness: h.thickness, source: h.source, createdAt: h.createdAt, updatedAt: h.updatedAt });
      else warnings.push('Eine eigene Handschrift wurde auf diesem Gerät nicht gefunden; das Dokument nutzt beim Öffnen die Standardschrift.');
    } else {
      const f = await getCustomFontRecord(id);
      if (f) fonts.push({ id: f.id, name: f.name, fileName: f.fileName, data: f.data });
      else warnings.push('Eine eigene Schrift wurde auf diesem Gerät nicht gefunden; das Dokument nutzt beim Öffnen die Standardschrift.');
    }
  }
  const project: Project = {
    app: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    documents: docs.map((d) => ({ title: d.title, titleLocked: d.titleLocked, text: d.text, settings: d.settings, favorite: d.favorite, createdAt: d.createdAt, updatedAt: d.updatedAt })),
    fonts,
    hands,
  };
  const name = baseName ?? (docs.length === 1 ? docs[0].title : `Scriptavelle-${docs.length}-Dokumente`);
  const file = new File([serializeProject(project)], safeFileName(name, 'scriptavelle'), { type: PROJECT_MIME });
  return { file, warnings };
}

export async function buildProjectFileForIds(ids: string[]): Promise<{ file: File; warnings: string[] }> {
  const docs = ids.map((id) => getDoc(id)).filter((d): d is DocRecord => !!d && !d.deletedAt);
  return buildProjectFile(docs);
}

/** Datei lesen und prüfen (noch nichts speichern). */
export async function readProjectFile(file: File): Promise<{ project: Project; summary: string }> {
  if (file.size > LIMITS.fileBytes) throw new ProjectError('Die Datei ist größer als 40 MB.');
  const text = await file.text();
  const project = parseProject(text);
  return { project, summary: describeProject(project) };
}

export interface ImportOutcome {
  docs: DocRecord[];
  warnings: string[];
}

/**
 * Legt die Dokumente als neue Einträge an. Eigene Schriften und Handschriften werden
 * übernommen (vorhandene gleiche Einträge auf diesem Gerät wiederverwendet).
 * `withHands`: nur mit ausdrücklicher Bestätigung (eigene Handschrift bzw. Einwilligung).
 */
export async function importProject(project: Project, opts: { folderId?: string | null; withHands: boolean }): Promise<ImportOutcome> {
  const warnings: string[] = [];
  const fontMap = new Map<string, string>();
  for (const f of project.fonts) {
    const existing = await getCustomFontRecord(f.id);
    if (existing && existing.data.byteLength === f.data.byteLength) {
      fontMap.set(f.id, existing.id);
      continue;
    }
    try {
      const r = await importFontFile(new File([f.data], f.fileName || 'schrift.ttf'));
      fontMap.set(f.id, r.entry.id);
      if (r.warning) warnings.push(r.warning);
    } catch (e) {
      warnings.push(`Die Schrift „${f.name}“ konnte nicht übernommen werden: ${(e as Error).message}`);
    }
  }
  if (opts.withHands) {
    for (const h of project.hands) {
      const existing = await loadHandwriting(h.id);
      if (existing) {
        fontMap.set(h.id, existing.id);
        continue;
      }
      const now = Date.now();
      const id = `${DRAWN_PREFIX}${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const set: HandwritingSet = { ...h, id, createdAt: now, updatedAt: now, consentAt: now };
      await saveHandwriting(set);
      fontMap.set(h.id, id);
    }
  } else if (project.hands.length) {
    warnings.push('Die eigene Handschrift wurde nicht übernommen; betroffene Dokumente nutzen die Standardschrift.');
  }
  const docs: DocRecord[] = [];
  for (const d of project.documents) {
    let fontId = d.settings.fontId;
    if (fontId.startsWith('eigene:') || fontId.startsWith(DRAWN_PREFIX)) fontId = fontMap.get(fontId) ?? 'mynerve';
    docs.push(
      await createDoc({
        title: d.title,
        titleLocked: d.titleLocked,
        text: d.text,
        settings: { ...d.settings, fontId },
        favorite: d.favorite,
        folderId: opts.folderId ?? null,
      }),
    );
  }
  if (typeof window !== 'undefined' && fontMap.size) window.dispatchEvent(new Event('scriptavelle:fonts-changed'));
  return { docs, warnings };
}
