/**
 * Baixa HLS (com ou sem áudio separado) e devolve um MP4. Roda no documento offscreen.
 */
import muxjs from 'mux.js';
import { Counter, downloadParts, fetchBytes, fetchText, type Progress } from './fetch';
import { parsePlaylist, sequenceIv, type HlsMedia } from './hls';
import { concatBytes, mergeFragmented } from './mp4';
import { t } from './i18n';

export async function loadMediaPlaylist(url: string, signal?: AbortSignal): Promise<HlsMedia> {
  const { text, url: finalUrl } = await fetchText(url, signal);
  const pl = parsePlaylist(text, finalUrl);
  if (pl.kind === 'master') {
    if (!pl.variants.length) throw new Error(t('noQualities'));
    return loadMediaPlaylist(pl.variants[0].url, signal); // melhor qualidade
  }
  return pl;
}

function check(pl: HlsMedia) {
  if (pl.isLive) throw new Error(t('liveStream'));
  if (pl.encryption === 'drm') throw new Error(t('drmBlocked'));
  if (!pl.segments.length) throw new Error(t('emptyPlaylist'));
}

/** Baixa uma playlist de mídia e devolve os bytes como MP4 fragmentado. */
async function downloadTrack(pl: HlsMedia, counter: Counter, signal?: AbortSignal): Promise<Uint8Array> {
  const keyCache = new Map<string, Promise<CryptoKey>>();
  const getKey = (uri: string) => {
    let k = keyCache.get(uri);
    if (!k) {
      k = fetchBytes(uri, undefined, signal).then((raw) => crypto.subtle.importKey('raw', raw as BufferSource, 'AES-CBC', false, ['decrypt']));
      keyCache.set(uri, k);
    }
    return k;
  };
  const parts = await downloadParts(
    pl.segments.map((s) => ({ url: s.url, range: s.byteRange })),
    counter,
    signal,
    async (data, i) => {
      const s = pl.segments[i];
      if (s.key?.method !== 'AES-128' || !s.key.uri) return data;
      const iv = s.key.iv ?? sequenceIv(s.sequence);
      return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv as BufferSource }, await getKey(s.key.uri), data as BufferSource));
    },
  );
  if (pl.container === 'fmp4') {
    const map = pl.segments[0].map!;
    return concatBytes([await fetchBytes(map.url, map.byteRange, signal), ...parts]);
  }
  return transmuxTs(parts);
}

/**
 * @param url playlist (mestre ou de mídia) do vídeo
 * @param audioUrl playlist do áudio quando ele vem separado (EXT-X-MEDIA com URI)
 */
export async function downloadHls(url: string, audioUrl: string | undefined, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<Blob> {
  const counter = new Counter(onProgress);
  counter.phase('preparando');
  const [video, audio] = await Promise.all([loadMediaPlaylist(url, signal), audioUrl ? loadMediaPlaylist(audioUrl, signal) : undefined]);
  check(video);
  if (audio) check(audio);
  counter.total = video.segments.length + (audio?.segments.length ?? 0);

  const v = await downloadTrack(video, counter, signal);
  const a = audio ? await downloadTrack(audio, counter, signal) : undefined;
  counter.phase('juntando');
  return a ? mergeFragmented(v, a) : new Blob([v] as BlobPart[], { type: 'video/mp4' });
}

/** Converte segmentos MPEG-TS em MP4 fragmentado com mux.js. */
export function transmuxTs(segments: Uint8Array[]): Uint8Array {
  const out: Uint8Array[] = [];
  let init: Uint8Array | undefined;
  const tm = new muxjs.mp4.Transmuxer({ keepOriginalTimestamps: false });
  tm.on('data', (seg: { initSegment: Uint8Array; data: Uint8Array }) => {
    if (!init) {
      init = new Uint8Array(seg.initSegment);
      out.push(init);
    }
    out.push(new Uint8Array(seg.data));
  });
  for (const s of segments) {
    tm.push(s);
    tm.flush();
  }
  if (!init) throw new Error(t('cantConvert'));
  return concatBytes(out);
}
