/**
 * Goodnotes 6 document writer/reader on top of a template `.goodnotes` file (a ZIP).
 *
 * Template layout: index.events.pb (op log) · index.notes.pb (notes id → notes/<id>) ·
 * notes/<notesId> (stroke records) · index.search.pb + search/* · index.attachments.pb +
 * attachments/<pdf> (paper) · thumbnail.jpg · schema.pb · document.info.pb.
 * The notes id of a page is its page id + 1 (as a 128-bit integer).
 */
import { groupByCharacterId, groupStrokesForExport } from '../inkGroups';
import type { DocumentContent, PageStroke } from '../types';
import { newUuid, randomU32, uuidAdd } from './bytes';
import {
  cloneEvent,
  compareKeys,
  encodeEvents,
  maxLamport,
  orderKeysAfter,
  pageOrderKey,
  pagePaperId,
  parseEvents,
  T_NOTES,
  T_PAGE,
  T_PAPER,
  type EventRecord,
} from './events';

const T_ATTACHMENT = 6;
import * as pb from './protobuf';
import {
  decodeNotesFile,
  decodeStrokeRecord,
  encodeNotesFile,
  geometryToPolylines,
  polylineToGeometry,
  splitNotesFile,
  strokeToRaw,
  type RawRecordPair,
  type StrokeRecord,
} from './stroke';
import { entryData, makeEntry, readZip, replaceEntryData, writeZip, type ZipArchive, type ZipEntry } from './zip';

export const EVENTS = 'index.events.pb';
export const NOTES_INDEX = 'index.notes.pb';
export const ATTACHMENTS_INDEX = 'index.attachments.pb';
export const notesPath = (notesId: string) => 'notes/' + notesId;
export const attachmentPath = (attachmentId: string) => 'attachments/' + attachmentId;

/** Observed constants of stroke headers. */
const DEFAULT_F14 = 5381;
const DEFAULT_SCHEMA = 24;
/** Version stamp counter of freshly drawn, never edited strokes in the sample. */
const NEW_STROKE_COUNTER = 2;

export interface GoodnotesPage {
  pageId: string;
  notesId: string;
  paperId: string;
  orderKey: string;
  /** All stroke records of the page, including deleted ones (tombstones), in file order. */
  strokes: StrokeRecord[];
}

export interface GoodnotesFile {
  documentId: string | undefined;
  pages: GoodnotesPage[];
  zip: ZipArchive;
  events: EventRecord[];
}

function findEntry(zip: ZipArchive, name: string): ZipEntry | undefined {
  return zip.entries.find((e) => e.name === name);
}
function requireEntry(zip: ZipArchive, name: string): ZipEntry {
  const e = findEntry(zip, name);
  if (!e) throw new Error('goodnotes: missing ' + name);
  return e;
}

function sortedPages(events: EventRecord[]): EventRecord[] {
  return events.filter((r) => r.type === T_PAGE).sort((a, b) => compareKeys(pageOrderKey(a), pageOrderKey(b)));
}

/** Decodes a `.goodnotes` file: pages in display order with their stroke records. */
export function readGoodnotes(file: Uint8Array): GoodnotesFile {
  const zip = readZip(file);
  const events = parseEvents(entryData(requireEntry(zip, EVENTS)));
  const pages = sortedPages(events).map((p): GoodnotesPage => {
    const notesId = uuidAdd(p.id, 1);
    const e = findEntry(zip, notesPath(notesId));
    return {
      pageId: p.id,
      notesId,
      paperId: pagePaperId(p),
      orderKey: pageOrderKey(p),
      strokes: e ? decodeNotesFile(entryData(e)) : [],
    };
  });
  return { documentId: events.find((r) => r.type === 30)?.id, pages, zip, events };
}

/** Decodes a `.goodnotes` file to the writer's input model (live strokes in z order). */
export function decodeGoodnotes(file: Uint8Array): DocumentContent {
  return {
    pages: readGoodnotes(file).pages.map((p) => ({
      strokes: p.strokes
        .filter((s) => !s.deleted && s.geometry.starts.length >= 1)
        .sort((a, b) => a.z.index - b.z.index)
        .flatMap((s, characterId): PageStroke[] => {
          const color = { r: s.color[0], g: s.color[1], b: s.color[2], a: s.color[3] };
          const paths = geometryToPolylines(s.geometry);
          if (!paths.length) return [];
          // Multi-path stroke → same characterId so a re-export keeps the letter as one unit.
          return paths.map((points) => ({
            points,
            width: s.geometry.width,
            color: { ...color },
            characterId,
          }));
        }),
    })),
  };
}

interface StrokeContext {
  device: bigint;
  f14: number;
  schema: number;
  seq: number;
}

export { groupStrokesForExport };

type Quad = [number, number, number, number];
/** One pen-down piece: a start point plus quads copied from the continuous stroke curve. */
type CurvePiece = { start: [number, number]; quads: Quad[] };

/** Below this relative spread a letter is written at one constant width (one object). */
const MIN_WIDTH_SPREAD = 0.08;
/** Width step between levels, relative to the letter's thickest tip; small enough to look continuous. */
const LEVEL_STEP = 0.06;
const MAX_WIDTH_LEVELS = 12;
/** Shortest run (in curve segments) before the width may change again. */
const MIN_RUN = 2;

function validWidths(s: PageStroke): number[] | null {
  const w = s.widths;
  if (!w || w.length !== s.points.length || w.length < 2) return null;
  return w.every((x) => Number.isFinite(x) && x > 0) ? w : null;
}

/** Light moving average so pen noise doesn't flip levels back and forth. */
function smoothWidths(w: readonly number[]): number[] {
  return w.map((_, i) => {
    const a = w[Math.max(0, i - 1)]!;
    const b = w[i]!;
    const c = w[Math.min(w.length - 1, i + 1)]!;
    return (a + 2 * b + c) / 4;
  });
}

/**
 * GoodNotes only renders constant-width strokes from us, so a fountain/brush letter is exported
 * as a few width levels. The curve itself is built once for the whole pen-down and its segments
 * are handed out unchanged, so the shape is exactly the user's stroke — no re-smoothing, no
 * straight pieces at the cuts. Returns width → pieces.
 */
export function splitLetterByWidth(group: readonly PageStroke[]): Map<number, CurvePiece[]> {
  const out = new Map<number, CurvePiece[]>();
  const add = (width: number, piece: CurvePiece) => {
    if (!piece.quads.length) return;
    const key = Math.round(width * 1000) / 1000;
    const list = out.get(key);
    if (list) list.push(piece);
    else out.set(key, [piece]);
  };
  const curveOf = (s: PageStroke) => polylineToGeometry(s.points, s.width);
  const whole = (s: PageStroke, width: number) => {
    const g = curveOf(s);
    add(width, { start: g.starts[0]!, quads: g.quads });
  };

  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  let n = 0;
  for (const s of group) {
    for (const w of validWidths(s) ?? [s.width]) {
      if (w < lo) lo = w;
      if (w > hi) hi = w;
      sum += w;
      n++;
    }
  }
  if (!(hi > 0) || !n) {
    for (const s of group) whole(s, s.width);
    return out;
  }
  if ((hi - lo) / hi < MIN_WIDTH_SPREAD) {
    for (const s of group) whole(s, sum / n);
    return out;
  }

  const step = Math.max(hi * LEVEL_STEP, (hi - lo) / MAX_WIDTH_LEVELS);
  const levelCount = Math.max(2, Math.min(MAX_WIDTH_LEVELS, Math.ceil((hi - lo) / step)));
  const levelWidth = (k: number) => lo + (k + 0.5) * ((hi - lo) / levelCount);
  const levelOf = (w: number) =>
    Math.min(levelCount - 1, Math.max(0, Math.floor(((w - lo) / (hi - lo)) * levelCount)));

  for (const s of group) {
    const raw = validWidths(s);
    if (!raw) {
      whole(s, s.width);
      continue;
    }
    const w = smoothWidths(raw);
    const g = curveOf(s);
    // Quad j is shaped around input point j (see polylineToGeometry).
    const widthAt = (j: number) => w[Math.min(j, w.length - 1)]!;
    let cur = levelOf(widthAt(0));
    let runStart = 0;
    for (let j = 1; j <= g.quads.length; j++) {
      if (j < g.quads.length) {
        const target = levelOf(widthAt(j));
        const far = Math.abs(widthAt(j) - levelWidth(cur)) > 1.5 * ((hi - lo) / levelCount);
        if (target === cur || (j - runStart < MIN_RUN && !far)) continue;
        const start: [number, number] =
          runStart === 0 ? g.starts[0]! : [g.quads[runStart - 1]![2], g.quads[runStart - 1]![3]];
        add(levelWidth(cur), { start, quads: g.quads.slice(runStart, j) });
        cur = target;
        runStart = j;
      } else {
        const start: [number, number] =
          runStart === 0 ? g.starts[0]! : [g.quads[runStart - 1]![2], g.quads[runStart - 1]![3]];
        add(levelWidth(cur), { start, quads: g.quads.slice(runStart) });
      }
    }
  }
  return out;
}

function strokeRecordFromPieces(
  pieces: readonly CurvePiece[],
  width: number,
  color: PageStroke['color'],
  ctx: StrokeContext,
  z: number,
): RawRecordPair {
  const nodeTypes: number[] = [];
  const starts: [number, number][] = [];
  const quads: Quad[] = [];
  for (const p of pieces) {
    nodeTypes.push(0, ...p.quads.map(() => 1));
    starts.push(p.start);
    quads.push(...p.quads);
  }
  const rec: StrokeRecord = {
    uuid: newUuid(),
    clock: { counter: NEW_STROKE_COUNTER, rand: randomU32() },
    deleted: false,
    device: ctx.device,
    seq: ++ctx.seq,
    f14: ctx.f14,
    schema: ctx.schema,
    color: [color.r, color.g, color.b, color.a],
    z: { index: z, rand: randomU32() },
    geometry: { version: 2, width, nodeTypes, starts, quads, tail: 1, widths: [] },
  };
  return strokeToRaw(rec);
}

/**
 * Per writing unit (`characterId`: letter parts, accents, touching letters). A ballpoint letter
 * is exactly one GoodNotes object; a fountain/brush letter is one object per tip-width level,
 * all tracing the same continuous curve.
 */
function newStrokeRecords(strokes: readonly PageStroke[], ctx: StrokeContext, zStart: number): RawRecordPair[] {
  let z = zStart;
  const out: RawRecordPair[] = [];

  for (const group of groupByCharacterId(strokes)) {
    const color = group[0]!.color;
    const byWidth = splitLetterByWidth(group);
    // Thin before thick so heavier strokes sit on top, like real ink.
    for (const [width, pieces] of [...byWidth].sort((a, b) => a[0] - b[0])) {
      out.push(strokeRecordFromPieces(pieces, width, color, ctx, z++));
    }
  }

  return out;
}

/**
 * Writes `doc` into a copy of `template`: page 1 = the template's (last) page, further pages are
 * added as clones of it (new paper + page records with fresh ids, order keys sorting after it).
 * Strokes are appended after any records already present on the template page. Unchanged ZIP
 * entries are copied byte for byte.
 */
export async function writeGoodnotes(
  template: Uint8Array,
  doc: DocumentContent,
  /** Called after each page is encoded (`done` of `total`), before the final ZIP is written. */
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const zip = readZip(template);
  const events = parseEvents(entryData(requireEntry(zip, EVENTS)));
  const pages = sortedPages(events);
  if (!pages.length) throw new Error('goodnotes: template has no page');
  const tplPage = pages[pages.length - 1];
  const tplPaperId = pagePaperId(tplPage);
  const tplPaper = events.find((r) => r.type === T_PAPER && r.id === tplPaperId);
  if (!tplPaper) throw new Error('goodnotes: paper record of template page not found');
  const tplNotesId = uuidAdd(tplPage.id, 1);
  const tplNotesEvent = events.find((r) => r.type === T_NOTES && r.id === tplNotesId);
  const tplNotesEntry = requireEntry(zip, notesPath(tplNotesId));
  const existing = splitNotesFile(entryData(tplNotesEntry));
  const existingDecoded = existing.map((r) => decodeStrokeRecord(r.header, r.body));

  const pageDevice = pb.getVarint(tplPage.body, 13);
  const ctx: StrokeContext = {
    device: existingDecoded[0]?.device ?? pageDevice ?? 0n,
    f14: existingDecoded[0]?.f14 ?? DEFAULT_F14,
    schema: existingDecoded[0]?.schema ?? DEFAULT_SCHEMA,
    seq: Math.max(0, ...existingDecoded.map((s) => s.seq)),
  };
  const zAfter = (recs: StrokeRecord[]) => (recs.length ? Math.max(...recs.map((s) => s.z.index)) + 1 : 0);

  const docPages = doc.pages.length ? doc.pages : [{ strokes: [] }];
  const replaced = new Map<string, Uint8Array>();
  const added: ZipEntry[] = [];
  const newEvents: EventRecord[] = [];
  const notesIndexAdds: Uint8Array[] = [];

  // page 1: template page
  const firstNew = newStrokeRecords(docPages[0].strokes, ctx, zAfter(existingDecoded));
  if (firstNew.length) replaced.set(tplNotesEntry.name, encodeNotesFile([...existing, ...firstNew]));
  onProgress?.(1, docPages.length);

  // pages 2..N: clones
  const keys = orderKeysAfter(pageOrderKey(tplPage), docPages.length - 1);
  const lamport = { value: maxLamport(events) };
  let now = Date.now();
  for (let i = 1; i < docPages.length; i++) {
    const pageId = newUuid();
    const notesId = uuidAdd(pageId, 1);
    const ids = new Map([
      [tplPage.id, pageId],
      [tplPaperId, newUuid()],
      [tplNotesId, notesId],
    ]);
    newEvents.push(cloneEvent(tplPaper, { ids, lamport, now: now++ }));
    newEvents.push(cloneEvent(tplPage, { ids, lamport, now: now++, orderKey: keys[i - 1] }));
    const recs = newStrokeRecords(docPages[i].strokes, ctx, 0);
    if (recs.length) {
      if (tplNotesEvent) newEvents.push(cloneEvent(tplNotesEvent, { ids, lamport, now: now++ }));
      added.push(makeEntry(notesPath(notesId), encodeNotesFile(recs)));
      notesIndexAdds.push(pb.encode([pb.str(1, notesId), pb.str(2, notesPath(notesId))]));
    }
    onProgress?.(i + 1, docPages.length);
  }
  if (newEvents.length) replaced.set(EVENTS, encodeEvents([...events, ...newEvents]));
  if (notesIndexAdds.length) {
    const idx = findEntry(zip, NOTES_INDEX);
    const recs = idx ? pb.parseStream(entryData(idx)) : [];
    replaced.set(NOTES_INDEX, pb.encodeStream([...recs, ...notesIndexAdds]));
  }

  const entries: ZipEntry[] = [];
  for (const e of zip.entries) {
    const data = replaced.get(e.name);
    entries.push(data ? replaceEntryData(e, data) : e);
    if (e === tplNotesEntry) entries.push(...added);
  }
  if (!findEntry(zip, NOTES_INDEX) && notesIndexAdds.length) {
    entries.push(makeEntry(NOTES_INDEX, replaced.get(NOTES_INDEX)!));
  }
  return writeZip({ entries, comment: zip.comment });
}

function setVarintField(body: pb.Message, n: number, value: bigint | number): pb.Message {
  return pb.setField(body, pb.varint(n, value));
}

function paperAttachmentId(paper: EventRecord): string {
  const id = pb.getString(paper.body, 4);
  if (!id) throw new Error('goodnotes: paper missing attachment id');
  return id;
}

/**
 * Detach paper from the built-in yellow template identity so GoodNotes shows our PDF
 * instead of rehydrating library ruled paper.
 */
function sanitizeCustomPaper(body: pb.Message): pb.Message {
  let next = pb.setField(body, pb.str(9, 'InkConvert Character Sheet'));
  // Drop ruled-line overlay geometry from the yellow library paper (field 18).
  next = next.filter((f) => f.n !== 18);
  return next;
}

/**
 * Writes a notebook where each page's background is a PDF paper attachment (non-erasable)
 * and the notes layer starts empty so only the user's ink is erasable.
 */
export async function writeGoodnotesWithPaperPdfs(
  template: Uint8Array,
  pagePdfs: readonly Uint8Array[],
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  if (!pagePdfs.length) throw new Error('goodnotes: no paper pages');

  const zip = readZip(template);
  const events = parseEvents(entryData(requireEntry(zip, EVENTS)));
  const pages = sortedPages(events);
  if (!pages.length) throw new Error('goodnotes: template has no page');

  const tplPage = pages[pages.length - 1];
  const tplPaperId = pagePaperId(tplPage);
  const tplPaper = events.find((r) => r.type === T_PAPER && r.id === tplPaperId);
  if (!tplPaper) throw new Error('goodnotes: paper record of template page not found');
  const tplAttachmentId = paperAttachmentId(tplPaper);
  const tplAttachment = events.find((r) => r.type === T_ATTACHMENT && r.id === tplAttachmentId);
  if (!tplAttachment) throw new Error('goodnotes: attachment record not found');
  const tplNotesId = uuidAdd(tplPage.id, 1);
  const tplNotesEvent = events.find((r) => r.type === T_NOTES && r.id === tplNotesId);
  const tplNotesEntry = requireEntry(zip, notesPath(tplNotesId));
  const tplAttachmentEntry = requireEntry(zip, attachmentPath(tplAttachmentId));

  const replaced = new Map<string, Uint8Array>();
  const added: ZipEntry[] = [];
  const newEvents: EventRecord[] = [];
  const notesIndexAdds: Uint8Array[] = [];
  const attachmentIndexAdds: Uint8Array[] = [];
  const lamport = { value: maxLamport(events) };
  let now = Date.now();
  const keys = orderKeysAfter(pageOrderKey(tplPage), Math.max(0, pagePdfs.length - 1));

  // Page 0: swap PDF on the existing paper, clear notes, detach library paper name.
  replaced.set(tplAttachmentEntry.name, pagePdfs[0]!);
  const updatedAttachment: EventRecord = {
    ...tplAttachment,
    body: setVarintField(tplAttachment.body, 5, pagePdfs[0]!.byteLength),
  };
  const updatedPaper: EventRecord = {
    ...tplPaper,
    body: sanitizeCustomPaper(tplPaper.body),
  };
  const eventsWithSize = events.map((r) => {
    if (r === tplAttachment) return updatedAttachment;
    if (r === tplPaper) return updatedPaper;
    return r;
  });
  replaced.set(tplNotesEntry.name, encodeNotesFile([]));
  onProgress?.(1, pagePdfs.length);

  // Pages 1..N: unique paper PDF + empty notes.
  for (let i = 1; i < pagePdfs.length; i++) {
    const pdf = pagePdfs[i]!;
    const pageId = newUuid();
    const notesId = uuidAdd(pageId, 1);
    const paperId = newUuid();
    const attachmentId = newUuid();
    const ids = new Map([
      [tplPage.id, pageId],
      [tplPaperId, paperId],
      [tplNotesId, notesId],
      [tplAttachmentId, attachmentId],
    ]);

    let att = cloneEvent(tplAttachment, { ids, lamport, now: now++ });
    att = { ...att, body: setVarintField(att.body, 5, pdf.byteLength) };
    newEvents.push(att);
    const paperClone = cloneEvent(updatedPaper, { ids, lamport, now: now++ });
    newEvents.push({ ...paperClone, body: sanitizeCustomPaper(paperClone.body) });
    newEvents.push(cloneEvent(tplPage, { ids, lamport, now: now++, orderKey: keys[i - 1] }));
    if (tplNotesEvent) newEvents.push(cloneEvent(tplNotesEvent, { ids, lamport, now: now++ }));

    added.push(makeEntry(attachmentPath(attachmentId), pdf));
    added.push(makeEntry(notesPath(notesId), encodeNotesFile([])));
    notesIndexAdds.push(pb.encode([pb.str(1, notesId), pb.str(2, notesPath(notesId))]));
    attachmentIndexAdds.push(
      pb.encode([pb.str(1, attachmentId), pb.str(2, attachmentPath(attachmentId))]),
    );
    onProgress?.(i + 1, pagePdfs.length);
  }

  replaced.set(EVENTS, encodeEvents([...eventsWithSize, ...newEvents]));

  if (notesIndexAdds.length) {
    const idx = findEntry(zip, NOTES_INDEX);
    const recs = idx ? pb.parseStream(entryData(idx)) : [];
    replaced.set(NOTES_INDEX, pb.encodeStream([...recs, ...notesIndexAdds]));
  }
  if (attachmentIndexAdds.length) {
    const idx = findEntry(zip, ATTACHMENTS_INDEX);
    const recs = idx ? pb.parseStream(entryData(idx)) : [];
    replaced.set(ATTACHMENTS_INDEX, pb.encodeStream([...recs, ...attachmentIndexAdds]));
  }

  const entries: ZipEntry[] = [];
  for (const e of zip.entries) {
    const data = replaced.get(e.name);
    entries.push(data ? replaceEntryData(e, data) : e);
    if (e === tplNotesEntry) entries.push(...added);
  }
  if (!findEntry(zip, NOTES_INDEX) && notesIndexAdds.length) {
    entries.push(makeEntry(NOTES_INDEX, replaced.get(NOTES_INDEX)!));
  }
  if (!findEntry(zip, ATTACHMENTS_INDEX) && attachmentIndexAdds.length) {
    entries.push(makeEntry(ATTACHMENTS_INDEX, replaced.get(ATTACHMENTS_INDEX)!));
  }
  return writeZip({ entries, comment: zip.comment });
}
