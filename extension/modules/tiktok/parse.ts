/**
 * TikTok: dados dos vídeos que a própria página recebe (HTML inicial e respostas /api/).
 *
 * O player do TikTok toca por blob: (MSE) e já pré-carrega os próximos vídeos do feed, então a rede
 * sozinha não diz qual é o vídeo da tela. Cada item, porém, traz o MP4 completo em várias
 * qualidades (video.bitrateInfo), cada uma com 3 endereços de CDN. Isso é o que baixamos.
 */
export interface TtItem {
  id: string;
  author: string;
  desc: string;
  createTime?: number;
  /** Endereços do MP4 escolhido, em ordem de tentativa (CDNs alternativas e, por fim, playAddr). */
  urls: string[];
  quality: string;
  height?: number;
  size?: number;
}

interface PlayAddr {
  UrlList?: string[];
  Height?: number;
  Width?: number;
  DataSize?: number | string;
}
interface Bitrate {
  GearName?: string;
  Bitrate?: number;
  CodecType?: string;
  PlayAddr?: PlayAddr;
}
interface RawVideo {
  playAddr?: string;
  downloadAddr?: string;
  height?: number;
  bitrateInfo?: Bitrate[];
}
interface RawItem {
  id?: string;
  desc?: string;
  createTime?: number | string;
  author?: { uniqueId?: string } | string;
  video?: RawVideo;
}

/** Maior resolução; no empate, H.264 (abre em qualquer lugar) e depois maior taxa. */
export function pickBest(v: RawVideo): Pick<TtItem, 'urls' | 'quality' | 'height' | 'size'> | undefined {
  const opts = (v.bitrateInfo ?? []).filter((b) => b.PlayAddr?.UrlList?.length);
  opts.sort(
    (a, b) =>
      (b.PlayAddr?.Height ?? 0) - (a.PlayAddr?.Height ?? 0) ||
      Number(/h264/i.test(b.CodecType ?? '')) - Number(/h264/i.test(a.CodecType ?? '')) ||
      (b.Bitrate ?? 0) - (a.Bitrate ?? 0),
  );
  const best = opts[0];
  const extra = [v.playAddr].filter((u): u is string => !!u);
  if (best) {
    const h = best.PlayAddr!.Height;
    const w = best.PlayAddr!.Width;
    const short = Math.min(h ?? 0, w ?? h ?? 0) || h;
    return {
      urls: [...new Set([...best.PlayAddr!.UrlList!, ...extra])],
      quality: short ? `${short}p` : 'original',
      height: h,
      size: Number(best.PlayAddr!.DataSize) || undefined,
    };
  }
  if (extra.length) return { urls: extra, quality: v.height ? `${v.height}p` : 'original', height: v.height };
  return undefined;
}

function toItem(raw: RawItem): TtItem | undefined {
  if (!raw?.id || !raw.video) return undefined;
  const best = pickBest(raw.video);
  if (!best) return undefined;
  const author = typeof raw.author === 'string' ? raw.author : (raw.author?.uniqueId ?? '');
  return { id: String(raw.id), author, desc: raw.desc ?? '', createTime: Number(raw.createTime) || undefined, ...best };
}

/** Varre qualquer JSON do TikTok atrás de itens com vídeo (feed, perfil, vídeo aberto, busca…). */
export function collectItems(json: unknown, out: Map<string, TtItem>, depth = 0) {
  if (!json || typeof json !== 'object' || depth > 8) return;
  if (Array.isArray(json)) {
    for (const x of json) collectItems(x, out, depth + 1);
    return;
  }
  const o = json as Record<string, unknown>;
  if (typeof o.id === 'string' && o.video && typeof o.video === 'object') {
    const it = toItem(o as RawItem);
    if (it) out.set(it.id, it);
    return;
  }
  for (const k in o) {
    const v = o[k];
    if (v && typeof v === 'object') collectItems(v, out, depth + 1);
  }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** TikTok/<autor>/<data> - <legenda> - @<autor> - <id> (sem extensão, relativo à pasta base). */
export function ttPathBase(it: TtItem): string {
  const date = ymd(it.createTime ? new Date(it.createTime * 1000) : new Date());
  const desc = it.desc
    .replace(/[#@]\S+/g, '')
    .replace(/["“”‘’'`«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '');
  const who = it.author || 'tiktok';
  return `TikTok/${who}/${date}${desc ? ` - ${desc}` : ''} - @${who} - ${it.id}`;
}
