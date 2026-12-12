/**
 * Tudo o que depende do formato interno do Instagram fica aqui.
 * Posts (inclusive anúncios e carrosséis) vêm em respostas GraphQL com objetos que têm
 * `code` + `image_versions2`; carrosséis trazem `carousel_media[]`; anúncios ficam em
 * `node.ad = { ad_id, items: [post] }`, com o link de destino em `items[].link` (ig_redirect).
 */

export interface IgMedia {
  kind: 'image' | 'video';
  /** Arquivo na maior resolução disponível. */
  url: string;
  width: number;
  height: number;
  /** Nomes-base dos arquivos de imagem (todas as resoluções), para achar o slide exibido na tela. */
  keys: string[];
}

export interface IgPost {
  code: string;
  username: string;
  takenAt: number;
  items: IgMedia[];
  adId?: string;
  /** Link do botão do anúncio (facebook.com/ads/ig_redirect/...). */
  adLink?: string;
}

type Raw = Record<string, unknown>;
type Cand = { url?: string; width?: number; height?: number };

export const fileKey = (u: string): string => {
  try {
    return new URL(u, location.href).pathname.split('/').pop() ?? '';
  } catch {
    return '';
  }
};

function biggest(list: unknown): Cand | undefined {
  if (!Array.isArray(list)) return undefined;
  return (list as Cand[]).filter((c) => c?.url).sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0))[0];
}

function media(m: Raw): IgMedia | undefined {
  const cands = ((m.image_versions2 as Raw | undefined)?.candidates as Cand[] | undefined) ?? [];
  const img = biggest(cands);
  const vid = biggest(m.video_versions);
  const keys = [...new Set(cands.map((c) => fileKey(c.url ?? '')).filter(Boolean))];
  if (vid) return { kind: 'video', url: vid.url!, width: vid.width ?? 0, height: vid.height ?? 0, keys };
  if (img) return { kind: 'image', url: img.url!, width: img.width ?? 0, height: img.height ?? 0, keys };
  return undefined;
}

function post(o: Raw, ad?: { id?: string }): IgPost | undefined {
  const user = (o.user ?? o.owner) as Raw | undefined;
  const code = typeof o.code === 'string' ? o.code : '';
  if (!code || !user?.username) return undefined;
  const children = Array.isArray(o.carousel_media) && o.carousel_media.length ? (o.carousel_media as Raw[]) : [o];
  const items = children.map(media).filter((x): x is IgMedia => !!x);
  if (!items.length) return undefined;
  const link = typeof o.link === 'string' && o.link ? o.link : undefined;
  return {
    code,
    username: String(user.username),
    takenAt: Number(o.taken_at) || 0,
    items,
    adId: ad?.id ?? (o.ad_id ? String(o.ad_id) : undefined),
    adLink: ad?.id || o.ad_id ? link : undefined,
  };
}

/** Acrescenta ao mapa (code -> post) todos os posts encontrados em qualquer profundidade. */
export function collectPosts(root: unknown, out: Map<string, IgPost>) {
  const stack: { o: unknown; ad?: { id?: string } }[] = [{ o: root }];
  while (stack.length) {
    const { o, ad } = stack.pop()!;
    if (!o || typeof o !== 'object') continue;
    if (Array.isArray(o)) {
      for (const x of o) stack.push({ o: x, ad });
      continue;
    }
    const r = o as Raw;
    if (typeof r.code === 'string' && (r.image_versions2 || r.carousel_media)) {
      const p = post(r, ad);
      if (p) {
        const prev = out.get(p.code);
        // Respostas parciais do mesmo post não podem apagar o que já se sabia (data, anúncio, resolução).
        out.set(
          p.code,
          prev
            ? {
                ...prev,
                ...p,
                takenAt: p.takenAt || prev.takenAt,
                adId: p.adId ?? prev.adId,
                adLink: p.adLink ?? prev.adLink,
                items: p.items.length >= prev.items.length && p.items[0].width >= prev.items[0].width ? p.items : prev.items,
              }
            : p,
        );
      }
      continue; // os filhos (carousel_media) já foram lidos
    }
    const adNode = r.ad as Raw | undefined;
    if (adNode && Array.isArray(adNode.items)) {
      const id = adNode.ad_id != null ? String(adNode.ad_id) : undefined;
      for (const it of adNode.items) stack.push({ o: it, ad: { id } });
    }
    for (const k in r) if (k !== 'ad') stack.push({ o: r[k], ad });
  }
}
