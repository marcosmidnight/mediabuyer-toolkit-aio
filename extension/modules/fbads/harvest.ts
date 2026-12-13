/**
 * Tira o id de arquivo do anúncio do próprio payload do feed — sem abrir menu nenhum.
 *
 * O que a auditoria mostrou: a requisição que o painel "Escolhas do anunciante"
 * dispara (CometAdPrefsWAISTDialogRootQuery) já LEVA o adId pronto. Ela não produz o
 * id, ela recebe. Ou seja, a página sabe o id antes de qualquer clique. Ele viaja
 * junto do story, dentro do objeto cujo "__typename" o Facebook embaralha de
 * propósito: "SposnoredDaat" é anagrama de SponsoredData. Por isso o reconhecimento
 * é por anagrama, e não pelo nome literal — o embaralhamento muda, as letras não.
 *
 * Os primeiros anúncios chegam no script[type="application/json"] da página; os
 * seguintes, nas respostas GraphQL conforme a pessoa rola.
 *
 * LIGAR O ID AO POST: o nome do arquivo do criativo no fbcdn aparece nos dois lados,
 * no payload e no src da imagem renderizada. É a única âncora que sobreviveu ao teste
 * — nome do anunciante não aparece como texto, e os caminhos /profile.php e /l.php
 * são genéricos demais para identificar alguém.
 */

/** Letras em ordem: compara anagramas sem depender do embaralhamento da vez. */
const letters = (w: string) => w.toLowerCase().replace(/[^a-z]/g, '').split('').sort().join('');
const SPONSORED = letters('SponsoredData');

const RE_TYPENAME = /"__typename"\s*:\s*"([^"]{8,20})"/g;
const RE_ID = /"(\d{15,20})"/;
/**
 * Nome de arquivo do fbcdn: três grupos de dígitos ligados por _.
 *
 * Sem \b no fim de propósito: o nome vem seguido de "_n.jpg", e _ conta como
 * caractere de palavra, então a fronteira nunca existiria e a regex não casaria nada.
 * Foi exatamente esse erro que fez a primeira versão achar zero âncoras.
 */
const RE_ASSET = /(?<![\d_])(\d{6,}_\d{10,}_\d{5,})(?!\d)/g;

/** Quanto texto ao redor do bloco patrocinado conta como "o mesmo story". */
const WINDOW = 20000;
/** Para página e permalink, bem mais apertado: eles ficam nos campos do próprio story. */
const NEAR = 6000;

/**
 * As duas formas de permalink. Anunciante com nome curto usa /<nome>/posts/<pfbid>;
 * quem não tem nome curto usa permalink.php?story_fbid=<pfbid>&id=<página>. Cobrir só
 * a primeira deixava esses anúncios sem link — foi o que aconteceu no feed.
 * Também entram vídeo, reel e foto: anúncio usa as três.
 */
const RE_PERMALINK =
  /https?:\/\/(?:www\.)?facebook\.com\/(?:permalink\.php\?story_fbid=[^"\s\\]+|reel\/\d+|watch\/?\?v=\d+|[^"\s/\\]+\/(?:posts|videos|reel|photos)\/[^"\s?\\]+)/g;
const RE_PROFILE = /facebook\.com\/profile\.php\?id=(\d+)/g;

export interface AdHit {
  /** id de arquivo, o que vai em /ads/library/?id= */
  id: string;
  /** âncoras que ligam este id ao post: arquivos do criativo e página do anunciante */
  keys: string[];
  /** permalink do post do anúncio; vazio quando há mais de um candidato por perto */
  permalink: string;
}

/** A página de um permalink, quando o endereço a carrega. */
function pageOf(permalink: string): string {
  if (permalink.includes('permalink.php')) return permalink.match(/[?&]id=(\d+)/)?.[1] ?? '';
  const seg = permalink.split('/')[3] ?? '';
  /**
   * reel/<id> e watch?v=<id> não trazem a página no caminho. Sem esta saída, "reel"
   * viraria a chave page:reel para TODO anúncio em reel — todos colidiriam entre si,
   * a chave cairia como ambígua e esses anúncios perderiam a âncora de página.
   */
  return seg === 'reel' || seg === 'watch' ? '' : seg;
}

export function harvest(text: string): AdHit[] {
  if (!text || !text.includes('__typename')) return [];
  const out: AdHit[] = [];

  for (const m of text.matchAll(RE_TYPENAME)) {
    if (letters(m[1]) !== SPONSORED) continue;
    const at = m.index ?? 0;

    const id = text.slice(at, at + 600).match(RE_ID)?.[1];
    if (!id) continue;

    const win = text.slice(Math.max(0, at - WINDOW), at + WINDOW);
    const keys = [...new Set([...win.matchAll(RE_ASSET)].map((a) => a[1]))];

    // No JSON as barras vêm escapadas, e o & às vezes vem como &: desfazer os
    // dois deixa as URLs legíveis — sem isso o &id= do permalink.php se perde.
    const near = text
      .slice(Math.max(0, at - NEAR), at + NEAR)
      .replace(/\\\//g, '/')
      .replace(/\\u0026/gi, '&');

    const links = [...new Set([...near.matchAll(RE_PERMALINK)].map((p) => p[0]))];
    // Dois permalinks por perto: a janela pegou o story vizinho e não dá para saber.
    const permalink = links.length === 1 ? links[0] : '';

    if (permalink) {
      const page = pageOf(permalink);
      if (page) keys.push(`page:${page.toLowerCase()}`);
    }
    for (const p of near.matchAll(RE_PROFILE)) keys.push(`page:${p[1]}`);

    const unique = [...new Set(keys)];
    if (unique.length) out.push({ id, keys: unique, permalink });
  }
  return out;
}

/** A mesma chave de página, lida da URL que está no nome do anunciante. */
export function pageKey(url: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const id = u.pathname === '/profile.php' ? u.searchParams.get('id') : null;
    if (id) return `page:${id}`;
    const seg = u.pathname.split('/').filter(Boolean)[0];
    return seg ? `page:${seg.toLowerCase()}` : '';
  } catch {
    return '';
  }
}

/** O mesmo nome de arquivo, lido de uma URL do fbcdn. */
export function assetKey(url: string): string {
  if (!url || url.startsWith('data:')) return '';
  RE_ASSET.lastIndex = 0;
  return RE_ASSET.exec(url)?.[1] ?? '';
}
