/**
 * Utilidades de MP4 (ISO BMFF) sem dependências.
 *
 * O principal: `mergeFragmented` junta uma faixa de vídeo e uma de áudio, ambas em MP4
 * fragmentado (o formato de DASH, CMAF/HLS e das faixas separadas do Facebook/Instagram),
 * num único MP4 — sem recodificar, sem perda de qualidade.
 */
import { t as tr } from './i18n';

export interface Box {
  type: string;
  start: number; // posição do cabeçalho
  size: number; // tamanho total (cabeçalho + conteúdo)
  headerSize: number;
}

const td = new TextDecoder('latin1');

export function readBoxes(buf: Uint8Array, from = 0, to = buf.length): Box[] {
  const out: Box[] = [];
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = from;
  while (p + 8 <= to) {
    let size = dv.getUint32(p);
    const type = td.decode(buf.subarray(p + 4, p + 8));
    let headerSize = 8;
    if (size === 1) {
      if (p + 16 > to) break;
      size = Number(dv.getBigUint64(p + 8));
      headerSize = 16;
    } else if (size === 0) {
      size = to - p; // até o fim
    }
    if (size < headerSize || p + size > to) {
      // Caixa cortada (ex.: leitura parcial): devolve o que deu para ler.
      out.push({ type, start: p, size: Math.max(size, headerSize), headerSize });
      break;
    }
    out.push({ type, start: p, size, headerSize });
    p += size;
  }
  return out;
}

export const children = (buf: Uint8Array, b: Box) => readBoxes(buf, b.start + b.headerSize, b.start + b.size);
export const child = (buf: Uint8Array, b: Box, type: string) => children(buf, b).find((c) => c.type === type);
export const slice = (buf: Uint8Array, b: Box) => buf.subarray(b.start, b.start + b.size);

function findPath(buf: Uint8Array, root: Box, path: string[]): Box | undefined {
  let cur: Box | undefined = root;
  for (const t of path) {
    if (!cur) return undefined;
    cur = child(buf, cur, t);
  }
  return cur;
}

function u32(buf: Uint8Array, pos: number) {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(pos);
}
function setU32(buf: Uint8Array, pos: number, v: number) {
  new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setUint32(pos, v);
}

/** Conteúdo de uma "full box" (depois de versão+flags). */
const fullBody = (b: Box) => b.start + b.headerSize + 4;
const version = (buf: Uint8Array, b: Box) => buf[b.start + b.headerSize];

export interface TrackInfo {
  handler: string; // 'vide' | 'soun' | ...
  width?: number;
  height?: number;
  timescale: number;
}

function trackInfo(buf: Uint8Array, trak: Box): TrackInfo {
  const hdlr = findPath(buf, trak, ['mdia', 'hdlr']);
  const mdhd = findPath(buf, trak, ['mdia', 'mdhd']);
  const tkhd = child(buf, trak, 'tkhd');
  const handler = hdlr ? td.decode(buf.subarray(fullBody(hdlr) + 4, fullBody(hdlr) + 8)) : '';
  const timescale = mdhd ? u32(buf, fullBody(mdhd) + (version(buf, mdhd) === 1 ? 16 : 8)) : 1;
  let width: number | undefined;
  let height: number | undefined;
  if (tkhd) {
    const end = tkhd.start + tkhd.size;
    width = u32(buf, end - 8) >>> 16;
    height = u32(buf, end - 4) >>> 16;
  }
  return { handler, width: width || undefined, height: height || undefined, timescale };
}

/** Lê o início de um arquivo e diz que faixas ele tem (para classificar faixas separadas). */
export function probeTracks(head: Uint8Array): { tracks: TrackInfo[]; fragmented: boolean } {
  const top = readBoxes(head);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov || moov.start + moov.size > head.length) return { tracks: [], fragmented: false };
  const tracks = children(head, moov)
    .filter((b) => b.type === 'trak')
    .map((t) => trackInfo(head, t));
  return { tracks, fragmented: !!child(head, moov, 'mvex') };
}

interface Parsed {
  buf: Uint8Array;
  ftyp?: Box;
  moov: Box;
  trak: Box;
  trex?: Box;
  info: TrackInfo;
  fragments: { moof: Box; mdat: Box; time: number }[];
}

function parseTrack(buf: Uint8Array, label: string): Parsed {
  const top = readBoxes(buf);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) throw new Error(tr('noMoov', { label }));
  const traks = children(buf, moov).filter((b) => b.type === 'trak');
  if (traks.length !== 1) throw new Error(tr('trackCount', { label, n: traks.length }));
  const mvex = child(buf, moov, 'mvex');
  if (!mvex) throw new Error(tr('notFragmented', { label }));
  const info = trackInfo(buf, traks[0]);
  const fragments: Parsed['fragments'] = [];
  for (let i = 0; i < top.length; i++) {
    if (top[i].type !== 'moof') continue;
    const mdat = top.slice(i + 1).find((b) => b.type === 'mdat' || b.type === 'moof');
    if (!mdat || mdat.type !== 'mdat') continue;
    const traf = child(buf, top[i], 'traf');
    const tfhd = traf && child(buf, traf, 'tfhd');
    if (tfhd && buf[tfhd.start + tfhd.headerSize + 3] & 0x01) {
      throw new Error(tr('absOffset'));
    }
    const tfdt = traf && child(buf, traf, 'tfdt');
    let t = fragments.length;
    if (tfdt) {
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const p = fullBody(tfdt);
      t = (version(buf, tfdt) === 1 ? Number(dv.getBigUint64(p)) : dv.getUint32(p)) / info.timescale;
    }
    fragments.push({ moof: top[i], mdat, time: t });
  }
  if (!fragments.length) throw new Error(tr('noFragments', { label }));
  return { buf, ftyp: top.find((b) => b.type === 'ftyp'), moov, trak: traks[0], trex: child(buf, mvex, 'trex'), info, fragments };
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  setU32(out, 0, size);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  let p = 8;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

/** Cópia de uma caixa com o track_ID trocado (tkhd/trex/tfhd). */
function withTrackId(buf: Uint8Array, b: Box, id: number): Uint8Array {
  const copy = slice(buf, b).slice();
  const off = b.headerSize + 4 + (b.type === 'tkhd' ? (copy[b.headerSize] === 1 ? 16 : 8) : 0);
  setU32(copy, off, id);
  return copy;
}

function movieTimescale(p: Parsed): number {
  const mvhd = child(p.buf, p.moov, 'mvhd');
  return mvhd ? u32(p.buf, fullBody(mvhd) + (version(p.buf, mvhd) === 1 ? 16 : 8)) : 1000;
}

/**
 * tkhd.duration e as durações do edit list (elst) estão na escala de tempo do FILME de origem.
 * Ao copiar a trilha para outro filme, precisam ser convertidas — senão um atraso de
 * 0,04 s numa escala de 44100 vira 1,9 s numa escala de 1000 (áudio fora de sincronia).
 */
function rescaleMovieTimes(box: Uint8Array, headerSize: number, type: 'tkhd' | 'elst', from: number, to: number) {
  if (from === to) return;
  const dv = new DataView(box.buffer, box.byteOffset, box.byteLength);
  const v = box[headerSize];
  const body = headerSize + 4;
  const conv = (x: number) => Math.round((x * to) / from);
  if (type === 'tkhd') {
    if (v === 1) dv.setBigUint64(body + 24, BigInt(conv(Number(dv.getBigUint64(body + 24)))));
    else dv.setUint32(body + 16, conv(dv.getUint32(body + 16)));
    return;
  }
  const n = dv.getUint32(body);
  let p = body + 4;
  for (let i = 0; i < n; i++) {
    if (v === 1) {
      dv.setBigUint64(p, BigInt(conv(Number(dv.getBigUint64(p)))));
      p += 20;
    } else {
      dv.setUint32(p, conv(dv.getUint32(p)));
      p += 12;
    }
  }
}

function trakWithId(p: Parsed, id: number, outTimescale: number): Uint8Array {
  const src = movieTimescale(p);
  const parts = children(p.buf, p.trak)
    .filter((c) => c.type !== 'tref') // referências a outras trilhas não valem mais
    .map((c) => {
      if (c.type === 'tkhd') {
        const t = withTrackId(p.buf, c, id);
        rescaleMovieTimes(t, c.headerSize, 'tkhd', src, outTimescale);
        return t;
      }
      if (c.type === 'edts') {
        const copy = slice(p.buf, c).slice();
        for (const e of readBoxes(copy, c.headerSize, copy.length)) {
          if (e.type === 'elst') rescaleMovieTimes(copy.subarray(e.start, e.start + e.size), e.headerSize, 'elst', src, outTimescale);
        }
        return copy;
      }
      return slice(p.buf, c);
    });
  return box('trak', ...parts);
}

function moofWithId(p: Parsed, moof: Box, id: number, seq: number): Uint8Array {
  const copy = slice(p.buf, moof).slice();
  for (const c of readBoxes(copy, 8, copy.length)) {
    if (c.type === 'mfhd') setU32(copy, c.start + c.headerSize + 4, seq);
    if (c.type === 'traf') {
      for (const t of readBoxes(copy, c.start + c.headerSize, c.start + c.size)) {
        if (t.type === 'tfhd') setU32(copy, t.start + t.headerSize + 4, id);
      }
    }
  }
  return copy;
}

/**
 * Junta vídeo + áudio (MP4 fragmentado cada um) num único MP4 fragmentado.
 * Os fragmentos são mantidos intactos (só trocam o número da trilha) e intercalados por tempo.
 */
export function mergeFragmented(videoBytes: Uint8Array, audioBytes: Uint8Array): Blob {
  const v = parseTrack(videoBytes, tr('trackVideo'));
  const a = parseTrack(audioBytes, tr('trackAudio'));
  if (v.info.handler === 'soun' && a.info.handler === 'vide') return mergeFragmented(audioBytes, videoBytes);

  // mvhd do vídeo, com o próximo ID de trilha = 3
  const mvhdBox = child(v.buf, v.moov, 'mvhd');
  if (!mvhdBox) throw new Error(tr('noMvhd'));
  const mvhd = slice(v.buf, mvhdBox).slice();
  setU32(mvhd, mvhd.length - 4, 3);

  const trex = (p: Parsed, id: number) => {
    if (p.trex) return withTrackId(p.buf, p.trex, id);
    // trex padrão (raro faltar)
    const body = new Uint8Array(24);
    setU32(body, 4, id);
    setU32(body, 8, 1);
    return box('trex', body);
  };
  const outTs = movieTimescale(v);
  const moov = box('moov', mvhd, trakWithId(v, 1, outTs), trakWithId(a, 2, outTs), box('mvex', trex(v, 1), trex(a, 2)));
  const ftyp = v.ftyp ? slice(v.buf, v.ftyp) : box('ftyp', new TextEncoder().encode('iso6\0\0\0\0iso6mp41'));

  const frags = [
    ...v.fragments.map((f) => ({ ...f, p: v, id: 1 })),
    ...a.fragments.map((f) => ({ ...f, p: a, id: 2 })),
  ].sort((x, y) => x.time - y.time || x.id - y.id);

  const parts: Uint8Array[] = [ftyp, moov];
  frags.forEach((f, i) => {
    parts.push(moofWithId(f.p, f.moof, f.id, i + 1));
    parts.push(slice(f.p.buf, f.mdat));
  });
  return new Blob(parts as BlobPart[], { type: 'video/mp4' });
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
