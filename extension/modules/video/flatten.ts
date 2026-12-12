/**
 * MP4 fragmentado -> MP4 comum ("plano"), sem recodificar.
 *
 * HLS, DASH e as faixas separadas chegam como MP4 fragmentado (moov sem amostras + vários
 * moof/mdat). VLC e ffmpeg tocam, mas QuickTime/Finder/iPhone e vários editores mostram o
 * arquivo vazio ou com duração errada: o cabeçalho não diz quanto o vídeo dura. Aqui as
 * amostras de todos os fragmentos viram uma tabela completa (stbl) e a mídia fica num único
 * mdat, com o cabeçalho no começo (bom para abrir rápido).
 */
import { child, children, readBoxes, slice, type Box } from './mp4';

interface Sample {
  size: number;
  dur: number;
  sync: boolean;
  cto: number;
}
interface Run {
  track: number;
  pos: number; // posição dos dados no arquivo de entrada
  len: number;
  count: number;
}
interface Track {
  id: number;
  trak: Box;
  timescale: number;
  video: boolean;
  defaults: { dur: number; size: number; flags: number };
  samples: Sample[];
  firstTime?: number; // tfdt do primeiro fragmento
}

const NON_SYNC = 0x00010000;

// ---------- escrita ----------
function u32(v: number) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, v >>> 0);
  return b;
}
function u64(v: number) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(Math.max(0, Math.round(v))));
  return b;
}
function i32(v: number) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, v);
  return b;
}
function cat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function box(type: string, ...parts: Uint8Array[]) {
  const body = cat(parts);
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  return out;
}
const fbox = (type: string, version: number, flags: number, ...parts: Uint8Array[]) => box(type, u32(((version & 0xff) << 24) | (flags & 0xffffff)), ...parts);

/** Uint32Array grande -> bytes big-endian (tabelas com centenas de milhares de entradas). */
function table(values: ArrayLike<number>, width: 4 | 8 = 4) {
  const out = new Uint8Array(values.length * width);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) {
    if (width === 4) dv.setUint32(i * 4, values[i] >>> 0);
    else dv.setBigUint64(i * 8, BigInt(values[i]));
  }
  return out;
}

// ---------- leitura ----------
function reader(buf: Uint8Array) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return {
    u8: (p: number) => buf[p],
    u32: (p: number) => dv.getUint32(p),
    i32: (p: number) => dv.getInt32(p),
    u64: (p: number) => Number(dv.getBigUint64(p)),
  };
}

/** Lê/escreve o campo de duração de mvhd, tkhd e mdhd (versão 0 ou 1). */
function durationField(buf: Uint8Array, b: Box): { pos: number; wide: boolean } {
  const v = buf[b.start + b.headerSize];
  const body = b.start + b.headerSize + 4;
  if (b.type === 'tkhd') return v === 1 ? { pos: body + 24, wide: true } : { pos: body + 16, wide: false };
  return v === 1 ? { pos: body + 20, wide: true } : { pos: body + 12, wide: false }; // mvhd / mdhd
}
function withDuration(buf: Uint8Array, b: Box, d: number): Uint8Array {
  const copy = slice(buf, b).slice();
  const f = durationField(buf, b);
  const at = f.pos - b.start;
  const dv = new DataView(copy.buffer);
  if (f.wide) dv.setBigUint64(at, BigInt(Math.round(d)));
  else dv.setUint32(at, Math.min(0xffffffff, Math.round(d)));
  return copy;
}
function timescaleOf(buf: Uint8Array, b: Box) {
  const r = reader(buf);
  const body = b.start + b.headerSize + 4;
  return r.u32(body + (buf[b.start + b.headerSize] === 1 ? 16 : 8));
}

/** Atraso inicial (escala do filme) e media_time do edit list original, se houver. */
function editOf(buf: Uint8Array, trak: Box): { delay: number; mediaTime: number } {
  const elst = child(buf, trak, 'edts') && child(buf, child(buf, trak, 'edts')!, 'elst');
  if (!elst) return { delay: 0, mediaTime: 0 };
  const r = reader(buf);
  const v = buf[elst.start + elst.headerSize];
  const n = r.u32(elst.start + elst.headerSize + 4);
  let p = elst.start + elst.headerSize + 8;
  let delay = 0;
  for (let i = 0; i < n; i++) {
    const dur = v === 1 ? r.u64(p) : r.u32(p);
    const mt = v === 1 ? Number(new DataView(buf.buffer, buf.byteOffset).getBigInt64(p + 8)) : r.i32(p + 4);
    p += v === 1 ? 20 : 12;
    if (mt === -1) delay += dur;
    else return { delay, mediaTime: mt };
  }
  return { delay, mediaTime: 0 };
}

/** Devolve undefined se o arquivo não é fragmentado (nada a fazer) ou se algo não for entendido. */
export function flattenMp4(buf: Uint8Array): Blob | undefined {
  const top = readBoxes(buf);
  const moov = top.find((b) => b.type === 'moov');
  const mvex = moov && child(buf, moov, 'mvex');
  if (!moov || !mvex) return undefined;
  const r = reader(buf);

  const tracks = new Map<number, Track>();
  for (const trak of children(buf, moov).filter((b) => b.type === 'trak')) {
    const tkhd = child(buf, trak, 'tkhd')!;
    const id = r.u32(tkhd.start + tkhd.headerSize + 4 + (buf[tkhd.start + tkhd.headerSize] === 1 ? 16 : 8));
    const mdia = child(buf, trak, 'mdia')!;
    const hdlr = child(buf, mdia, 'hdlr')!;
    const handler = new TextDecoder('latin1').decode(buf.subarray(hdlr.start + hdlr.headerSize + 8, hdlr.start + hdlr.headerSize + 12));
    tracks.set(id, { id, trak, timescale: timescaleOf(buf, child(buf, mdia, 'mdhd')!), video: handler === 'vide', defaults: { dur: 0, size: 0, flags: 0 }, samples: [] });
  }
  for (const trex of children(buf, mvex).filter((b) => b.type === 'trex')) {
    const p = trex.start + trex.headerSize + 4;
    const t = tracks.get(r.u32(p));
    if (t) t.defaults = { dur: r.u32(p + 8), size: r.u32(p + 12), flags: r.u32(p + 16) };
  }

  const runs: Run[] = [];
  for (const moof of top.filter((b) => b.type === 'moof')) {
    for (const traf of children(buf, moof).filter((b) => b.type === 'traf')) {
      const tfhd = child(buf, traf, 'tfhd');
      if (!tfhd) continue;
      let p = tfhd.start + tfhd.headerSize;
      const flags = r.u32(p) & 0xffffff;
      const t = tracks.get(r.u32(p + 4));
      if (!t) continue;
      p += 8;
      let base = moof.start; // padrão de fato (default-base-is-moof, ffmpeg, mux.js, CMAF)
      if (flags & 0x01) {
        base = r.u64(p);
        p += 8;
      }
      if (flags & 0x02) p += 4;
      let dDur = t.defaults.dur;
      let dSize = t.defaults.size;
      let dFlags = t.defaults.flags;
      if (flags & 0x08) (dDur = r.u32(p)), (p += 4);
      if (flags & 0x10) (dSize = r.u32(p)), (p += 4);
      if (flags & 0x20) dFlags = r.u32(p);

      const tfdt = child(buf, traf, 'tfdt');
      if (tfdt && t.firstTime == null) {
        const q = tfdt.start + tfdt.headerSize + 4;
        t.firstTime = buf[tfdt.start + tfdt.headerSize] === 1 ? r.u64(q) : r.u32(q);
      }

      let pos = base;
      for (const trun of children(buf, traf).filter((b) => b.type === 'trun')) {
        let q = trun.start + trun.headerSize;
        const v = buf[q];
        const tf = r.u32(q) & 0xffffff;
        const count = r.u32(q + 4);
        q += 8;
        if (tf & 0x01) (pos = base + r.i32(q)), (q += 4);
        let firstFlags: number | undefined;
        if (tf & 0x04) (firstFlags = r.u32(q)), (q += 4);
        let len = 0;
        for (let i = 0; i < count; i++) {
          let dur = dDur;
          let size = dSize;
          let sflags = i === 0 && firstFlags != null ? firstFlags : dFlags;
          let cto = 0;
          if (tf & 0x100) (dur = r.u32(q)), (q += 4);
          if (tf & 0x200) (size = r.u32(q)), (q += 4);
          if (tf & 0x400) (sflags = r.u32(q)), (q += 4);
          if (tf & 0x800) (cto = v === 0 ? r.u32(q) : r.i32(q)), (q += 4);
          t.samples.push({ size, dur, sync: !(sflags & NON_SYNC), cto });
          len += size;
        }
        if (pos + len > buf.length) throw new Error('Fragmento aponta para fora do arquivo');
        if (count) runs.push({ track: t.id, pos, len, count });
        pos += len;
      }
    }
  }
  const used = [...tracks.values()].filter((t) => t.samples.length);
  if (!used.length) return undefined;

  // ---------- tempo: alinhar as trilhas como no arquivo original ----------
  const mvhd = child(buf, moov, 'mvhd')!;
  const movieTs = timescaleOf(buf, mvhd) || 1000;
  // Cada trilha começa no primeiro quadro EXIBIDO (decodificação + composição, por causa dos
  // quadros B); é esse instante que precisa coincidir entre vídeo e áudio.
  const starts = used.map((t) => {
    const e = editOf(buf, t.trak);
    const first = t.firstTime ?? 0;
    let dts = 0;
    let firstShown = Infinity;
    for (const x of t.samples.slice(0, 60)) {
      firstShown = Math.min(firstShown, dts + x.cto);
      dts += x.dur;
    }
    const mediaTime = Math.max(firstShown, e.mediaTime - first, 0);
    return { t, e, mediaTime, start: e.delay / movieTs + (first + mediaTime - e.mediaTime) / t.timescale };
  });
  const minStart = Math.min(...starts.map((s) => s.start));

  // ---------- montar ----------
  const payload = runs.reduce((n, x) => n + x.len, 0);
  const big = payload + 1_000_000 > 0xffffffff;
  const mdatHeader = big ? cat([u32(1), new TextEncoder().encode('mdat'), u64(16 + payload)]) : cat([u32(8 + payload), new TextEncoder().encode('mdat')]);
  const ftyp = box('ftyp', new TextEncoder().encode('isom'), u32(512), new TextEncoder().encode('isomiso2avc1mp41'));

  // Deslocamento de cada bloco (run) dentro do mdat
  const runOffset: number[] = [];
  let acc = 0;
  for (const x of runs) {
    runOffset.push(acc);
    acc += x.len;
  }

  const buildMoov = (base: number) => {
    let movieDur = 0;
    const traks = starts.map(({ t, mediaTime }) => {
      const mediaDur = t.samples.reduce((n, s) => n + s.dur, 0);
      const s0 = starts.find((x) => x.t === t)!.start;
      const delay = Math.max(0, Math.round((s0 - minStart) * movieTs));
      const shown = Math.max(0, mediaDur - mediaTime);
      const trackMovieDur = delay + Math.round((shown / t.timescale) * movieTs);
      movieDur = Math.max(movieDur, trackMovieDur);

      // stts
      const stts: number[] = [];
      for (const s of t.samples) {
        if (stts.length && stts[stts.length - 1] === s.dur) stts[stts.length - 2]++;
        else stts.push(1, s.dur);
      }
      // ctts
      const anyCto = t.samples.some((s) => s.cto !== 0);
      const negative = t.samples.some((s) => s.cto < 0);
      const ctts: number[] = [];
      if (anyCto) {
        for (const s of t.samples) {
          if (ctts.length && ctts[ctts.length - 1] === s.cto) ctts[ctts.length - 2]++;
          else ctts.push(1, s.cto);
        }
      }
      // stss
      const allSync = t.samples.every((s) => s.sync);
      const sync: number[] = [];
      if (!allSync) t.samples.forEach((s, i) => s.sync && sync.push(i + 1));
      // stsc + stco
      const mine = runs.map((x, i) => ({ x, off: base + runOffset[i] })).filter((c) => c.x.track === t.id);
      const stsc: number[] = [];
      mine.forEach((c, i) => {
        if (!stsc.length || stsc[stsc.length - 2] !== c.x.count) stsc.push(i + 1, c.x.count, 1);
      });

      const trakBox = t.trak;
      const mdia = child(buf, trakBox, 'mdia')!;
      const minf = child(buf, mdia, 'minf')!;
      const stblOld = child(buf, minf, 'stbl')!;
      const stbl = box(
        'stbl',
        slice(buf, child(buf, stblOld, 'stsd')!),
        fbox('stts', 0, 0, u32(stts.length / 2), table(stts)),
        ...(anyCto ? [fbox('ctts', negative ? 1 : 0, 0, u32(ctts.length / 2), negative ? cat(ctts.map((v, i) => (i % 2 ? i32(v) : u32(v)))) : table(ctts))] : []),
        ...(allSync ? [] : [fbox('stss', 0, 0, u32(sync.length), table(sync))]),
        fbox('stsc', 0, 0, u32(stsc.length / 3), table(stsc)),
        fbox('stsz', 0, 0, u32(0), u32(t.samples.length), table(t.samples.map((s) => s.size))),
        big ? fbox('co64', 0, 0, u32(mine.length), table(mine.map((c) => c.off), 8)) : fbox('stco', 0, 0, u32(mine.length), table(mine.map((c) => c.off))),
      );
      const minfNew = box('minf', ...children(buf, minf).map((c) => (c.type === 'stbl' ? stbl : slice(buf, c))));
      const mdiaNew = box(
        'mdia',
        ...children(buf, mdia).map((c) => (c.type === 'mdhd' ? withDuration(buf, c, mediaDur) : c.type === 'minf' ? minfNew : slice(buf, c))),
      );
      const edits: Uint8Array[] = [];
      if (delay > 0) edits.push(u32(delay), i32(-1), u32(0x00010000));
      edits.push(u32(Math.round((shown / t.timescale) * movieTs)), i32(mediaTime), u32(0x00010000));
      const edts = box('edts', fbox('elst', 0, 0, u32(edits.length / 3), ...edits));
      return box(
        'trak',
        ...children(buf, trakBox)
          .filter((c) => c.type !== 'edts')
          .flatMap((c) => (c.type === 'tkhd' ? [withDuration(buf, c, trackMovieDur), edts] : c.type === 'mdia' ? [mdiaNew] : [slice(buf, c)])),
      );
    });
    const others = children(buf, moov).filter((c) => !['mvhd', 'trak', 'mvex'].includes(c.type));
    return box('moov', withDuration(buf, mvhd, movieDur), ...traks, ...others.map((c) => slice(buf, c)));
  };

  const probe = buildMoov(0);
  const moovBytes = buildMoov(ftyp.length + probe.length + mdatHeader.length);
  const parts = [ftyp, moovBytes, mdatHeader, ...runs.map((x) => buf.subarray(x.pos, x.pos + x.len))] as BlobPart[];
  return new Blob(parts, { type: 'video/mp4' });
}
