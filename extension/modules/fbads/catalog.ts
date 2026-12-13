/**
 * Catálogo de anúncios do feed: nome de arquivo do criativo → id na Biblioteca.
 *
 * Duas fontes alimentam: os script[type="application/json"] da página, lidos daqui,
 * e as respostas GraphQL, que só o mundo da página enxerga — quem as entrega é
 * entrypoints/fb-hook.content.ts por postMessage.
 *
 * Nada abre menu, nada clica, nada toca na navegação de quem usa.
 */
import { assetKey, harvest, pageKey, type AdHit } from './harvest';

const byAsset = new Map<string, string>();
/** id → permalink do post do anúncio. */
const permalinks = new Map<string, string>();
/**
 * Arquivo que apareceu com mais de um id: a janela de texto pegou dois stories
 * vizinhos e não dá para saber de quem é. Mostrar o anúncio errado é pior do que não
 * mostrar nada, então esse fica de fora de vez.
 */
const ambiguous = new Set<string>();

export function learn(hits: AdHit[]) {
  for (const h of hits) {
    if (h.permalink) permalinks.set(h.id, h.permalink);
    for (const k of h.keys) {
      const prev = byAsset.get(k);
      if (prev && prev !== h.id) {
        ambiguous.add(k);
        byAsset.delete(k);
        continue;
      }
      if (!ambiguous.has(k)) byAsset.set(k, h.id);
    }
  }
}

const seen = new WeakSet<Element>();

/** Lê os scripts JSON da página que ainda não foram lidos. */
export function sweepScripts() {
  for (const s of document.querySelectorAll('script[type="application/json"]')) {
    if (seen.has(s)) continue;
    seen.add(s);
    const hits = harvest(s.textContent ?? '');
    if (hits.length) learn(hits);
  }
}

let listening = false;

/**
 * Passa a ouvir o que o gancho do mundo da página colhe das respostas GraphQL.
 *
 * Chamado assim que o módulo carrega, e não quando o modo anúncios liga: as respostas
 * passam enquanto a pessoa rola, e o que não for ouvido na hora se perde. Ouvindo
 * desde o começo, ligar o modo já encontra os ids prontos.
 */
export function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window) return;
    const d = e.data as { __aio?: string; hits?: AdHit[] } | null;
    if (d?.__aio === 'fb-ads' && Array.isArray(d.hits)) learn(d.hits);
  });
}

/**
 * O id deste post, se já conhecido. Vazio enquanto o payload dele não chegou.
 *
 * O arquivo do criativo vem primeiro por ser específico daquele anúncio. A página do
 * anunciante é a reserva: anúncio em vídeo não tem imagem própria no DOM — as únicas
 * que existem ali são ícones da interface — e sem ela esses ficariam sempre de fora.
 * Quando o mesmo anunciante tem dois anúncios na tela, a chave de página cai como
 * ambígua e nada é mostrado, que é o certo.
 */
export function libraryIdFor(post: HTMLElement, pageUrl = ''): string {
  const urls: string[] = [];
  for (const img of post.querySelectorAll<HTMLImageElement>('img')) urls.push(img.currentSrc || img.src);
  for (const v of post.querySelectorAll<HTMLVideoElement>('video[poster]')) urls.push(v.poster);

  for (const u of urls) {
    const k = assetKey(u);
    if (!k || ambiguous.has(k)) continue;
    const id = byAsset.get(k);
    if (id) return id;
  }

  const pk = pageKey(pageUrl);
  if (pk && !ambiguous.has(pk)) return byAsset.get(pk) ?? '';
  return '';
}

export interface AdLinks {
  library: string;
  /** permalink do post do anúncio */
  creative: string;
}

export function linksFor(post: HTMLElement, pageUrl = ''): AdLinks {
  const id = libraryIdFor(post, pageUrl);
  if (!id) return { library: '', creative: '' };
  return {
    library: `https://www.facebook.com/ads/library/?id=${id}`,
    creative: permalinks.get(id) ?? '',
  };
}

listen();
