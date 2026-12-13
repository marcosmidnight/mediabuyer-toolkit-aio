/**
 * Reconhecer e ler os anúncios do feed.
 *
 * O Facebook embaralha a palavra "Patrocinado" com caracteres isca, então ler texto
 * não serve. Ele marca os pedaços do anúncio com data-ad-rendering-role
 * (profile_name, title, meta, description, story_message, cta-*).
 *
 * A pegadinha, encontrada na auditoria: ESSES ATRIBUTOS TAMBÉM APARECEM EM POSTS
 * COMUNS, como um molde escondido — os elementos existem com altura 0 e texto de
 * outro contexto (um post de vizinho chegou a devolver o nome do próprio usuário
 * como "title"). Por isso o que vale não é existir, é estar RENDERIZADO: num
 * anúncio de verdade a linha do link (meta) ou o botão (cta) ocupam espaço na tela.
 * Numa tela de 6 posts, a regra separou o único anúncio real (ADS.OPENAI.COM) dos
 * 5 orgânicos que carregavam o molde oculto.
 */
import { txt } from '@/modules/fb/dom';

export interface FeedAd {
  advertiser: string;
  title: string;
  /** Domínio que o anúncio exibe na linha do link. */
  domain: string;
  description: string;
  copy: string;
  cta: string;
  media: 'video' | 'image';
  pageUrl: string;
  /** Página de destino já com os parâmetros (utm, fbclid…), quando dá para ler. */
  landingUrl: string;
  /** O l.php do anúncio: só ele resolve o destino quando o `u` vem cifrado. */
  redirectUrl: string;
  /** Busca desse anunciante na Biblioteca — o anúncio exato sai em library.ts. */
  libraryUrl: string;
}

const SEL_META = '[data-ad-rendering-role="meta"]';
const SEL_CTA = '[data-ad-rendering-role^="cta"]';

/** Renderizado de fato — o molde escondido do Facebook tem altura 0. */
function shown(el: Element | null): HTMLElement | null {
  if (!el) return null;
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.height > 0 && r.width > 0 ? (el as HTMLElement) : null;
}

/** É anúncio quando a linha do link ou o botão aparecem de verdade. */
export function isFeedAd(post: HTMLElement): boolean {
  return !!(shown(post.querySelector(SEL_META)) || shown(post.querySelector(SEL_CTA)));
}

const first = (s: string) => s.split('\n')[0].trim();
/** Só lê o que está na tela; o resto é molde e mente. */
const readVisible = (post: HTMLElement, sel: string) => first(txt(shown(post.querySelector(sel))));

function advertiserOf(post: HTMLElement): string {
  const box = shown(post.querySelector('[data-ad-rendering-role="profile_name"]'));
  if (!box) return '';
  const link = box.querySelector<HTMLElement>('a[role="link"], a[href]');
  return first((link?.innerText || box.innerText || '').trim()).replace(/\s*·.*$/, '');
}

function pageUrlOf(post: HTMLElement): string {
  const box = shown(post.querySelector('[data-ad-rendering-role="profile_name"]'));
  const a = box?.querySelector<HTMLAnchorElement>('a[href*="facebook.com/"]') ?? post.querySelector<HTMLAnchorElement>('a[href*="facebook.com/"][role="link"]');
  if (!a) return '';
  try {
    const u = new URL(a.href);
    /**
     * Cortar tudo depois do "?" perdia a página inteira quando o anunciante não tem
     * nome curto: /profile.php?id=61589943797585 virava /profile.php, que não leva a
     * lugar nenhum. O id fica; __cft__ e __tn__, que são só rastreio, saem.
     */
    const id = u.pathname === '/profile.php' ? u.searchParams.get('id') : null;
    return id ? `${u.origin}${u.pathname}?id=${id}` : `${u.origin}${u.pathname}`;
  } catch {
    return '';
  }
}

const COUNTRY = 'BR';

const SEL_REDIRECT = 'a[href*="l.facebook.com/l.php"], a[href*="lm.facebook.com/l.php"]';
const RE_URL = /https?:\/\/[^\s"'<>()]+/i;
const isMeta = (h: string) => /(^|\.)(facebook|instagram|fb)\.com$/.test(h);

/**
 * Página de destino. O href do anúncio NÃO serve: o Facebook manda tudo por
 * l.facebook.com/l.php?u=… e hoje o `u` vem cifrado ("AUB6fYg2…"), não é mais o
 * destino codificado. Então:
 *   1. `u` que ainda seja URL de verdade (formato antigo);
 *   2. URL em texto puro na descrição/título/copy — é o caso comum, o anunciante
 *      escreve o link na própria peça;
 *   3. nada: fica o l.php em `redirectUrl`, que só o background resolve.
 */
function landingOf(post: HTMLElement, texts: string[]): string {
  const a = post.querySelector<HTMLAnchorElement>(SEL_REDIRECT);
  if (a) {
    let raw: string | null = null;
    try {
      raw = new URL(a.href).searchParams.get('u');
    } catch {
      /* href estranho: segue para o texto */
    }
    if (raw) {
      for (let i = 0; i < 3; i++) {
        let next: string;
        try {
          next = decodeURIComponent(raw);
        } catch {
          break;
        }
        if (next === raw) break;
        raw = next;
      }
      try {
        const u = new URL(raw);
        if (!isMeta(u.hostname)) return u.href;
      } catch {
        /* cifrado: não é URL */
      }
    }
  }

  for (const text of texts) {
    const m = text.match(RE_URL);
    if (!m) continue;
    try {
      const u = new URL(m[0].replace(/[.,;)]+$/, ''));
      if (!isMeta(u.hostname)) return u.href;
    } catch {
      /* não era link */
    }
  }
  return '';
}

export function readAd(post: HTMLElement): FeedAd {
  const advertiser = advertiserOf(post);
  const body = shown(post.querySelector('[data-ad-preview="message"]')) ?? shown(post.querySelector('[data-ad-rendering-role="story_message"]'));
  const title = readVisible(post, '[data-ad-rendering-role="title"]');
  const description = readVisible(post, '[data-ad-rendering-role="description"]');
  const copy = txt(body);

  return {
    advertiser,
    title,
    domain: readVisible(post, SEL_META),
    description,
    copy,
    cta: readVisible(post, SEL_CTA),
    media: post.querySelector('[data-ad-video], video') ? 'video' : 'image',
    pageUrl: pageUrlOf(post),
    landingUrl: landingOf(post, [description, copy, title]),
    redirectUrl: post.querySelector<HTMLAnchorElement>(SEL_REDIRECT)?.href ?? '',
    libraryUrl: `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=${COUNTRY}&q=${encodeURIComponent(advertiser)}&search_type=keyword_unordered`,
  };
}
