/**
 * Leitor de playlists HLS (RFC 8216). Funções puras: recebem o texto e a URL base.
 */
import { t } from './i18n';

export interface HlsVariant {
  url: string;
  bandwidth: number;
  width?: number;
  height?: number;
  codecs?: string;
  /** Grupo de áudio separado (EXT-X-MEDIA TYPE=AUDIO). */
  audioGroup?: string;
}

export interface HlsAudioRendition {
  groupId: string;
  name: string;
  language?: string;
  isDefault: boolean;
  url?: string;
}

export interface HlsKey {
  method: 'NONE' | 'AES-128' | 'SAMPLE-AES' | string;
  uri?: string;
  iv?: Uint8Array;
  keyFormat?: string;
}

export interface HlsSegment {
  url: string;
  duration: number;
  /** Número de sequência (usado como IV quando a chave não informa um). */
  sequence: number;
  key?: HlsKey;
  byteRange?: { offset: number; length: number };
  /** Segmento de inicialização (fMP4) válido para este segmento. */
  map?: { url: string; byteRange?: { offset: number; length: number } };
}

export interface HlsMaster {
  kind: 'master';
  variants: HlsVariant[];
  audio: HlsAudioRendition[];
}

export interface HlsMedia {
  kind: 'media';
  segments: HlsSegment[];
  duration: number;
  isLive: boolean;
  /** fmp4 quando há EXT-X-MAP; ts caso contrário. */
  container: 'ts' | 'fmp4';
  encryption: 'none' | 'aes-128' | 'drm';
}

export function isM3u8(text: string): boolean {
  return text.trimStart().startsWith('#EXTM3U');
}

const abs = (u: string, base: string) => new URL(u, base).href;

/** Lê atributos no formato KEY=valor,KEY="valor com, vírgula". */
export function parseAttrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1) : m[2];
  return out;
}

function parseByteRange(v: string, prevEnd: number): { offset: number; length: number } {
  const [len, off] = v.split('@');
  return { length: Number(len), offset: off !== undefined ? Number(off) : prevEnd };
}

function hexToBytes(hex: string): Uint8Array {
  const h = hex.replace(/^0x/i, '').padStart(32, '0');
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function parsePlaylist(text: string, baseUrl: string): HlsMaster | HlsMedia {
  if (!isM3u8(text)) throw new Error(t('notHls'));
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  if (lines.some((l) => l.startsWith('#EXT-X-STREAM-INF'))) {
    const variants: HlsVariant[] = [];
    const audio: HlsAudioRendition[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.startsWith('#EXT-X-STREAM-INF:')) {
        const a = parseAttrs(l.slice(18));
        const uri = lines.slice(i + 1).find((x) => !x.startsWith('#'));
        if (!uri) continue;
        const [w, h] = (a.RESOLUTION ?? '').split('x').map(Number);
        variants.push({
          url: abs(uri, baseUrl),
          bandwidth: Number(a['AVERAGE-BANDWIDTH'] ?? a.BANDWIDTH) || 0,
          width: w || undefined,
          height: h || undefined,
          codecs: a.CODECS,
          audioGroup: a.AUDIO,
        });
      } else if (l.startsWith('#EXT-X-MEDIA:')) {
        const a = parseAttrs(l.slice(13));
        if (a.TYPE === 'AUDIO') {
          audio.push({
            groupId: a['GROUP-ID'],
            name: a.NAME ?? '',
            language: a.LANGUAGE,
            isDefault: a.DEFAULT === 'YES',
            url: a.URI ? abs(a.URI, baseUrl) : undefined,
          });
        }
      }
    }
    // Remove duplicatas (mesma URL) e ordena da melhor para a pior.
    let uniq = [...new Map(variants.map((v) => [v.url, v])).values()];
    // Algumas mestres listam o áudio sozinho como "qualidade": fica de fora se houver vídeo.
    const isAudioOnly = (v: HlsVariant) => !v.height && !!v.codecs && v.codecs.split(',').every((c) => /^(mp4a|ac-3|ec-3|opus|flac)/i.test(c.trim()));
    if (uniq.some((v) => !isAudioOnly(v))) uniq = uniq.filter((v) => !isAudioOnly(v));
    uniq.sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || b.bandwidth - a.bandwidth);
    return { kind: 'master', variants: uniq, audio };
  }

  const segments: HlsSegment[] = [];
  let seq = 0;
  let key: HlsKey | undefined;
  let map: HlsSegment['map'];
  let duration = 0;
  let pendingDur = 0;
  let pendingRange: string | undefined;
  let prevEnd = 0;
  let isLive = true;
  let encryption: HlsMedia['encryption'] = 'none';

  for (const l of lines) {
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = Number(l.slice(22)) || 0;
    else if (l.startsWith('#EXT-X-ENDLIST')) isLive = false;
    else if (l.startsWith('#EXT-X-PLAYLIST-TYPE:VOD')) isLive = false;
    else if (l.startsWith('#EXTINF:')) pendingDur = parseFloat(l.slice(8)) || 0;
    else if (l.startsWith('#EXT-X-BYTERANGE:')) pendingRange = l.slice(17);
    else if (l.startsWith('#EXT-X-KEY:')) {
      const a = parseAttrs(l.slice(11));
      key = a.METHOD === 'NONE' ? undefined : { method: a.METHOD, uri: a.URI ? abs(a.URI, baseUrl) : undefined, iv: a.IV ? hexToBytes(a.IV) : undefined, keyFormat: a.KEYFORMAT };
      if (key) {
        const drm = key.method !== 'AES-128' || (key.keyFormat && key.keyFormat !== 'identity');
        encryption = drm ? 'drm' : encryption === 'drm' ? 'drm' : 'aes-128';
      }
    } else if (l.startsWith('#EXT-X-MAP:')) {
      const a = parseAttrs(l.slice(11));
      map = { url: abs(a.URI, baseUrl), byteRange: a.BYTERANGE ? parseByteRange(a.BYTERANGE, 0) : undefined };
    } else if (!l.startsWith('#')) {
      const url = abs(l, baseUrl);
      let byteRange: HlsSegment['byteRange'];
      if (pendingRange) {
        byteRange = parseByteRange(pendingRange, prevEnd);
        prevEnd = byteRange.offset + byteRange.length;
        pendingRange = undefined;
      }
      segments.push({ url, duration: pendingDur, sequence: seq++, key, byteRange, map });
      duration += pendingDur;
      pendingDur = 0;
    }
  }
  return { kind: 'media', segments, duration, isLive, container: map ? 'fmp4' : 'ts', encryption };
}

/** IV padrão do AES-128 no HLS: número de sequência em 16 bytes big-endian. */
export function sequenceIv(seq: number): Uint8Array {
  const iv = new Uint8Array(16);
  const dv = new DataView(iv.buffer);
  dv.setUint32(12, seq >>> 0);
  dv.setUint32(8, Math.floor(seq / 2 ** 32));
  return iv;
}

export function describeVariant(v: HlsVariant): string {
  const res = v.height ? `${v.height}p` : v.width ? `${v.width}w` : '';
  const kbps = v.bandwidth ? `${Math.round(v.bandwidth / 1000)} kbps` : '';
  return [res, kbps].filter(Boolean).join(' · ') || t('singleQuality');
}
