// Schreibt eine native .goodnotes-Datei mit einzelnen Stiftstrichen.
//
// Das Format ist nicht offiziell dokumentiert. Aufbau und Feldnummern folgen dem
// beobachteten Schema 24 aus dem quelloffenen Projekt „natural-ink“ (MIT,
// github.com/LambertAlpha/natural-ink, docs/goodnotes-format.md), dessen Dateien in
// Goodnotes importiert, radiert und wieder geöffnet wurden. Eigene Umsetzung in
// TypeScript, läuft vollständig lokal auf dem Gerät.
//
// Archiv (ZIP):
//   schema.pb               Feld 1 = 24
//   document.info.pb        leer
//   index.search.pb         leer
//   index.notes.pb          je Seite: Notiz-ID → notes/<ID>
//   index.attachments.pb    je Seite: Anhang-ID → attachments/<ID>
//   index.events.pb         Dokument-, Anhang-, Vorlagen- und Seitenereignisse
//   notes/<ID>              Stiftstriche einer Seite
//   attachments/<ID>        Papier der Seite als PDF (Linien, Karos …) – kein Strich,
//                           daher vom Radierer nicht betroffen
//   thumbnail.jpg           Vorschaubild
//
// Strich: Metadatensatz + Feld 7 mit Apple-LZ4-Rahmen („bv41“ … „bv4$“) um einen
// TPL-Speicherabzug (vuA(v)A(S(uu))A(S(uuuu))vA(f)): Typ 2 (Kugelschreiber), eine
// Breite, Startpunkt, Segmentpaare. Farbe als RGBA-float.

import { zipSync } from 'fflate';
import type { InkPage, InkStroke } from './gnInk';

export const GN_SCHEMA = 24;
/**
 * Goodnotes-Seiteneinheiten je PDF-Punkt. Goodnotes rechnet Seiten und Striche in
 * 132 Einheiten pro Zoll (iPad-Punktraster), PDF in 72 pt pro Zoll. In echten Dateien
 * ist das Papier-PDF 455,04 × 588,45 pt groß, die Seite 834,24 × 1078,82 Einheiten:
 * genau 11/6. Mit gleichen Zahlen für beides zieht Goodnotes das Papier um 1,83× auf.
 */
export const GN_UNITS_PER_PT = 11 / 6;
const TPL_FORMAT = new TextEncoder().encode('vuA(v)A(S(uu))A(S(uuuu))vA(f)\0');
const enc = new TextEncoder();

// ---------------------------------------------------------------------------
// Protobuf-Grundbausteine (Wire-Format)

class Bytes {
  private parts: Uint8Array[] = [];
  private n = 0;
  push(b: Uint8Array): this {
    this.parts.push(b);
    this.n += b.length;
    return this;
  }
  get length(): number {
    return this.n;
  }
  done(): Uint8Array {
    const out = new Uint8Array(this.n);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

export function varint(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('varint erwartet eine nicht negative ganze Zahl');
  const out: number[] = [];
  let v = value;
  while (v > 127) {
    out.push((v % 128) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return Uint8Array.from(out);
}

const cat = (...parts: Uint8Array[]) => {
  const b = new Bytes();
  for (const p of parts) b.push(p);
  return b.done();
};

export function field(n: number, value: Uint8Array | string | number): Uint8Array {
  if (typeof value === 'number') return cat(varint(n * 8), varint(value));
  const raw = typeof value === 'string' ? enc.encode(value) : value;
  return cat(varint(n * 8 + 2), varint(raw.length), raw);
}

export function floatField(n: number, value: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, value, true);
  return cat(varint(n * 8 + 5), b);
}

export const record = (payload: Uint8Array) => cat(varint(payload.length), payload);
const clock = (counter: number) => cat(field(1, 1), field(2, counter));
const wrapped = (value: string, counter = 1) => cat(field(1, value), field(2, clock(counter)));

// ---------------------------------------------------------------------------
// LZ4 (Blockformat) im Apple-Rahmen

/**
 * Gültiger LZ4-Block, der nur aus Literalen besteht. Das ist eine erlaubte
 * Kodierung des Blockformats; jeder LZ4-Decoder liest sie. Die Größe spielt keine
 * Rolle, das ZIP komprimiert ohnehin.
 */
export function lz4LiteralBlock(data: Uint8Array): Uint8Array {
  const head: number[] = [];
  const n = data.length;
  if (n < 15) head.push(n << 4);
  else {
    head.push(0xf0);
    let rest = n - 15;
    while (rest >= 255) {
      head.push(255);
      rest -= 255;
    }
    head.push(rest);
  }
  return cat(Uint8Array.from(head), data);
}

function u32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v, true);
  return b;
}

export function appleLz4(data: Uint8Array): Uint8Array {
  const block = lz4LiteralBlock(data);
  return cat(enc.encode('bv41'), u32(data.length), u32(block.length), block, enc.encode('bv4$'));
}

// ---------------------------------------------------------------------------
// Strich

/** TPL-Speicherabzug eines Kugelschreiberstrichs. */
export function strokeTpl(s: InkStroke): Uint8Array {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < s.pts.length; i += 2) pts.push([s.pts[i], s.pts[i + 1]]);
  if (!pts.length) throw new Error('Leerer Strich');
  // Ein einzelner Punkt wird ein winziges Segment, sonst ginge er verloren
  if (pts.length === 1) pts.push([pts[0][0] + 0.001, pts[0][1]]);
  const segs = pts.length - 1;
  const size = 2 + 4 + 4 + 2 * (segs + 1) + 4 + 8 + 4 + 16 * segs + 2 + 4;
  const v = new DataView(new ArrayBuffer(size));
  let o = 0;
  v.setUint16(o, 2, true); // Typ 2: Kugelschreiber
  v.setFloat32(o + 2, s.width, true);
  v.setUint32(o + 6, segs + 1, true);
  o += 10;
  v.setUint16(o, 0, true); // erster Punkt: Stift aufgesetzt
  o += 2;
  for (let k = 0; k < segs; k++, o += 2) v.setUint16(o, 1, true);
  v.setUint32(o, 1, true);
  v.setFloat32(o + 4, pts[0][0], true);
  v.setFloat32(o + 8, pts[0][1], true);
  v.setUint32(o + 12, segs, true);
  o += 16;
  for (let k = 0; k < segs; k++, o += 16) {
    const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
    // Segmentpaar (Kontrollpunkt, Endpunkt). Der Kontrollpunkt liegt in der Mitte der
    // Strecke: als Kurve wie als Linienzug gelesen ergibt das dieselbe gerade Strecke.
    v.setFloat32(o, (ax + bx) / 2, true);
    v.setFloat32(o + 4, (ay + by) / 2, true);
    v.setFloat32(o + 8, bx, true);
    v.setFloat32(o + 12, by, true);
  }
  v.setUint16(o, 1, true); // leere Zeitdaten
  v.setUint32(o + 2, 0, true);
  const values = new Uint8Array(v.buffer);
  return cat(enc.encode('tpl\0'), u32(8 + TPL_FORMAT.length + values.length), TPL_FORMAT, values);
}

function rgba(c: [number, number, number]): Uint8Array {
  // wie beobachtet: Kanäle in 1/255-Stufen
  const q = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255) / 255;
  return cat(floatField(1, q(c[0])), floatField(2, q(c[1])), floatField(3, q(c[2])), floatField(4, 1));
}

/** Strich von PDF-Punkten in Goodnotes-Seiteneinheiten umrechnen. */
export function toGnUnits(s: InkStroke): InkStroke {
  return { ...s, pts: s.pts.map((v) => v * GN_UNITS_PER_PT), width: s.width * GN_UNITS_PER_PT };
}

export function encodeStroke(s: InkStroke, id: string, counter: number): Uint8Array {
  const meta = cat(field(1, id), field(2, clock(counter)), field(8, 1), field(9, counter), field(14, 1), field(16, GN_SCHEMA));
  const ink = cat(
    field(1, id),
    field(2, appleLz4(strokeTpl(s))),
    field(4, rgba(s.color)),
    field(6, new Uint8Array(0)),
    field(7, field(1, clock(counter))),
    field(9, new Uint8Array(0)),
    field(15, clock(counter)),
    field(20, new Uint8Array(0)),
    field(21, GN_SCHEMA),
  );
  return cat(record(meta), record(field(7, ink)));
}

// ---------------------------------------------------------------------------
// Kennungen

/** Großgeschriebene UUID v4; zufällig, damit jeder Export in Goodnotes ein neues Dokument wird. */
export function randomId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID().toUpperCase();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`.toUpperCase();
}

/** Beobachtete Regel: Seiten-ID gerade, zugehöriger Notizstrom = Seiten-ID + 1. */
export function pageAndNoteId(id: string): [string, string] {
  const last = parseInt(id.slice(-1), 16);
  const even = (last & ~1).toString(16).toUpperCase();
  const odd = (last | 1).toString(16).toUpperCase();
  return [id.slice(0, -1) + even, id.slice(0, -1) + odd];
}

// ---------------------------------------------------------------------------
// Archiv

export interface GnPageInput {
  ink: InkPage;
  /** Papier der Seite als PDF in exakter Seitengröße. */
  paperPdf: Uint8Array;
}

export interface GnDocumentInput {
  title: string;
  pages: GnPageInput[];
  thumbnail?: Uint8Array;
  /** Für Tests: feste Kennungen statt Zufall. */
  newId?: () => string;
}

export function writeGoodnotes(doc: GnDocumentInput): Uint8Array {
  const newId = doc.newId ?? randomId;
  if (!doc.pages.length) throw new Error('Keine Seite zum Exportieren.');
  const docId = newId();
  const documentEvent = cat(
    field(1, docId),
    field(2, wrapped(doc.title || 'Scriptavelle')),
    field(6, wrapped('P')),
    field(9, 'auto'),
    field(11, newId()),
    field(13, 1),
    field(14, 1),
    field(20, GN_SCHEMA),
  );
  const events = new Bytes().push(record(cat(field(1, docId), field(30, documentEvent))));
  const notesIndex = new Bytes();
  const attachmentsIndex = new Bytes();
  const members: Record<string, Uint8Array> = {
    'schema.pb': field(1, GN_SCHEMA),
    'document.info.pb': new Uint8Array(0),
    'index.search.pb': new Uint8Array(0),
  };
  doc.pages.forEach((page, pi) => {
    const [pageId, noteId] = pageAndNoteId(newId());
    const attachmentId = newId();
    const templateId = newId();
    members[`attachments/${attachmentId}`] = page.paperPdf;
    attachmentsIndex.push(record(cat(field(1, attachmentId), field(2, `attachments/${attachmentId}`))));
    notesIndex.push(record(cat(field(1, noteId), field(2, `notes/${noteId}`))));
    const attachment = cat(
      field(1, attachmentId),
      field(2, attachmentId),
      field(5, page.paperPdf.length),
      field(6, docId),
      field(11, newId()),
      field(12, clock(1)),
      field(14, 1),
      field(15, 1),
      field(16, GN_SCHEMA),
    );
    const template = cat(
      field(1, docId),
      field(2, templateId),
      field(4, attachmentId),
      field(5, 1),
      field(6, 1),
      field(8, cat(floatField(1, page.ink.width * GN_UNITS_PER_PT), floatField(2, page.ink.height * GN_UNITS_PER_PT))),
      field(9, 'Scriptavelle Papier'),
      field(11, newId()),
      field(15, 1),
      field(16, 1),
      field(21, GN_SCHEMA),
    );
    const pageEvent = cat(
      field(1, docId),
      field(2, pageId),
      field(3, wrapped(templateId)),
      field(4, wrapped(`A${String(pi).padStart(6, '0')}`)),
      field(11, newId()),
      field(13, 1),
      field(14, 1),
      field(15, GN_SCHEMA),
    );
    events.push(record(cat(field(1, attachmentId), field(6, attachment))));
    events.push(record(cat(field(1, templateId), field(2, template))));
    events.push(record(cat(field(1, pageId), field(54, pageEvent))));
    const notes = new Bytes();
    page.ink.strokes.forEach((s, si) => {
      if (s.pts.length >= 2) notes.push(encodeStroke(toGnUnits(s), newId(), si + 1));
    });
    members[`notes/${noteId}`] = notes.done();
  });
  members['index.notes.pb'] = notesIndex.done();
  members['index.attachments.pb'] = attachmentsIndex.done();
  members['index.events.pb'] = events.done();
  if (doc.thumbnail) members['thumbnail.jpg'] = doc.thumbnail;
  const sorted: Record<string, Uint8Array> = {};
  for (const k of Object.keys(members).sort()) sorted[k] = members[k];
  return zipSync(sorted, { level: 6, mtime: new Date(2026, 0, 1) });
}
