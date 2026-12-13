// Unabhängiger Leser für .goodnotes-Archive (nur für Tests): ZIP → Protobuf →
// Apple-LZ4 (vollständiger LZ4-Blockdecoder, nicht nur Literale) → TPL-Strichdaten.
// Absichtlich ohne Code aus src/export/gnNative.ts, damit Schreiber und Leser sich
// nicht gegenseitig bestätigen.
import { unzipSync } from 'fflate';

export type Field = { n: number; w: number; v: number | Uint8Array };

function varint(b: Uint8Array, i: number): [number, number] {
  let r = 0, mul = 1;
  for (;;) {
    const c = b[i++];
    r += (c & 127) * mul;
    mul *= 128;
    if (c < 128) return [r, i];
  }
}

export function fields(b: Uint8Array): Field[] {
  const out: Field[] = [];
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 0;
  while (i < b.length) {
    let k: number;
    [k, i] = varint(b, i);
    const n = Math.floor(k / 8), w = k & 7;
    if (w === 0) {
      let v: number;
      [v, i] = varint(b, i);
      out.push({ n, w, v });
    } else if (w === 2) {
      let l: number;
      [l, i] = varint(b, i);
      if (i + l > b.length) throw new Error('Feld länger als Nachricht');
      out.push({ n, w, v: b.subarray(i, i + l) });
      i += l;
    } else if (w === 5) {
      out.push({ n, w, v: dv.getFloat32(i, true) });
      i += 4;
    } else if (w === 1) {
      out.push({ n, w, v: dv.getFloat64(i, true) });
      i += 8;
    } else throw new Error(`Wire-Typ ${w}`);
  }
  return out;
}

export function records(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let i = 0;
  while (i < b.length) {
    let l: number;
    [l, i] = varint(b, i);
    out.push(b.subarray(i, i + l));
    i += l;
  }
  return out;
}

export const str = (v: number | Uint8Array | undefined) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v));
export const get = (fs: Field[], n: number) => fs.find((f) => f.n === n)?.v;

function lz4Block(src: Uint8Array, size: number): Uint8Array {
  const dst = new Uint8Array(size);
  let i = 0, o = 0;
  while (i < src.length) {
    const t = src[i++];
    let ll = t >> 4;
    if (ll === 15) for (let c = 255; c === 255; ) ll += c = src[i++];
    dst.set(src.subarray(i, i + ll), o);
    i += ll;
    o += ll;
    if (i >= src.length) break;
    const off = src[i] | (src[i + 1] << 8);
    i += 2;
    let ml = t & 15;
    if (ml === 15) for (let c = 255; c === 255; ) ml += c = src[i++];
    ml += 4;
    for (let k = 0; k < ml; k++, o++) dst[o] = dst[o - off];
  }
  if (o !== size) throw new Error(`LZ4: ${o} statt ${size} Bytes`);
  return dst;
}

export function appleLz4(b: Uint8Array): Uint8Array {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [];
  let i = 0;
  for (;;) {
    const m = new TextDecoder().decode(b.subarray(i, i + 4));
    if (m === 'bv4$') break;
    if (m === 'bv41') {
      const n = dv.getUint32(i + 4, true), c = dv.getUint32(i + 8, true);
      parts.push(lz4Block(b.subarray(i + 12, i + 12 + c), n));
      i += 12 + c;
    } else if (m === 'bv4-') {
      const n = dv.getUint32(i + 4, true);
      parts.push(b.subarray(i + 8, i + 8 + n));
      i += 8 + n;
    } else throw new Error(`Unbekannter LZ4-Rahmen ${m}`);
  }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface DecodedStroke {
  id: string;
  type: number;
  width: number;
  /** Startpunkt, dann je Segment Kontroll- und Endpunkt */
  start: [number, number];
  segs: [number, number, number, number][];
  rgba: number[];
  format: string;
}

export function decodeTpl(raw: Uint8Array): Omit<DecodedStroke, 'id' | 'rgba'> {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (new TextDecoder().decode(raw.subarray(0, 4)) !== 'tpl\0') throw new Error('kein TPL');
  if (dv.getUint32(4, true) !== raw.length) throw new Error('TPL-Länge stimmt nicht');
  const end = raw.indexOf(0, 8);
  const format = new TextDecoder().decode(raw.subarray(8, end));
  let i = end + 1;
  const type = dv.getUint16(i, true);
  const width = dv.getFloat32(i + 2, true);
  const nFlags = dv.getUint32(i + 6, true);
  i += 10 + 2 * nFlags;
  const nStart = dv.getUint32(i, true);
  const start: [number, number] = [dv.getFloat32(i + 4, true), dv.getFloat32(i + 8, true)];
  i += 4 + 8 * nStart;
  const nSeg = dv.getUint32(i, true);
  i += 4;
  const segs: [number, number, number, number][] = [];
  for (let k = 0; k < nSeg; k++, i += 16) segs.push([dv.getFloat32(i, true), dv.getFloat32(i + 4, true), dv.getFloat32(i + 8, true), dv.getFloat32(i + 12, true)]);
  i += 2;
  const nTail = dv.getUint32(i, true);
  i += 4 + 8 * nTail;
  if (i !== raw.length) throw new Error(`TPL: ${raw.length - i} Bytes übrig`);
  if (nFlags !== nSeg + 1) throw new Error('TPL: Flags passen nicht zu den Segmenten');
  return { type, width, start, segs, format };
}

/** `lenient`: Striche in anderen TPL-Formaten (Füller, Bleistift …) überspringen statt abzubrechen. */
export function decodeNotes(b: Uint8Array, lenient = false): DecodedStroke[] {
  const out: DecodedStroke[] = [];
  for (const r of records(b)) {
    const f7 = get(fields(r), 7);
    if (!(f7 instanceof Uint8Array)) continue;
    const inner = fields(f7);
    const payload = get(inner, 2);
    if (!(payload instanceof Uint8Array) || str(payload.subarray(0, 3)) !== 'bv4') continue;
    const rgbaMsg = get(inner, 4);
    const rgba = rgbaMsg instanceof Uint8Array ? fields(rgbaMsg).map((f) => f.v as number) : [];
    try {
      out.push({ id: str(get(inner, 1)), rgba, ...decodeTpl(appleLz4(payload)) });
    } catch (e) {
      if (!lenient) throw e;
    }
  }
  return out;
}

export interface DecodedArchive {
  files: Record<string, Uint8Array>;
  schema: number;
  notes: { id: string; path: string }[];
  attachments: { id: string; path: string }[];
  events: Field[][];
}

export function decodeArchive(zip: Uint8Array): DecodedArchive {
  const files = unzipSync(zip);
  const idx = (name: string) => records(files[name] ?? new Uint8Array(0)).map((r) => ({ id: str(get(fields(r), 1)), path: str(get(fields(r), 2)) }));
  return {
    files,
    schema: get(fields(files['schema.pb']), 1) as number,
    notes: idx('index.notes.pb'),
    attachments: idx('index.attachments.pb'),
    events: records(files['index.events.pb']).map(fields),
  };
}

/** Punktfolge eines dekodierten Strichs (Start + Endpunkte der Segmente). */
export function strokePoints(s: DecodedStroke): [number, number][] {
  return [s.start, ...s.segs.map((g) => [g[2], g[3]] as [number, number])];
}
