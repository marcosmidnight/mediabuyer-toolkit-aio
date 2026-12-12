/**
 * Leitura dos dados da Biblioteca de Anúncios da Meta.
 * TODO o conhecimento sobre o formato interno da Meta fica neste arquivo:
 * quando ela mudar algo, o conserto é aqui.
 */
import { t as tr } from './i18n';
import type { AdMedia, AdRecord } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

function isoDate(unix: unknown): string {
  const n = Number(unix);
  if (!n) return '';
  return new Date(n * 1000).toISOString().slice(0, 10);
}

/** Aceita o texto de uma resposta (pode ter prefixo "for (;;);" e vários JSON por linha). */
export function parseResponseText(text: string): unknown[] {
  const clean = text.replace(/^for\s*\(;;\);/, '');
  try {
    return [JSON.parse(clean)];
  } catch {
    const out: unknown[] = [];
    for (const line of clean.split('\n')) {
      const t = line.trim();
      if (!t.startsWith('{')) continue;
      try {
        out.push(JSON.parse(t));
      } catch {
        /* linha que não é JSON */
      }
    }
    return out;
  }
}

/** Procura, em qualquer profundidade, objetos com ad_archive_id + snapshot. */
export function findRawAds(root: unknown): Raw[] {
  const found: Raw[] = [];
  const stack: unknown[] = [root];
  let guard = 0;
  while (stack.length && guard++ < 500000) {
    const o = stack.pop();
    if (!o || typeof o !== 'object') continue;
    const r = o as Raw;
    if (r.ad_archive_id && r.snapshot && typeof r.snapshot === 'object') {
      found.push(r);
      continue;
    }
    for (const k in r) {
      const v = r[k];
      if (v && typeof v === 'object') stack.push(v);
    }
  }
  return found;
}

/** Diz se a resposta indica que há mais páginas. undefined = a resposta não diz. */
export function findHasNextPage(root: unknown): boolean | undefined {
  const stack: unknown[] = [root];
  let guard = 0;
  while (stack.length && guard++ < 200000) {
    const o = stack.pop() as Raw | null;
    if (!o || typeof o !== 'object') continue;
    if (o.search_results_connection?.page_info && typeof o.search_results_connection.page_info.has_next_page === 'boolean') {
      return o.search_results_connection.page_info.has_next_page;
    }
    for (const k in o) if (o[k] && typeof o[k] === 'object') stack.push(o[k]);
  }
  return undefined;
}

/** Total que a Biblioteca mostra em "~N resultados" (conta cada variação). undefined = a resposta não diz. */
export function findTotalCount(root: unknown): number | undefined {
  const stack: unknown[] = [root];
  let guard = 0;
  while (stack.length && guard++ < 200000) {
    const o = stack.pop() as Raw | null;
    if (!o || typeof o !== 'object') continue;
    const c = o.search_results_connection;
    if (c && typeof c === 'object' && typeof c.count === 'number') return c.count;
    for (const k in o) if (o[k] && typeof o[k] === 'object') stack.push(o[k]);
  }
  return undefined;
}

/**
 * Lê o total do texto da página da Meta, que pode estar em qualquer idioma:
 * "~410 results", "~41.000 resultados", "~1,2 mil resultados", "~1.2K results", "~41.000 Ergebnisse", "~1,2 Tsd. Ergebnisse".
 */
export function totalFromText(text: string): number | undefined {
  const m = text.match(/~\s?([\d.,]+)\s*(mil|k|thousand|tsd\.?)?\s*(resultados?|results?|ergebnis(?:se)?)/i);
  if (!m) return undefined;
  let n: number;
  if (m[2]) {
    // Com "mil"/"K"/"Tsd.": o último separador seguido de 1-2 dígitos é a vírgula decimal ("1,2" ou "1.2").
    const dec = m[1].match(/^(.*)[.,](\d{1,2})$/);
    n = (dec ? parseFloat(`${dec[1].replace(/[.,]/g, '') || '0'}.${dec[2]}`) : Number(m[1].replace(/[.,]/g, ''))) * 1000;
  } else n = Number(m[1].replace(/[.,]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function pushMedia(list: AdMedia[], m: Raw | null | undefined) {
  if (!m) return;
  const video = str(m.video_hd_url) || str(m.video_sd_url) || str(m.watermarked_video_hd_url) || str(m.watermarked_video_sd_url);
  if (video) {
    list.push({ kind: 'video', url: video, previewUrl: str(m.video_preview_image_url) || undefined });
    return;
  }
  const image = str(m.original_image_url) || str(m.resized_image_url) || str(m.watermarked_resized_image_url);
  if (image) list.push({ kind: 'image', url: image });
}

/** Mesma mídia pode vir com parâmetros diferentes: compara pelo caminho do arquivo. */
function mediaKey(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** Anúncios dinâmicos trazem modelos como "{{product.name}}" no lugar do texto: não é conteúdo real. */
function real(v: unknown): string {
  const t = str(v);
  return /^\s*(\{\{[^}]*\}\}\s*)+$/.test(t) ? '' : t;
}

export function normalizeAd(r: Raw, now = Date.now()): AdRecord {
  const s: Raw = r.snapshot ?? {};
  const media: AdMedia[] = [];
  for (const v of s.videos ?? []) pushMedia(media, v);
  for (const i of s.images ?? []) pushMedia(media, i);
  for (const c of s.cards ?? []) pushMedia(media, c);
  for (const v of s.extra_videos ?? []) pushMedia(media, v);
  for (const i of s.extra_images ?? []) pushMedia(media, i);
  const seen = new Set<string>();
  const uniqueMedia = media.filter((m) => {
    const k = mediaKey(m.url);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const firstCard: Raw = (s.cards ?? [])[0] ?? {};
  const start = Number(r.start_date) || 0;
  const endRaw = Number(r.end_date) || 0;
  const isActive = Boolean(r.is_active);
  // Ativo: conta até hoje. Inativo: até a data de fim.
  const endForCount = isActive ? Math.floor(now / 1000) : endRaw || Math.floor(now / 1000);
  const daysActive = start ? Math.max(1, Math.floor((endForCount - start) / 86400) + 1) : 0;

  const id = str(r.ad_archive_id);
  const thumb =
    uniqueMedia.find((m) => m.kind === 'video')?.previewUrl ?? uniqueMedia.find((m) => m.kind === 'image')?.url ?? str(s.page_profile_picture_url);

  return {
    id,
    pageId: str(r.page_id || s.page_id),
    pageName: str(r.page_name || s.page_name) || tr('noName'),
    pageUrl: str(s.page_profile_uri),
    isActive,
    startDate: isoDate(start),
    endDate: isoDate(endRaw),
    daysActive,
    platforms: Array.isArray(r.publisher_platform) ? r.publisher_platform.map(str) : [],
    format: str(s.display_format),
    variations: Number(r.collation_count) || 1,
    ctaText: str(s.cta_text || firstCard.cta_text),
    ctaType: str(s.cta_type || firstCard.cta_type),
    title: real(s.title) || real(firstCard.title),
    body: real(s.body?.text ?? s.body) || real(firstCard.body?.text ?? firstCard.body),
    caption: real(s.caption) || real(firstCard.caption),
    linkDescription: real(s.link_description) || real(firstCard.link_description),
    linkUrl: str(s.link_url || firstCard.link_url),
    pageCategories: Array.isArray(s.page_categories) ? s.page_categories.map(str) : [],
    pageLikes: typeof s.page_like_count === 'number' ? s.page_like_count : null,
    media: uniqueMedia,
    libraryUrl: `https://www.facebook.com/ads/library/?id=${id}`,
    thumb,
  };
}

/** Extrai anúncios do JSON embutido no HTML (primeira página de resultados). */
export function adsFromDocument(doc: Document): { ads: Raw[]; hasNext?: boolean; total?: number } {
  const ads: Raw[] = [];
  let hasNext: boolean | undefined;
  let total: number | undefined;
  doc.querySelectorAll('script[type="application/json"]').forEach((s) => {
    const t = s.textContent ?? '';
    if (!t.includes('ad_archive_id') && !t.includes('search_results_connection')) return;
    try {
      const j = JSON.parse(t);
      ads.push(...findRawAds(j));
      hasNext ??= findHasNextPage(j);
      total ??= findTotalCount(j);
    } catch {
      /* ignora */
    }
  });
  return { ads, hasNext, total };
}
